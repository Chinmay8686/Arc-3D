from datetime import datetime, timedelta, timezone
from flask import Blueprint, jsonify
from database import db
from models import DeveloperProfile, Payment, Project, User
from routes.auth import roles_required

admin_bp = Blueprint("admin", __name__, url_prefix="/api/admin")

ACTIVE_PAYMENT_STATUSES = ("initiated", "escrow_funded", "released")
SETTLED_PAYMENT_STATUSES = ("escrow_funded", "released")


def _payment_summary():
    payments = Payment.query.all()
    by_status = {}
    active_paise = 0
    settled_paise = 0
    pending_paise = 0
    active_count = 0

    for pay in payments:
        st = pay.status or "initiated"
        entry = by_status.setdefault(st, {"count": 0, "amount_paise": 0})
        entry["count"] += 1
        entry["amount_paise"] += int(pay.amount_paise or 0)

        if st in ACTIVE_PAYMENT_STATUSES:
            active_paise += int(pay.amount_paise or 0)
            active_count += 1
        if st in SETTLED_PAYMENT_STATUSES:
            settled_paise += int(pay.amount_paise or 0)
        if st == "initiated":
            pending_paise += int(pay.amount_paise or 0)

    return {
        "total_payment_active_paise": active_paise,
        "settled_paise": settled_paise,
        "pending_paise": pending_paise,
        "active_count": active_count,
        "total_count": len(payments),
        "by_status": by_status,
    }


@admin_bp.route("/overview", methods=["GET"])
@roles_required("admin")
def overview(user):
    return jsonify({
        "success": True,
        "counts": {
            "users": User.query.count(),
            "clients": User.query.filter_by(role="client").count(),
            "developers": User.query.filter_by(role="developer").count(),
            "projects": Project.query.count(),
            "payments": Payment.query.count(),
        },
        "payments_summary": _payment_summary(),
    }), 200


@admin_bp.route("/projects", methods=["GET"])
@roles_required("admin")
def all_projects(user):
    items = Project.query.order_by(Project.created_at.desc()).all()
    user_ids = {p.client_id for p in items if p.client_id} | {p.developer_id for p in items if p.developer_id}
    users_by_id = {u.id: u for u in User.query.filter(User.id.in_(user_ids)).all()} if user_ids else {}
    proj_ids = [p.id for p in items]
    all_pays = Payment.query.filter(Payment.project_id.in_(proj_ids)).order_by(Payment.created_at.desc()).all() if proj_ids else []
    pays_by_pid = {}
    for pay in all_pays:
        pays_by_pid.setdefault(pay.project_id, []).append(pay)

    result = []
    for p in items:
        client = users_by_id.get(p.client_id)
        dev = users_by_id.get(p.developer_id) if p.developer_id else None
        pays = pays_by_pid.get(p.id, [])
        active_pay_paise = sum(
            int(pay.amount_paise or 0)
            for pay in pays
            if pay.status in ACTIVE_PAYMENT_STATUSES
        )
        paid_paise = sum(
            int(pay.amount_paise or 0)
            for pay in pays
            if pay.status in SETTLED_PAYMENT_STATUSES
        )
        result.append({
            "id": p.id,
            "title": p.title,
            "category": p.category,
            "client_id": p.client_id,
            "client_name": client.full_name if client else None,
            "developer_id": p.developer_id,
            "developer_name": dev.full_name if dev else None,
            "budget_paise": p.budget_paise,
            "status": p.status,
            "payment_status": pays[0].status if pays else "unpaid",
            "active_payment_paise": active_pay_paise,
            "paid_paise": paid_paise,
            "created_at": p.created_at.isoformat() if p.created_at else None,
        })

    return jsonify({"success": True, "projects": result}), 200


@admin_bp.route("/payments", methods=["GET"])
@roles_required("admin")
def all_payments(user):
    pays = Payment.query.order_by(Payment.created_at.desc()).all()
    return jsonify({
        "success": True,
        "summary": _payment_summary(),
        "payments": [
            {
                "id": pay.id,
                "project_id": pay.project_id,
                "client_id": pay.client_id,
                "developer_id": pay.developer_id,
                "milestone_label": pay.milestone_label,
                "amount_paise": pay.amount_paise,
                "provider": pay.provider,
                "status": pay.status,
                "created_at": pay.created_at.isoformat() if pay.created_at else None,
            }
            for pay in pays
        ],
    }), 200


