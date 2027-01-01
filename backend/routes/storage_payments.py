import hashlib
import hmac
import json
import os
import uuid
from pathlib import Path

from flask import Blueprint, jsonify, request, send_from_directory
from werkzeug.utils import secure_filename

from database import db
from models import Payment, Project, ProjectFile, WebhookEvent
from routes.auth import login_required, roles_required

media_bp = Blueprint("media_payments", __name__, url_prefix="/api")

ALLOWED_EXTS = {
    "glb", "gltf", "zip", "blend", "fbx", "obj",
    "pdf", "png", "jpg", "jpeg", "dwg", "dxf", "skp",
}
MODEL_3D_EXTS = {"glb", "gltf", "obj"}
MAX_FILE_BYTES = 250 * 1024 * 1024

MIME_MAP = {
    "glb": "model/gltf-binary",
    "gltf": "model/gltf+json",
    "obj": "text/plain; charset=utf-8",
}


def _safe_int(value, default=None):
    if value is None or value == "":
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _s3_client():
    bucket = os.getenv("S3_BUCKET")
    if not bucket:
        return None, None
    import boto3
    client = boto3.client(
        "s3",
        endpoint_url=os.getenv("S3_ENDPOINT_URL") or None,
        region_name=os.getenv("S3_REGION", "auto"),
        aws_access_key_id=os.getenv("S3_ACCESS_KEY_ID"),
        aws_secret_access_key=os.getenv("S3_SECRET_ACCESS_KEY"),
    )
    return client, bucket


def _can_access_project(user, project):
    return user.role == "admin" or project.client_id == user.id or project.developer_id == user.id


@media_bp.route("/projects/<int:project_id>/upload-url", methods=["POST"])
@login_required
def create_upload_url(user, project_id):
    project = db.session.get(Project, project_id)
    if not project or not _can_access_project(user, project):
        return jsonify({"success": False, "message": "Forbidden."}), 403

    data = request.get_json(silent=True) or {}
    filename = secure_filename(data.get("filename") or "")
    size_bytes = _safe_int(data.get("size_bytes"), default=0)
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if ext not in ALLOWED_EXTS or size_bytes is None or size_bytes <= 0 or size_bytes > MAX_FILE_BYTES:
        return jsonify({"success": False, "message": "Invalid file type or size."}), 400

    latest_ver = (
        db.session.query(db.func.max(ProjectFile.version))
        .filter_by(project_id=project.id)
        .scalar()
        or 0
    )
    key = f"projects/{project.id}/v{latest_ver + 1}/{uuid.uuid4().hex}.{ext}"

    record = ProjectFile(
        project_id=project.id,
        uploaded_by=user.id,
        original_filename=filename,
        storage_key=key,
        file_format=ext,
        file_size_bytes=size_bytes,
        version=latest_ver + 1,
        upload_status="pending",
    )
    db.session.add(record)
    db.session.commit()

    s3, bucket = _s3_client()
    if s3 and bucket:
        upload_url = s3.generate_presigned_url(
            "put_object",
            Params={"Bucket": bucket, "Key": key},
            ExpiresIn=300,
        )
        mode = "presigned_put"
    else:
        upload_url = f"/api/projects/{project.id}/files/{record.id}/local-upload"
        mode = "local_fallback"

    return jsonify({"success": True, "file_id": record.id, "mode": mode, "upload_url": upload_url}), 201


@media_bp.route("/projects/<int:project_id>/files/<int:file_id>/local-upload", methods=["PUT"])
@login_required
def local_upload(user, project_id, file_id):
    project = db.session.get(Project, project_id)
    record = db.session.get(ProjectFile, file_id)
    if not project or not record or record.project_id != project.id or not _can_access_project(user, project):
        return jsonify({"success": False, "message": "Forbidden."}), 403

    base_dir = Path(__file__).resolve().parent.parent / "uploads"
    dest = (base_dir / record.storage_key).resolve()
    if base_dir.resolve() not in dest.parents:
        return jsonify({"success": False, "message": "Invalid storage path."}), 400
    raw_bytes = request.get_data(cache=False)
    if len(raw_bytes) <= 0 or len(raw_bytes) > MAX_FILE_BYTES:
        return jsonify({"success": False, "message": "File is empty or exceeds 250 MB limit."}), 400
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(raw_bytes)
    record.file_size_bytes = len(raw_bytes)
    record.upload_status = "confirmed"
    db.session.commit()
    return jsonify({"success": True, "file_id": record.id}), 200


@media_bp.route("/projects/<int:project_id>/files/<int:file_id>/confirm", methods=["POST"])
@login_required
def confirm_upload(user, project_id, file_id):
    project = db.session.get(Project, project_id)
    record = db.session.get(ProjectFile, file_id)
    if not project or not record or record.project_id != project.id or not _can_access_project(user, project):
        return jsonify({"success": False, "message": "Forbidden."}), 403

    record.upload_status = "confirmed"
    db.session.commit()
    return jsonify({"success": True, "status": record.upload_status}), 200


