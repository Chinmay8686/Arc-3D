from functools import wraps
from flask import Blueprint, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from database import db
from models import DeveloperProfile, User

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

ALLOWED_REGISTER_ROLES = {"client", "developer"}

# DEV-ONLY: Hardcoded admin credentials for local development.
# Replace with pre-seeded hashed admin records and remove plaintext check before production.
DEV_ADMIN_ACCOUNTS = {
    "chinmay0806@gmail.com": {"password": "admin", "full_name": "Chinmay"},
    "shruti05@gmail.com": {"password": "admin", "full_name": "Shruti"},
}


def get_current_user():
    user_id = session.get("user_id")
    if not user_id:
        return None
    user = db.session.get(User, user_id)
    if not user or not user.is_active:
        session.clear()
        return None
    return user


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_current_user()
        if not user:
            return jsonify({"success": False, "message": "Authentication required."}), 401
        return fn(user, *args, **kwargs)
    return wrapper


def roles_required(*allowed_roles):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = get_current_user()
            if not user:
                return jsonify({"success": False, "message": "Authentication required."}), 401
            if user.role not in allowed_roles:
                return jsonify({"success": False, "message": "Insufficient permissions."}), 403
            return fn(user, *args, **kwargs)
        return wrapper
    return decorator


@auth_bp.route("/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}
    full_name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    role = (data.get("role") or "client").strip().lower()

    if not full_name or not email or len(password) < 8:
        return jsonify({
            "success": False,
            "message": "Full name, valid email, and password (8+ chars) are required.",
        }), 400

    if role not in ALLOWED_REGISTER_ROLES:
        return jsonify({
            "success": False,
            "message": "Role must be client or developer.",
        }), 400

    if User.query.filter_by(email=email).first():
        return jsonify({"success": False, "message": "Email is already registered."}), 409

    user = User(
        full_name=full_name,
        email=email,
        password_hash=generate_password_hash(password),
        role=role,
    )
    db.session.add(user)
    db.session.flush()

    if role == "developer":
        profile = DeveloperProfile(
            user_id=user.id,
            specialization=(data.get("specialization") or "3D Modeling").strip(),
            skills=(data.get("skills") or "").strip() or None,
            portfolio_url=(data.get("portfolio_url") or "").strip() or None,
        )
        db.session.add(profile)

    db.session.commit()

    session.clear()
    session["user_id"] = user.id
    session["role"] = user.role

    return jsonify({"success": True, "user": user.to_dict()}), 201


@auth_bp.route("/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    user = User.query.filter_by(email=email).first()

    # DEV-ONLY: Allow designated admin credentials to sign in cleanly into real DB admin user
    dev_admin = DEV_ADMIN_ACCOUNTS.get(email)
    if dev_admin:
        if password != dev_admin["password"] and not (user and check_password_hash(user.password_hash, password)):
            return jsonify({"success": False, "message": "Invalid email or password."}), 401
        if not user:
            user = User(
                full_name=dev_admin["full_name"],
                email=email,
                password_hash=generate_password_hash(password),
                role="admin",
                is_active=True,
            )
            db.session.add(user)
            db.session.commit()
        else:
            changed = False
            if user.role != "admin":
                user.role = "admin"
                changed = True
            if not user.full_name:
                user.full_name = dev_admin["full_name"]
                changed = True
            if changed:
                db.session.commit()
    elif not user or not check_password_hash(user.password_hash, password):
        return jsonify({"success": False, "message": "Invalid email or password."}), 401

    if not user.is_active:
        return jsonify({"success": False, "message": "Account is inactive."}), 403

    session.clear()
    session["user_id"] = user.id
    session["role"] = user.role

    return jsonify({"success": True, "user": user.to_dict()}), 200


@auth_bp.route("/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"success": True, "message": "Logged out."}), 200


@auth_bp.route("/me", methods=["GET"])
@login_required
def me(user):
    return jsonify({"success": True, "user": user.to_dict()}), 200