@admin_bp.route("/clients", methods=["GET"])
@roles_required("admin")
def list_clients(user):
    clients = User.query.filter_by(role="client").order_by(User.created_at.desc()).all()
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=30)
    client_ids = [c.id for c in clients]
    proj_counts = dict(
        db.session.query(Project.client_id, db.func.count(Project.id))
        .filter(Project.client_id.in_(client_ids))
        .group_by(Project.client_id)
        .all()
    ) if client_ids else {}
    all_pays = Payment.query.filter(Payment.client_id.in_(client_ids)).all() if client_ids else []
    pays_by_cid = {}
    for p in all_pays:
        pays_by_cid.setdefault(p.client_id, []).append(p)

    rows = []
    open_invoices_total = 0
    recent_clients = 0

    for c in clients:
        c_payments = pays_by_cid.get(c.id, [])
        paid_paise = sum(int(p.amount_paise or 0) for p in c_payments if p.status in SETTLED_PAYMENT_STATUSES)
        open_inv = sum(1 for p in c_payments if p.status == "initiated")
        open_invoices_total += open_inv

        created = c.created_at.replace(tzinfo=None) if c.created_at else None
        if created and created >= cutoff:
            recent_clients += 1

        rows.append({
            "id": c.id,
            "account_code": f"CL-{1000 + c.id}",
            "full_name": c.full_name,
            "email": c.email,
            "is_active": c.is_active,
            "projects_count": int(proj_counts.get(c.id, 0)),
            "paid_paise": paid_paise,
            "open_invoices_count": open_inv,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        })

    return jsonify({
        "success": True,
        "stats": {
            "total_clients": len(clients),
            "active_clients": sum(1 for c in clients if c.is_active),
            "new_clients_30d": recent_clients,
            "open_invoices": open_invoices_total,
        },
        "clients": rows,
    }), 200


@admin_bp.route("/clients/<int:client_id>", methods=["GET"])
@roles_required("admin")
def client_detail(user, client_id):
    c = User.query.filter_by(id=client_id, role="client").first()
    if not c:
        return jsonify({"success": False, "message": "Client not found."}), 404

    projects = Project.query.filter_by(client_id=c.id).order_by(Project.created_at.desc()).all()
    payments = Payment.query.filter_by(client_id=c.id).order_by(Payment.created_at.desc()).all()
    users_by_id = {u.id: u for u in User.query.all()}
    projects_by_id = {p.id: p for p in projects}

    paid_paise = sum(int(p.amount_paise or 0) for p in payments if p.status in SETTLED_PAYMENT_STATUSES)
    open_paise = sum(int(p.amount_paise or 0) for p in payments if p.status == "initiated")

    return jsonify({
        "success": True,
        "client": {
            "id": c.id,
            "account_code": f"CL-{1000 + c.id}",
            "full_name": c.full_name,
            "email": c.email,
            "role": c.role,
            "is_active": c.is_active,
            "created_at": c.created_at.isoformat() if c.created_at else None,
            "projects_count": len(projects),
            "total_paid_paise": paid_paise,
            "open_invoice_paise": open_paise,
        },
        "projects": [
            {
                "id": p.id,
                "title": p.title,
                "category": p.category,
                "developer_id": p.developer_id,
                "developer_name": users_by_id[p.developer_id].full_name if p.developer_id and p.developer_id in users_by_id else None,
                "status": p.status,
                "budget_paise": p.budget_paise,
                "created_at": p.created_at.isoformat() if p.created_at else None,
            }
            for p in projects
        ],
        "invoices": [
            {
                "id": pay.id,
                "project_id": pay.project_id,
                "project_title": projects_by_id[pay.project_id].title if pay.project_id in projects_by_id else f"Project #{pay.project_id}",
                "milestone_label": pay.milestone_label,
                "amount_paise": pay.amount_paise,
                "provider": pay.provider,
                "status": pay.status,
                "created_at": pay.created_at.isoformat() if pay.created_at else None,
            }
            for pay in payments
        ],
    }), 200


