import json
from flask import Blueprint, jsonify, request
from database import db
from models import DeveloperProfile, Payment, Project, ProjectFile, ProjectRequest, Review, User
from routes.auth import roles_required

client_bp = Blueprint("client", __name__, url_prefix="/api/client")

MODEL_FORMATS = {"glb", "gltf", "obj"}
DEFAULT_CHECKLIST = {
    "model_exported": False,
    "renders_verified": False,
    "ready_for_review": False,
}


def _safe_int(value, default=None):
    if value is None or value == "":
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _parse_checklist(raw):
    data = dict(DEFAULT_CHECKLIST)
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                for key in DEFAULT_CHECKLIST:
                    if key in parsed:
                        data[key] = bool(parsed[key])
        except Exception:
            pass
    return data


def _serialize_client_projects_batch(project_list):
    if not project_list:
        return []
    proj_ids = [p.id for p in project_list]
    dev_ids = {p.developer_id for p in project_list if p.developer_id}

    devs_by_id = {u.id: u for u in User.query.filter(User.id.in_(dev_ids)).all()} if dev_ids else {}
    profs_by_uid = {
        prof.user_id: prof
        for prof in DeveloperProfile.query.filter(DeveloperProfile.user_id.in_(dev_ids)).all()
    } if dev_ids else {}

    all_files = (
        ProjectFile.query.filter(ProjectFile.project_id.in_(proj_ids), ProjectFile.upload_status == "confirmed")
        .order_by(ProjectFile.version.desc(), ProjectFile.created_at.desc())
        .all()
    )
    models_by_pid = {}
    for f in all_files:
        if (f.file_format or "").lower() in MODEL_FORMATS:
            models_by_pid.setdefault(f.project_id, []).append(f)

    all_pays = (
        Payment.query.filter(Payment.project_id.in_(proj_ids))
        .order_by(Payment.created_at.desc())
        .all()
    )
    pays_by_pid = {}
    for pay in all_pays:
        pays_by_pid.setdefault(pay.project_id, []).append(pay)

    reviews_by_pid = {
        r.project_id: r
        for r in Review.query.filter(Review.project_id.in_(proj_ids)).all()
    }

    result = []
    for p in project_list:
        dev = devs_by_id.get(p.developer_id) if p.developer_id else None
        dev_profile = profs_by_uid.get(p.developer_id) if p.developer_id else None
        model_files = models_by_pid.get(p.id, [])
        latest_model = model_files[0] if model_files else None
        pays = pays_by_pid.get(p.id, [])
        paid_paise = sum(pay.amount_paise for pay in pays if pay.status in ("escrow_funded", "released"))
        pending_paise = sum(pay.amount_paise for pay in pays if pay.status == "initiated")
        latest_pay_status = pays[0].status if pays else "unpaid"
        rev = reviews_by_pid.get(p.id)

        result.append({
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
            "developer_available": bool(dev_profile.is_available) if dev_profile else True,
            "developer_checklist": _parse_checklist(p.developer_checklist_json),
            "client_rating": rev.rating if rev else None,
            "client_review": rev.comment if rev else None,
            "rated_at": rev.updated_at.isoformat() if rev and rev.updated_at else None,
            "model_count": len(model_files),
            "has_3d_model": latest_model is not None,
            "latest_model_id": latest_model.id if latest_model else None,
            "latest_model_filename": latest_model.original_filename if latest_model else None,
            "latest_model_format": latest_model.file_format if latest_model else None,
            "payment_status": latest_pay_status,
            "paid_paise": paid_paise,
            "pending_paise": pending_paise,
            "created_at": p.created_at.isoformat() if p.created_at else None,
        })
    return result


def _serialize_client_project(p):
    return _serialize_client_projects_batch([p])[0]


