import json
from flask import Blueprint, jsonify, request
from database import db
from models import DeveloperProfile, Payment, Project, ProjectFile, ProjectRequest, Review, User
from routes.auth import roles_required

developer_bp = Blueprint("developer", __name__, url_prefix="/api/developer")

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


def _serialize_dev_projects_batch(project_list):
    if not project_list:
        return []
    proj_ids = [p.id for p in project_list]
    client_ids = {p.client_id for p in project_list if p.client_id}

    clients_by_id = {u.id: u for u in User.query.filter(User.id.in_(client_ids)).all()} if client_ids else {}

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
        client = clients_by_id.get(p.client_id)
        model_files = models_by_pid.get(p.id, [])
        latest_model = model_files[0] if model_files else None
        pays = pays_by_pid.get(p.id, [])
        latest_pay_status = pays[0].status if pays else "unpaid"
        rev = reviews_by_pid.get(p.id)

        result.append({
            "id": p.id,
            "client_id": p.client_id,
            "client_name": client.full_name if client else f"Client #{p.client_id}",
            "title": p.title,
            "description": p.description,
            "category": p.category,
            "budget_paise": p.budget_paise,
            "status": p.status,
            "developer_checklist": _parse_checklist(p.developer_checklist_json),
            "client_rating": rev.rating if rev else None,
            "client_review": rev.comment if rev else None,
            "rated_at": rev.updated_at.isoformat() if rev and rev.updated_at else None,
            "has_3d_model": latest_model is not None,
            "latest_model_id": latest_model.id if latest_model else None,
            "latest_model_filename": latest_model.original_filename if latest_model else None,
            "latest_model_format": latest_model.file_format if latest_model else None,
            "payment_status": latest_pay_status,
            "created_at": p.created_at.isoformat() if p.created_at else None,
            "updated_at": p.updated_at.isoformat() if p.updated_at else None,
        })
    return result


def _serialize_dev_project(p):
    return _serialize_dev_projects_batch([p])[0]


@developer_bp.route("/projects", methods=["GET"])
@roles_required("developer", "admin")
def assigned_projects(user):
    items = Project.query.filter_by(developer_id=user.id).order_by(Project.created_at.desc()).all()
    return jsonify({
        "success": True,
        "projects": _serialize_dev_projects_batch(items),
    }), 200


@developer_bp.route("/projects/<int:project_id>", methods=["GET"])
@roles_required("developer", "admin")
def project_detail(user, project_id):
    p = db.session.get(Project, project_id)
    if not p or (user.role != "admin" and p.developer_id != user.id):
        return jsonify({"success": False, "message": "Project not found."}), 404
    return jsonify({"success": True, "project": _serialize_dev_project(p)}), 200


@developer_bp.route("/projects/<int:project_id>/status", methods=["PATCH"])
@roles_required("developer", "admin")
def update_project_status(user, project_id):
    p = db.session.get(Project, project_id)
    if not p or (user.role != "admin" and p.developer_id != user.id):
        return jsonify({"success": False, "message": "Project not found."}), 404

    data = request.get_json(silent=True) or {}
    new_status = (data.get("status") or "").strip()
    if new_status not in {"assigned", "in_progress", "in_review", "completed"}:
        return jsonify({"success": False, "message": "Invalid status."}), 400

    p.status = new_status
    db.session.commit()
    return jsonify({"success": True, "project": _serialize_dev_project(p)}), 200