@admin_bp.route("/developers", methods=["GET"])
@roles_required("admin")
def list_developers(user):
    devs = User.query.filter_by(role="developer").order_by(User.created_at.desc()).all()
    dev_ids = [d.id for d in devs]
    profs_by_uid = {
        prof.user_id: prof
        for prof in DeveloperProfile.query.filter(DeveloperProfile.user_id.in_(dev_ids)).all()
    } if dev_ids else {}
    proj_counts = dict(
        db.session.query(Project.developer_id, db.func.count(Project.id))
        .filter(Project.developer_id.in_(dev_ids))
        .group_by(Project.developer_id)
        .all()
    ) if dev_ids else {}

    rows = []
    available_count = 0
    ratings = []

    for d in devs:
        prof = profs_by_uid.get(d.id)
        is_avail = bool(prof.is_available) if prof else True
        if is_avail and d.is_active:
            available_count += 1
        rating = float(prof.rating) if prof and prof.rating else 0.0
        if rating > 0:
            ratings.append(rating)

        rows.append({
            "id": d.id,
            "account_code": f"DV-{1000 + d.id}",
            "full_name": d.full_name,
            "email": d.email,
            "is_active": d.is_active,
            "specialization": prof.specialization if prof else "3D Modeling",
            "skills": prof.skills if prof else None,
            "hourly_rate_paise": prof.hourly_rate_paise if prof else 0,
            "is_available": is_avail,
            "rating": rating,
            "projects_count": int(proj_counts.get(d.id, 0)),
            "created_at": d.created_at.isoformat() if d.created_at else None,
        })

    avg_rating = round(sum(ratings) / len(ratings), 1) if ratings else 0.0
    return jsonify({
        "success": True,
        "stats": {
            "total_developers": len(devs),
            "available_developers": available_count,
            "unavailable_developers": len(devs) - available_count,
            "average_rating": avg_rating,
        },
        "developers": rows,
    }), 200


@admin_bp.route("/developers/<int:developer_id>", methods=["GET"])
@roles_required("admin")
def developer_detail(user, developer_id):
    d = User.query.filter_by(id=developer_id, role="developer").first()
    if not d:
        return jsonify({"success": False, "message": "Developer not found."}), 404

    prof = d.developer_profile
    projects = Project.query.filter_by(developer_id=d.id).order_by(Project.created_at.desc()).all()
    payments = Payment.query.filter_by(developer_id=d.id).order_by(Payment.created_at.desc()).all()
    users_by_id = {u.id: u for u in User.query.all()}
    projects_by_id = {p.id: p for p in projects}

    released_paise = sum(int(p.amount_paise or 0) for p in payments if p.status == "released")
    pending_paise = sum(int(p.amount_paise or 0) for p in payments if p.status in ("initiated", "escrow_funded"))

    return jsonify({
        "success": True,
        "developer": {
            "id": d.id,
            "account_code": f"DV-{1000 + d.id}",
            "full_name": d.full_name,
            "email": d.email,
            "is_active": d.is_active,
            "specialization": prof.specialization if prof else "3D Modeling",
            "bio": prof.bio if prof else None,
            "portfolio_url": prof.portfolio_url if prof else None,
            "skills": prof.skills if prof else None,
            "hourly_rate_paise": prof.hourly_rate_paise if prof else 0,
            "is_available": bool(prof.is_available) if prof else True,
            "rating": float(prof.rating) if prof else 0.0,
            "projects_count": len(projects),
            "released_paise": released_paise,
            "pending_payout_paise": pending_paise,
            "created_at": d.created_at.isoformat() if d.created_at else None,
        },
        "projects": [
            {
                "id": p.id,
                "title": p.title,
                "category": p.category,
                "client_id": p.client_id,
                "client_name": users_by_id[p.client_id].full_name if p.client_id in users_by_id else None,
                "status": p.status,
                "budget_paise": p.budget_paise,
                "created_at": p.created_at.isoformat() if p.created_at else None,
            }
            for p in projects
        ],
        "payouts": [
            {
                "id": pay.id,
                "project_id": pay.project_id,
                "project_title": projects_by_id[pay.project_id].title if pay.project_id in projects_by_id else f"Project #{pay.project_id}",
                "milestone_label": pay.milestone_label,
                "amount_paise": pay.amount_paise,
                "status": pay.status,
                "created_at": pay.created_at.isoformat() if pay.created_at else None,
            }
            for pay in payments
        ],
    }), 200