@client_bp.route("/developers", methods=["GET"])
@roles_required("client", "admin")
def list_developers(user):
    rows = (
        db.session.query(User, DeveloperProfile)
        .join(DeveloperProfile, DeveloperProfile.user_id == User.id)
        .filter(User.role == "developer", User.is_active.is_(True))
        .all()
    )
    review_counts = dict(
        db.session.query(Review.developer_id, db.func.count(Review.id))
        .group_by(Review.developer_id)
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
            "reviews_count": int(review_counts.get(u.id, 0)),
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
            "projects": _serialize_client_projects_batch(items),
        }), 200

    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    description = (data.get("description") or "").strip()
    if not title or not description:
        return jsonify({"success": False, "message": "Title and description are required."}), 400

    raw_budget = data.get("budget_paise")
    parsed_budget = _safe_int(raw_budget, default=0)
    if parsed_budget is None:
        return jsonify({"success": False, "message": "Invalid budget value."}), 400
    budget_paise = max(0, parsed_budget)

    developer_id = data.get("developer_id")
    if developer_id is not None and developer_id != "":
        parsed_dev_id = _safe_int(developer_id)
        if parsed_dev_id is None:
            return jsonify({"success": False, "message": "Invalid developer selected."}), 400
        dev = db.session.get(User, parsed_dev_id)
        if not dev or dev.role != "developer":
            return jsonify({"success": False, "message": "Invalid developer selected."}), 400
        developer_id = dev.id
    else:
        developer_id = None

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
        if developer_id is not None and developer_id != "":
            parsed_dev_id = _safe_int(developer_id)
            if parsed_dev_id is None:
                return jsonify({"success": False, "message": "Invalid developer selected."}), 400
            dev = db.session.get(User, parsed_dev_id)
            if not dev or dev.role != "developer":
                return jsonify({"success": False, "message": "Invalid developer selected."}), 400
            dev_changed = p.developer_id != dev.id
            p.developer_id = dev.id
            if p.status == "open":
                p.status = "assigned"
            existing_req = ProjectRequest.query.filter_by(project_id=p.id, developer_id=dev.id).first()
            if dev_changed or not existing_req:
                if not existing_req:
                    db.session.add(ProjectRequest(
                        project_id=p.id,
                        developer_id=dev.id,
                        message=description[:400],
                        proposed_amount_paise=p.budget_paise,
                        status="pending",
                    ))

        p.title = title
        p.description = description
        if data.get("category"):
            p.category = str(data.get("category")).strip()
        if data.get("budget_paise") is not None:
            parsed_budget = _safe_int(data.get("budget_paise"), default=0)
            if parsed_budget is None:
                return jsonify({"success": False, "message": "Invalid budget value."}), 400
            p.budget_paise = max(0, parsed_budget)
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
    project_ids = {pay.project_id for pay in rows}
    projects_by_id = {
        p.id: p.title
        for p in Project.query.filter(Project.id.in_(project_ids)).all()
    } if project_ids else {}
    return jsonify({
        "success": True,
        "payments": [
            {
                "id": pay.id,
                "project_id": pay.project_id,
                "project_title": projects_by_id.get(pay.project_id),
                "milestone_label": pay.milestone_label,
                "amount_paise": pay.amount_paise,
                "provider": pay.provider,
                "status": pay.status,
                "created_at": pay.created_at.isoformat() if pay.created_at else None,
            }
            for pay in rows
        ],
    }), 200


@client_bp.route("/projects/<int:project_id>/rating", methods=["POST"])
@roles_required("client", "admin")
def rate_project_developer(user, project_id):
    p = db.session.get(Project, project_id)
    if not p or (user.role != "admin" and p.client_id != user.id):
        return jsonify({"success": False, "message": "Project not found."}), 404
    if not p.developer_id:
        return jsonify({"success": False, "message": "No developer is assigned to this project yet."}), 400

    data = request.get_json(silent=True) or {}
    try:
        rating = int(data.get("rating"))
    except (TypeError, ValueError):
        return jsonify({"success": False, "message": "Rating must be an integer between 1 and 5."}), 400

    if rating < 1 or rating > 5:
        return jsonify({"success": False, "message": "Rating must be between 1 and 5."}), 400

    comment = (data.get("comment") or "").strip()[:1000] or None

    rev = Review.query.filter_by(project_id=p.id).first()
    if rev:
        rev.rating = rating
        rev.comment = comment
    else:
        rev = Review(
            project_id=p.id,
            client_id=p.client_id,
            developer_id=p.developer_id,
            rating=rating,
            comment=comment,
        )
        db.session.add(rev)

    if data.get("mark_completed") and p.status in {"in_review", "in_progress", "assigned"}:
        p.status = "completed"
        for pay in Payment.query.filter_by(project_id=p.id, status="escrow_funded").all():
            pay.status = "released"

    db.session.flush()

    all_ratings = [r.rating for r in Review.query.filter_by(developer_id=p.developer_id).all()]
    avg_rating = round(sum(all_ratings) / len(all_ratings), 1) if all_ratings else float(rating)
    dev_profile = DeveloperProfile.query.filter_by(user_id=p.developer_id).first()
    if dev_profile:
        dev_profile.rating = avg_rating

    db.session.commit()
    return jsonify({
        "success": True,
        "rating": rev.rating,
        "comment": rev.comment,
        "developer_average_rating": avg_rating,
        "project": _serialize_client_project(p),
    }), 200