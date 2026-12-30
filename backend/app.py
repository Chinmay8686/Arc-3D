import os
import re
from pathlib import Path

from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from flask_session import Session
from sqlalchemy import text

from config import Config
from database import db
import models  # registers SQLAlchemy models

from routes.admin import admin_bp
from routes.auth import auth_bp
from routes.client import client_bp
from routes.developer import developer_bp
from routes.storage_payments import media_bp

app = Flask(__name__)
app.config.from_object(Config)

if os.getenv("SECRET_KEY"):
    app.config["SECRET_KEY"] = os.getenv("SECRET_KEY")

app.config["SESSION_TYPE"] = "filesystem"
app.config["SESSION_PERMANENT"] = False
app.config["SESSION_USE_SIGNER"] = True
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.getenv("COOKIE_SECURE", "false").lower() == "true"

# Initialize extensions
db.init_app(app)
Session(app)

allowed_env = os.getenv("CORS_ORIGINS")
if allowed_env:
    allowed_origins = [o.strip() for o in allowed_env.split(",") if o.strip()]
else:
    allowed_origins = [re.compile(r"^https?://(127\.0\.0\.1|localhost)(:\d+)?$")]

CORS(app, origins=allowed_origins, supports_credentials=True)

# Register blueprints (each once, after app is created)
app.register_blueprint(auth_bp)
app.register_blueprint(client_bp)
app.register_blueprint(developer_bp)
app.register_blueprint(admin_bp)
app.register_blueprint(media_bp)

FRONTEND_ROOT = Path(__file__).resolve().parent.parent
SAFE_STATIC_PREFIXES = ("css/", "js/", "assets/", "admin/", "client/", "developer/")


@app.route("/")
def home():
    return jsonify({"message": "Welcome to Arc3D Backend!"})


@app.route("/<path:asset>")
def serve_frontend_asset(asset):
    # Prevent serving backend files or dotfiles when accessed directly via :5000
    if asset.startswith("api/") or asset.startswith("backend/") or asset.startswith(".") or "/." in asset:
        return jsonify({"success": False, "message": "Not found."}), 404
    is_root_html = "/" not in asset and asset.endswith(".html")
    is_safe_subdir = asset.startswith(SAFE_STATIC_PREFIXES)
    if not (is_root_html or is_safe_subdir):
        return jsonify({"success": False, "message": "Not found."}), 404
    target = (FRONTEND_ROOT / asset).resolve()
    if FRONTEND_ROOT not in target.parents or not target.is_file():
        return jsonify({"success": False, "message": "Not found."}), 404
    return send_from_directory(FRONTEND_ROOT, asset)


@app.route("/api/health/db")
def database_test():
    try:
        with db.engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return jsonify({"success": True, "message": "MySQL connected successfully!"}), 200
    except Exception:
        app.logger.exception("Database connection failed")
        return jsonify({
            "success": False,
            "message": "Database connection failed. Check server and configuration.",
        }), 500


if __name__ == "__main__":
    app.run(debug=os.getenv("FLASK_DEBUG", "true").lower() == "true")