import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import URL
from database import ensure_database_exists

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

_db_info = ensure_database_exists()


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-change-me")
    SESSION_FILE_DIR = str(BASE_DIR / "flask_session")

    SQLALCHEMY_DATABASE_URI = URL.create(
        drivername="mysql+pymysql",
        username=_db_info["user"],
        password=_db_info["password"],
        host=_db_info["host"],
        port=_db_info["port"],
        database=_db_info["database"],
    )

    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": 280,
        "pool_size": 10,
        "max_overflow": 20,
    }