@media_bp.route("/projects/<int:project_id>/files/<int:file_id>/download-url", methods=["GET"])
@login_required
def download_url(user, project_id, file_id):
    project = db.session.get(Project, project_id)
    record = db.session.get(ProjectFile, file_id)
    if not project or not record or record.project_id != project.id or not _can_access_project(user, project):
        return jsonify({"success": False, "message": "Forbidden."}), 403

    s3, bucket = _s3_client()
    if s3 and bucket:
        url = s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": bucket, "Key": record.storage_key},
            ExpiresIn=120,
        )
        return jsonify({"success": True, "download_url": url}), 200

    uploads_dir = Path(__file__).resolve().parent.parent / "uploads"
    dest = (uploads_dir / record.storage_key).resolve()
    if uploads_dir.resolve() not in dest.parents or not dest.is_file():
        return jsonify({"success": False, "message": "File not found on disk."}), 404
    return send_from_directory(uploads_dir, record.storage_key, as_attachment=True, download_name=record.original_filename)


@media_bp.route("/projects/<int:project_id>/files", methods=["GET"])
@login_required
def list_project_files(user, project_id):
    project = db.session.get(Project, project_id)
    if not project or not _can_access_project(user, project):
        return jsonify({"success": False, "message": "Forbidden."}), 403

    rows = (
        ProjectFile.query.filter_by(project_id=project.id, upload_status="confirmed")
        .order_by(ProjectFile.version.desc(), ProjectFile.created_at.desc())
        .all()
    )
    return jsonify({
        "success": True,
        "project_id": project.id,
        "files": [
            {
                "id": f.id,
                "project_id": f.project_id,
                "uploaded_by": f.uploaded_by,
                "original_filename": f.original_filename,
                "storage_key": f.storage_key,
                "file_format": f.file_format,
                "file_size_bytes": f.file_size_bytes,
                "version": f.version,
                "is_3d_model": (f.file_format or "").lower() in MODEL_3D_EXTS,
                "view_url": f"/api/projects/{project.id}/files/{f.id}/view",
                "download_url": f"/api/projects/{project.id}/files/{f.id}/download-url",
                "created_at": f.created_at.isoformat() if f.created_at else None,
            }
            for f in rows
        ],
    }), 200


@media_bp.route("/projects/<int:project_id>/files/<int:file_id>/view", methods=["GET"])
@login_required
def view_project_file(user, project_id, file_id):
    project = db.session.get(Project, project_id)
    record = db.session.get(ProjectFile, file_id)
    if not project or not record or record.project_id != project.id or not _can_access_project(user, project):
        return jsonify({"success": False, "message": "Forbidden."}), 403

    s3, bucket = _s3_client()
    if s3 and bucket:
        url = s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": bucket, "Key": record.storage_key},
            ExpiresIn=120,
        )
        return jsonify({"success": True, "view_url": url}), 200

    uploads_dir = Path(__file__).resolve().parent.parent / "uploads"
    dest = (uploads_dir / record.storage_key).resolve()
    if uploads_dir.resolve() not in dest.parents or not dest.is_file():
        return jsonify({"success": False, "message": "Model file not found on disk."}), 404

    ext = (record.file_format or "").lower()
    return send_from_directory(
        uploads_dir,
        record.storage_key,
        as_attachment=False,
        mimetype=MIME_MAP.get(ext, "application/octet-stream"),
    )


@media_bp.route("/projects/<int:project_id>/models/upload", methods=["POST"])
@roles_required("developer", "admin")
def upload_project_model(user, project_id):
    project = db.session.get(Project, project_id)
    if not project or (user.role != "admin" and project.developer_id != user.id):
        return jsonify({"success": False, "message": "Forbidden."}), 403

    uploaded = request.files.get("file")
    if not uploaded or not uploaded.filename:
        return jsonify({"success": False, "message": "Please select a 3D model file to upload."}), 400

    filename = secure_filename(uploaded.filename)
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in MODEL_3D_EXTS:
        return jsonify({
            "success": False,
            "message": "Unsupported 3D model format. Upload .glb, .gltf, or .obj.",
        }), 400

    raw_bytes = uploaded.read()
    size_bytes = len(raw_bytes)
    if size_bytes <= 0 or size_bytes > MAX_FILE_BYTES:
        return jsonify({"success": False, "message": "File is empty or exceeds 250 MB limit."}), 400

    latest_ver = (
        db.session.query(db.func.max(ProjectFile.version))
        .filter_by(project_id=project.id)
        .scalar()
        or 0
    )
    key = f"projects/{project.id}/v{latest_ver + 1}/{uuid.uuid4().hex}.{ext}"

    base_dir = Path(__file__).resolve().parent.parent / "uploads"
    dest = (base_dir / key).resolve()
    if base_dir.resolve() not in dest.parents:
        return jsonify({"success": False, "message": "Invalid storage path."}), 400
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(raw_bytes)

    record = ProjectFile(
        project_id=project.id,
        uploaded_by=user.id,
        original_filename=filename,
        storage_key=key,
        file_format=ext,
        file_size_bytes=size_bytes,
        version=latest_ver + 1,
        upload_status="confirmed",
    )
    db.session.add(record)

    if project.status in {"open", "assigned", "in_progress"}:
        project.status = "in_review"

    db.session.commit()

    return jsonify({
        "success": True,
        "file": {
            "id": record.id,
            "project_id": project.id,
            "original_filename": record.original_filename,
            "storage_key": record.storage_key,
            "file_format": record.file_format,
            "file_size_bytes": record.file_size_bytes,
            "version": record.version,
            "view_url": f"/api/projects/{project.id}/files/{record.id}/view",
            "download_url": f"/api/projects/{project.id}/files/{record.id}/download-url",
        },
        "project_status": project.status,
    }), 201


