from flask import Blueprint, jsonify, request
from database import db
from models import Payment, Project, ProjectFile, ProjectRequest, User
from routes.auth import roles_required

developer_bp = Blueprint("developer", __name__, url_prefix="/api/developer")

MODEL_FORMATS = {"glb", "gltf", "obj"}


def _serialize_dev_project(p):
    client = db.session.get(User, p.client_id) if p.client_id else None
    files = (
        ProjectFile.query.filter_by(project_id=p.id, upload_status="confirmed")
        .order_by(ProjectFile.version.desc(), ProjectFile.created_at.desc())
        .all()
    )
    model_files = [f for f in files if (f.file_format or "").lower() in MODEL_FORMATS]
    latest_model = model_files[0] if model_files else None

    pays = Payment.query.filter_by(project_id=p.id).order_by(Payment.created_at.desc()).all()
    latest_pay_status = pays[0].status if pays else "unpaid"

    return {
        "id": p.id,
        "client_id": p.client_id,
        "client_name": client.full_name if client else f"Client #{p.client_id}",
        "title": p.title,
        "description": p.description,
        "category": p.category,
        "budget_paise": p.budget_paise,
        "status": p.status,
        "has_3d_model": latest_model is not None,
        "latest_model_id": latest_model.id if latest_model else None,
        "latest_model_filename": latest_model.original_filename if latest_model else None,
        "latest_model_format": latest_model.file_format if latest_model else None,
        "payment_status": latest_pay_status,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


@developer_bp.route("/projects", methods=["GET"])
@roles_required("developer", "admin")
def assigned_projects(user):
    items = Project.query.filter_by(developer_id=user.id).order_by(Project.created_at.desc()).all()
    return jsonify({
        "success": True,
        "projects": [_serialize_dev_project(p) for p in items],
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
@roles_required("developer")
def requests_handler(user):
    if request.method == "GET":
        reqs = ProjectRequest.query.filter_by(developer_id=user.id).all()
        return jsonify({
            "success": True,
            "requests": [
                {
                    "id": r.id,
                    "project_id": r.project_id,
                    "proposed_amount_paise": r.proposed_amount_paise,
                    "status": r.status,
                    "message": r.message,
                }
                for r in reqs
            ],
        }), 200

    data = request.get_json(silent=True) or {}
    project_id = data.get("project_id")
    project = db.session.get(Project, project_id) if project_id else None
    if not project:
        return jsonify({"success": False, "message": "Project not found."}), 404

    req = ProjectRequest(
        project_id=project.id,
        developer_id=user.id,
        message=(data.get("message") or "").strip() or None,
        proposed_amount_paise=max(0, int(data.get("proposed_amount_paise") or project.budget_paise)),
    )
    db.session.add(req)
    db.session.commit()
    return jsonify({"success": True, "request_id": req.id}), 201


@developer_bp.route("/requests/<int:req_id>/respond", methods=["POST"])
@roles_required("developer")
def respond_request(user, req_id):
    req = ProjectRequest.query.filter_by(id=req_id, developer_id=user.id).first()
    if not req:
        return jsonify({"success": False, "message": "Request not found."}), 404

    data = request.get_json(silent=True) or {}
    decision = (data.get("status") or "").strip().lower()
    if decision not in {"accepted", "rejected"}:
        return jsonify({"success": False, "message": "Status must be accepted or rejected."}), 400

    req.status = decision
    project = db.session.get(Project, req.project_id)
    if project and decision == "accepted" and project.status in {"open", "assigned"}:
        project.status = "in_progress"
    db.session.commit()
    return jsonify({"success": True, "status": req.status, "project_id": req.project_id}), 200


@developer_bp.route("/payments", methods=["GET"])
@roles_required("developer", "admin")
def payments(user):
    rows = Payment.query.filter_by(developer_id=user.id).order_by(Payment.created_at.desc()).all()
    return jsonify({
        "success": True,
        "payments": [
            {
                "id": pay.id,
                "project_id": pay.project_id,
                "milestone_label": pay.milestone_label,
                "amount_paise": pay.amount_paise,
                "status": pay.status,
            }
            for pay in rows
        ],
    }), 200