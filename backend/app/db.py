import os
from pathlib import Path

from sqlmodel import Session, SQLModel, create_engine

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = Path(os.getenv("GP_UPLOAD_DIR", BASE_DIR / "uploads"))
DB_URL = os.getenv("GP_DB_URL", f"sqlite:///{BASE_DIR / 'grouppilot.db'}")

engine = create_engine(DB_URL, connect_args={"check_same_thread": False})


def init_db() -> None:
    from app import models  # noqa: F401  (enregistre les tables)

    SQLModel.metadata.create_all(engine)
    _migrate()
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def _migrate() -> None:
    """Mini-migration SQLite : ajoute les colonnes récentes aux bases existantes, puis classe
    les anciens événements (matière / type / couleur)."""
    if not DB_URL.startswith("sqlite"):
        return
    new_columns = {
        "events": [("subject", "VARCHAR"), ("slot_type", "VARCHAR"), ("color", "VARCHAR"), ("rsvp", "VARCHAR")],
        "projects": [("status", "VARCHAR DEFAULT 'active'"), ("created_by", "INTEGER")],
        "user_profiles": [("lunch_time", "VARCHAR DEFAULT '12:15'"), ("dinner_time", "VARCHAR DEFAULT '19:30'"),
                          ("class_break", "INTEGER DEFAULT 0"), ("heavy_day", "FLOAT DEFAULT 0")],
        "channels": [("member_ids", "JSON")],
        "personal_tasks": [("done_minutes", "INTEGER DEFAULT 0")],
        "tasks": [("skill", "VARCHAR"), ("done_hours", "FLOAT DEFAULT 0")],
        "notifications": [("task_id", "INTEGER"), ("poll_id", "INTEGER")],
        "project_answers": [("wanted_skills", "JSON"), ("avoid_skills", "JSON"),
                            ("familiarity", "VARCHAR DEFAULT 'aise'"), ("work_mode", "VARCHAR DEFAULT 'binome'"),
                            ("note", "VARCHAR DEFAULT ''")],
        "users": [("avatar", "TEXT"), ("email", "VARCHAR"), ("email_notifs", "BOOLEAN DEFAULT 1"), ("google_sub", "VARCHAR")],
    }
    with engine.begin() as conn:
        for table, columns in new_columns.items():
            cols = {r[1] for r in conn.exec_driver_sql(f"PRAGMA table_info({table})")}
            for name, typ in columns:
                if name not in cols:
                    conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {name} {typ}")
    from app.routers.events import backfill_events

    with Session(engine) as session:
        backfill_events(session)


def get_session():
    with Session(engine) as session:
        yield session