@media_bp.route("/payments/create-order", methods=["POST"])
@roles_required("client", "admin")
def create_payment_order(user):
    data = request.get_json(silent=True) or {}
    project_id = _safe_int(data.get("project_id"))
    project = db.session.get(Project, project_id) if project_id else None
    if not project or (user.role != "admin" and project.client_id != user.id):
        return jsonify({"success": False, "message": "Project not found."}), 404

    amount_paise = _safe_int(data.get("amount_paise"), default=0)
    if amount_paise is None or amount_paise <= 0:
        return jsonify({"success": False, "message": "Amount must be positive."}), 400

    idem_key = (data.get("idempotency_key") or f"pay-{uuid.uuid4().hex}").strip()
    existing = Payment.query.filter_by(idempotency_key=idem_key).first()
    if existing:
        if existing.status == "initiated" and existing.amount_paise != amount_paise:
            existing.amount_paise = amount_paise
        if existing.status == "initiated" and data.get("confirm_demo"):
            existing.status = "escrow_funded"
            existing.provider_payment_id = existing.provider_payment_id or f"demo_pay_{uuid.uuid4().hex[:10]}"
        db.session.commit()
        return jsonify({
            "success": True,
            "payment_id": existing.id,
            "order_id": existing.provider_order_id,
            "status": existing.status,
        }), 200

    initial_status = "escrow_funded" if data.get("confirm_demo") else "initiated"
    payment = Payment(
        project_id=project.id,
        client_id=project.client_id,
        developer_id=project.developer_id,
        milestone_label=(data.get("milestone_label") or "Milestone 1").strip(),
        amount_paise=amount_paise,
        provider="manual_escrow",
        provider_order_id=f"order_{uuid.uuid4().hex[:12]}",
        provider_payment_id=f"demo_pay_{uuid.uuid4().hex[:10]}" if initial_status == "escrow_funded" else None,
        idempotency_key=idem_key,
        status=initial_status,
    )
    db.session.add(payment)
    db.session.commit()
    return jsonify({
        "success": True,
        "payment_id": payment.id,
        "order_id": payment.provider_order_id,
        "status": payment.status,
    }), 201


@media_bp.route("/payments/webhook", methods=["POST"])
def payment_webhook():
    secret = (os.getenv("PAYMENT_WEBHOOK_SECRET") or "").encode()
    signature = request.headers.get("X-Arc3D-Signature", "")
    raw_body = request.get_data()

    expected = hmac.new(secret, raw_body, hashlib.sha256).hexdigest() if secret else ""
    if not secret or not hmac.compare_digest(expected, signature):
        return jsonify({"success": False, "message": "Invalid webhook signature."}), 401

    payload = request.get_json(silent=True) or {}
    event_id = str(payload.get("event_id") or "")
    order_id = str(payload.get("order_id") or "")
    new_status = payload.get("status")

    if not event_id or new_status not in {"escrow_funded", "released", "failed", "refunded"}:
        return jsonify({"success": False, "message": "Invalid payload."}), 400

    if WebhookEvent.query.filter_by(event_id=event_id).first():
        return jsonify({"success": True, "duplicate": True}), 200

    payment = Payment.query.filter_by(provider_order_id=order_id).first()
    if not payment:
        return jsonify({"success": False, "message": "Payment not found."}), 404

    db.session.add(WebhookEvent(provider="gateway", event_id=event_id, payload_json=json.dumps(payload)))
    payment.status = new_status
    if payload.get("payment_id"):
        payment.provider_payment_id = str(payload["payment_id"])
    db.session.commit()
    return jsonify({"success": True, "payment_id": payment.id, "status": payment.status}), 200