from flask import Blueprint, jsonify, request
from database import db
from models import DeveloperProfile, Payment, Project, ProjectFile, ProjectRequest, User
from routes.auth import roles_required

client_bp = Blueprint("client", __name__, url_prefix="/api/client")

MODEL_FORMATS = {"glb", "gltf", "obj"}


def _serialize_client_project(p):
    dev = db.session.get(User, p.developer_id) if p.developer_id else None
    dev_profile = dev.developer_profile if dev else None

    files = (
        ProjectFile.query.filter_by(project_id=p.id, upload_status="confirmed")
        .order_by(ProjectFile.version.desc(), ProjectFile.created_at.desc())
        .all()
    )
    model_files = [f for f in files if (f.file_format or "").lower() in MODEL_FORMATS]
    latest_model = model_files[0] if model_files else None

    pays = Payment.query.filter_by(project_id=p.id).order_by(Payment.created_at.desc()).all()
    paid_paise = sum(pay.amount_paise for pay in pays if pay.status in ("escrow_funded", "released"))
    pending_paise = sum(pay.amount_paise for pay in pays if pay.status == "initiated")
    latest_pay_status = pays[0].status if pays else "unpaid"

    return {
        "id": p.id,
        "title": p.title,
        "description": p.description,
        "category": p.category,
        "budget_paise": p.budget_paise,
        "status": p.status,
        "developer_id": p.developer_id,
        "developer_name": dev.full_name if dev else None,
        "developer_specialization": dev_profile.specialization if dev_profile else None,
        "developer_rating": dev_profile.rating if dev_profile else None,
        "model_count": len(model_files),
        "has_3d_model": latest_model is not None,
        "latest_model_id": latest_model.id if latest_model else None,
        "latest_model_filename": latest_model.original_filename if latest_model else None,
        "latest_model_format": latest_model.file_format if latest_model else None,
        "payment_status": latest_pay_status,
        "paid_paise": paid_paise,
        "pending_paise": pending_paise,
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


@client_bp.route("/developers", methods=["GET"])
@roles_required("client", "admin")
def list_developers(user):
    rows = (
        db.session.query(User, DeveloperProfile)
        .join(DeveloperProfile, DeveloperProfile.user_id == User.id)
        .filter(User.role == "developer", User.is_active.is_(True))
        .all()
    )
    developers = [
        {
            "id": u.id,
            "full_name": u.full_name,
            "specialization": p.specialization,
            "bio": p.bio,
            "portfolio_url": p.portfolio_url,
            "hourly_rate_paise": p.hourly_rate_paise,
            "skills": p.skills,
            "is_available": p.is_available,
            "rating": p.rating,
        }
        for u, p in rows
    ]
    return jsonify({"success": True, "developers": developers}), 200


@client_bp.route("/projects", methods=["GET", "POST"])
@roles_required("client", "admin")
def projects(user):
    if request.method == "GET":
        items = (
            Project.query.filter_by(client_id=user.id)
            .order_by(Project.created_at.desc())
            .all()
        )
        return jsonify({
            "success": True,
            "projects": [_serialize_client_project(p) for p in items],
        }), 200

    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    description = (data.get("description") or "").strip()
    if not title or not description:
        return jsonify({"success": False, "message": "Title and description are required."}), 400

    budget_paise = max(0, int(data.get("budget_paise") or 0))
    developer_id = data.get("developer_id")
    if developer_id is not None:
        dev = db.session.get(User, int(developer_id))
        if not dev or dev.role != "developer":
            return jsonify({"success": False, "message": "Invalid developer selected."}), 400
        developer_id = dev.id

    project = Project(
        client_id=user.id,
        developer_id=developer_id,
        title=title,
        description=description,
        category=(data.get("category") or "General 3D").strip(),
        budget_paise=budget_paise,
        status="assigned" if developer_id else "open",
    )
    db.session.add(project)
    db.session.flush()

    if developer_id:
        req = ProjectRequest(
            project_id=project.id,
            developer_id=developer_id,
            message=description[:400],
            proposed_amount_paise=budget_paise,
            status="pending",
        )
        db.session.add(req)

    db.session.commit()
    return jsonify({"success": True, "project_id": project.id}), 201


@client_bp.route("/projects/<int:project_id>", methods=["GET", "PUT"])
@roles_required("client", "admin")
def project_detail(user, project_id):
    p = db.session.get(Project, project_id)
    if not p or (user.role != "admin" and p.client_id != user.id):
        return jsonify({"success": False, "message": "Project not found."}), 404

    if request.method == "PUT":
        data = request.get_json(silent=True) or {}
        title = (data.get("title") or "").strip()
        description = (data.get("description") or "").strip()
        if not title or not description:
            return jsonify({"success": False, "message": "Title and description are required."}), 400

        developer_id = data.get("developer_id")
        if developer_id is not None:
            dev = db.session.get(User, int(developer_id))
            if not dev or dev.role != "developer":
                return jsonify({"success": False, "message": "Invalid developer selected."}), 400
            p.developer_id = dev.id
            if p.status == "open":
                p.status = "assigned"

        p.title = title
        p.description = description
        if data.get("category"):
            p.category = str(data.get("category")).strip()
        if data.get("budget_paise") is not None:
            p.budget_paise = max(0, int(data.get("budget_paise") or 0))
        db.session.commit()
        return jsonify({"success": True, "project_id": p.id, "project": _serialize_client_project(p)}), 200

    return jsonify({
        "success": True,
        "project": _serialize_client_project(p),
    }), 200


@client_bp.route("/payments", methods=["GET"])
@roles_required("client", "admin")
def payments(user):
    rows = Payment.query.filter_by(client_id=user.id).order_by(Payment.created_at.desc()).all()
    return jsonify({
        "success": True,
        "payments": [
            {
                "id": pay.id,
                "project_id": pay.project_id,
                "milestone_label": pay.milestone_label,
                "amount_paise": pay.amount_paise,
                "provider": pay.provider,
                "status": pay.status,
            }
            for pay in rows
        ],
    }), 200