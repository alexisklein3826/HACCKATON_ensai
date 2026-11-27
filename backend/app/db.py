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
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def get_session():
    with Session(engine) as session:
        yield session
