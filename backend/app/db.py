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
    with engine.begin() as conn:
        cols = {r[1] for r in conn.exec_driver_sql("PRAGMA table_info(events)")}
        missing = [c for c in ("subject", "slot_type", "color") if c not in cols]
        for c in missing:
            conn.exec_driver_sql(f"ALTER TABLE events ADD COLUMN {c} VARCHAR")
    from app.routers.events import backfill_events

    with Session(engine) as session:
        backfill_events(session)


def get_session():
    with Session(engine) as session:
        yield session
