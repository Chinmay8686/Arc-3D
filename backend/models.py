from datetime import datetime, timezone
from database import db


def utcnow():
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(180), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(
        db.Enum("client", "developer", "admin", name="user_role"),
        nullable=False,
        default="client",
    )
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    developer_profile = db.relationship(
        "DeveloperProfile", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )

    def to_dict(self):
        return {
            "id": self.id,
            "full_name": self.full_name,
            "email": self.email,
            "role": self.role,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat(),
        }


class DeveloperProfile(db.Model):
    __tablename__ = "developer_profiles"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), unique=True, nullable=False)
    specialization = db.Column(db.String(120), nullable=False, default="3D Modeling")
    bio = db.Column(db.Text, nullable=True)
    portfolio_url = db.Column(db.String(255), nullable=True)
    hourly_rate_paise = db.Column(db.Integer, nullable=False, default=0)
    skills = db.Column(db.String(255), nullable=True)  # e.g., "Blender,Three.js,CAD"
    is_available = db.Column(db.Boolean, nullable=False, default=True)
    rating = db.Column(db.Float, nullable=False, default=0.0)

    user = db.relationship("User", back_populates="developer_profile")


class Project(db.Model):
    __tablename__ = "projects"

    id = db.Column(db.Integer, primary_key=True)
    client_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    developer_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True, index=True)
    title = db.Column(db.String(160), nullable=False)
    description = db.Column(db.Text, nullable=False)
    category = db.Column(db.String(80), nullable=False, default="General 3D")
    budget_paise = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(
        db.Enum(
            "open",
            "assigned",
            "in_progress",
            "in_review",
            "completed",
            "cancelled",
            name="project_status",
        ),
        nullable=False,
        default="open",
    )
    deadline = db.Column(db.Date, nullable=True)
    developer_checklist_json = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    requests = db.relationship("ProjectRequest", back_populates="project", cascade="all, delete-orphan")
    files = db.relationship("ProjectFile", back_populates="project", cascade="all, delete-orphan")
    payments = db.relationship("Payment", back_populates="project", cascade="all, delete-orphan")
    review = db.relationship("Review", back_populates="project", uselist=False, cascade="all, delete-orphan")


class ProjectRequest(db.Model):
    __tablename__ = "project_requests"

    id = db.Column(db.Integer, primary_key=True)
    project_id = db.Column(db.Integer, db.ForeignKey("projects.id"), nullable=False, index=True)
    developer_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    message = db.Column(db.Text, nullable=True)
    proposed_amount_paise = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(
        db.Enum("pending", "accepted", "rejected", name="request_status"),
        nullable=False,
        default="pending",
    )
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    project = db.relationship("Project", back_populates="requests")


class ProjectFile(db.Model):
    __tablename__ = "project_files"

    id = db.Column(db.Integer, primary_key=True)
    project_id = db.Column(db.Integer, db.ForeignKey("projects.id"), nullable=False, index=True)
    uploaded_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    original_filename = db.Column(db.String(255), nullable=False)
    storage_key = db.Column(db.String(500), nullable=False)  # S3/R2 object key or local relative path
    file_format = db.Column(db.String(20), nullable=False)   # glb, gltf, zip, etc.
    file_size_bytes = db.Column(db.BigInteger, nullable=False, default=0)
    version = db.Column(db.Integer, nullable=False, default=1)
    upload_status = db.Column(
        db.Enum("pending", "confirmed", name="upload_status"),
        nullable=False,
        default="pending",
    )
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    project = db.relationship("Project", back_populates="files")


class Payment(db.Model):
    __tablename__ = "payments"

    id = db.Column(db.Integer, primary_key=True)
    project_id = db.Column(db.Integer, db.ForeignKey("projects.id"), nullable=False, index=True)
    client_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    developer_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    milestone_label = db.Column(db.String(120), nullable=False, default="Milestone 1")
    amount_paise = db.Column(db.Integer, nullable=False)
    provider = db.Column(
        db.Enum("manual_escrow", "razorpay", "stripe", name="payment_provider"),
        nullable=False,
        default="manual_escrow",
    )
    provider_order_id = db.Column(db.String(120), nullable=True, index=True)
    provider_payment_id = db.Column(db.String(120), nullable=True, unique=True)
    idempotency_key = db.Column(db.String(120), unique=True, nullable=False)
    status = db.Column(
        db.Enum("initiated", "escrow_funded", "released", "failed", "refunded", name="payment_status"),
        nullable=False,
        default="initiated",
    )
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    project = db.relationship("Project", back_populates="payments")


class WebhookEvent(db.Model):
    __tablename__ = "webhook_events"

    id = db.Column(db.Integer, primary_key=True)
    provider = db.Column(db.String(40), nullable=False)
    event_id = db.Column(db.String(160), unique=True, nullable=False)
    payload_json = db.Column(db.Text, nullable=False)
    processed_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class Review(db.Model):
    __tablename__ = "reviews"

    id = db.Column(db.Integer, primary_key=True)
    project_id = db.Column(db.Integer, db.ForeignKey("projects.id"), unique=True, nullable=False, index=True)
    client_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    developer_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    rating = db.Column(db.Integer, nullable=False)
    comment = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    project = db.relationship("Project", back_populates="review")