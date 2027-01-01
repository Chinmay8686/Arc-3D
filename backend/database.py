import os
import re
from pathlib import Path
from dotenv import load_dotenv
from flask_sqlalchemy import SQLAlchemy
import pymysql

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

# Create SQLAlchemy object
db = SQLAlchemy()

_SAFE_DB_NAME_RE = re.compile(r"^[A-Za-z0-9_]+$")


def _password_candidates():
    """Prefer MySQL Workbench password 'root', falling back to blank '' if not 'root'."""
    env_pw = os.getenv("DB_PASSWORD")
    candidates = []
    if env_pw and env_pw != "root":
        candidates.append(env_pw)
    for pw in ("root", ""):
        if pw not in candidates:
            candidates.append(pw)
    return candidates


def resolve_mysql_password(host=None, port=None, user=None):
    """Test MySQL connection using 'root' first, then blank '' if 'root' is rejected."""
    host = host or os.getenv("DB_HOST", "127.0.0.1")
    port = int(port or os.getenv("DB_PORT", "3306"))
    user = user or os.getenv("DB_USER", "root")

    last_error = None
    for pw in _password_candidates():
        try:
            conn = pymysql.connect(
                host=host,
                port=port,
                user=user,
                password=pw,
                connect_timeout=5,
            )
            conn.close()
            os.environ["DB_PASSWORD"] = pw
            return pw
        except pymysql.err.OperationalError as exc:
            last_error = exc
            continue

    raise RuntimeError(
        f"Could not connect to MySQL as '{user}' at {host}:{port} using password 'root' or blank ''. "
        f"Ensure MySQL Server is running. Last error: {last_error}"
    )


def ensure_database_exists(db_name=None, host=None, port=None, user=None):
    """Connect to MySQL (password='root' or '') and create the database if it does not exist."""
    host = host or os.getenv("DB_HOST", "127.0.0.1")
    port = int(port or os.getenv("DB_PORT", "3306"))
    user = user or os.getenv("DB_USER", "root")
    db_name = (db_name or os.getenv("DB_NAME", "arc3d_db")).strip()

    if not _SAFE_DB_NAME_RE.match(db_name):
        raise ValueError(f"Unsafe database name: {db_name!r}")

    password = resolve_mysql_password(host=host, port=port, user=user)
    conn = pymysql.connect(
        host=host,
        port=port,
        user=user,
        password=password,
        autocommit=True,
        connect_timeout=5,
    )
    try:
        with conn.cursor() as cur:
            cur.execute(
                f"CREATE DATABASE IF NOT EXISTS `{db_name}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
    finally:
        conn.close()

    return {
        "host": host,
        "port": port,
        "user": user,
        "password": password,
        "database": db_name,
    }


if __name__ == "__main__":
    import sys
    import time
    import urllib.request

    args = sys.argv[1:]
    if "--check-server" in args:
        try:
            with urllib.request.urlopen("http://127.0.0.1:5000/api/health", timeout=1.5) as resp:
                sys.exit(0 if resp.status == 200 else 1)
        except Exception:
            sys.exit(1)

    if "--wait-server" in args:
        deadline = time.time() + 25
        while time.time() < deadline:
            try:
                with urllib.request.urlopen("http://127.0.0.1:5000/api/health/db", timeout=1.5) as resp:
                    if resp.status == 200:
                        sys.exit(0)
            except Exception:
                time.sleep(0.4)
        sys.exit(1)

    info = ensure_database_exists()
    pw_label = "(blank)" if info["password"] == "" else "******"
    print(f"MySQL connected at {info['host']}:{info['port']} as '{info['user']}' [pw={pw_label}] -> DB '{info['database']}' ready.")