@developer_bp.route("/requests", methods=["GET", "POST"])
@roles_required("developer", "admin")
def requests_handler(user):
    if request.method == "GET":
        query = ProjectRequest.query if user.role == "admin" else ProjectRequest.query.filter_by(developer_id=user.id)
        reqs = query.order_by(ProjectRequest.created_at.desc()).all()
        proj_ids = {r.project_id for r in reqs}
        projects_by_id = {p.id: p for p in Project.query.filter(Project.id.in_(proj_ids)).all()} if proj_ids else {}
        client_ids = {p.client_id for p in projects_by_id.values()}
        clients_by_id = {u.id: u for u in User.query.filter(User.id.in_(client_ids)).all()} if client_ids else {}
        return jsonify({
            "success": True,
            "requests": [
                {
                    "id": r.id,
                    "project_id": r.project_id,
                    "project_title": projects_by_id[r.project_id].title if r.project_id in projects_by_id else f"Project #{r.project_id}",
                    "client_name": (
                        clients_by_id[projects_by_id[r.project_id].client_id].full_name
                        if r.project_id in projects_by_id and projects_by_id[r.project_id].client_id in clients_by_id
                        else None
                    ),
                    "proposed_amount_paise": r.proposed_amount_paise,
                    "status": r.status,
                    "message": r.message,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r in reqs
            ],
        }), 200

    data = request.get_json(silent=True) or {}
    project_id = _safe_int(data.get("project_id"))
    project = db.session.get(Project, project_id) if project_id else None
    if not project:
        return jsonify({"success": False, "message": "Project not found."}), 404

    parsed_amount = _safe_int(data.get("proposed_amount_paise"), default=project.budget_paise)
    if parsed_amount is None:
        return jsonify({"success": False, "message": "Invalid proposed amount."}), 400

    req = ProjectRequest(
        project_id=project.id,
        developer_id=user.id,
        message=(data.get("message") or "").strip() or None,
        proposed_amount_paise=max(0, parsed_amount),
    )
    db.session.add(req)
    db.session.commit()
    return jsonify({"success": True, "request_id": req.id}), 201


@developer_bp.route("/requests/<int:req_id>/respond", methods=["POST"])
@roles_required("developer", "admin")
def respond_request(user, req_id):
    if user.role == "admin":
        req = db.session.get(ProjectRequest, req_id)
    else:
        req = ProjectRequest.query.filter_by(id=req_id, developer_id=user.id).first()
    if not req:
        return jsonify({"success": False, "message": "Request not found."}), 404

    data = request.get_json(silent=True) or {}
    decision = (data.get("status") or "").strip().lower()
    if decision not in {"accepted", "rejected"}:
        return jsonify({"success": False, "message": "Status must be accepted or rejected."}), 400

    req.status = decision
    project = db.session.get(Project, req.project_id)
    if project and decision == "accepted":
        if not project.developer_id:
            project.developer_id = req.developer_id
        if project.status in {"open", "assigned"}:
            project.status = "in_progress"
    db.session.commit()
    return jsonify({"success": True, "status": req.status, "project_id": req.project_id}), 200


@developer_bp.route("/projects/<int:project_id>/checklist", methods=["PATCH"])
@roles_required("developer", "admin")
def update_project_checklist(user, project_id):
    p = db.session.get(Project, project_id)
    if not p or (user.role != "admin" and p.developer_id != user.id):
        return jsonify({"success": False, "message": "Project not found."}), 404

    data = request.get_json(silent=True) or {}
    current = _parse_checklist(p.developer_checklist_json)
    for key in DEFAULT_CHECKLIST:
        if key in data:
            current[key] = bool(data[key])

    p.developer_checklist_json = json.dumps(current)
    if current.get("ready_for_review") and p.status in {"assigned", "in_progress"}:
        p.status = "in_review"
    db.session.commit()
    return jsonify({"success": True, "project": _serialize_dev_project(p)}), 200


@developer_bp.route("/availability", methods=["GET", "PATCH"])
@roles_required("developer", "admin")
def developer_availability(user):
    prof = DeveloperProfile.query.filter_by(user_id=user.id).first()
    if request.method == "GET":
        return jsonify({
            "success": True,
            "is_available": bool(prof.is_available) if prof else True,
            "rating": float(prof.rating) if prof else 0.0,
        }), 200

    data = request.get_json(silent=True) or {}
    is_available = bool(data.get("is_available", True))
    if not prof:
        prof = DeveloperProfile(user_id=user.id, is_available=is_available)
        db.session.add(prof)
    else:
        prof.is_available = is_available
    db.session.commit()
    return jsonify({"success": True, "is_available": bool(prof.is_available)}), 200


@developer_bp.route("/reviews", methods=["GET"])
@roles_required("developer", "admin")
def developer_reviews(user):
    prof = DeveloperProfile.query.filter_by(user_id=user.id).first()
    reviews = Review.query.filter_by(developer_id=user.id).order_by(Review.updated_at.desc()).all()
    client_ids = {r.client_id for r in reviews}
    proj_ids = {r.project_id for r in reviews}
    clients = {u.id: u for u in User.query.filter(User.id.in_(client_ids)).all()} if client_ids else {}
    projects = {p.id: p for p in Project.query.filter(Project.id.in_(proj_ids)).all()} if proj_ids else {}

    return jsonify({
        "success": True,
        "average_rating": float(prof.rating) if prof else 0.0,
        "is_available": bool(prof.is_available) if prof else True,
        "reviews_count": len(reviews),
        "reviews": [
            {
                "id": r.id,
                "project_id": r.project_id,
                "project_title": projects[r.project_id].title if r.project_id in projects else f"Project #{r.project_id}",
                "client_name": clients[r.client_id].full_name if r.client_id in clients else f"Client #{r.client_id}",
                "rating": r.rating,
                "comment": r.comment,
                "created_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in reviews
        ],
    }), 200


@developer_bp.route("/payments", methods=["GET"])
@roles_required("developer", "admin")
def payments(user):
    rows = Payment.query.filter_by(developer_id=user.id).order_by(Payment.created_at.desc()).all()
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
                "status": pay.status,
                "created_at": pay.created_at.isoformat() if pay.created_at else None,
            }
            for pay in rows
        ],
    }), 200