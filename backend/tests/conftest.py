import os
import sys
import tempfile
from pathlib import Path

_tmp = tempfile.mkdtemp()
os.environ["GP_DB_URL"] = f"sqlite:///{Path(_tmp) / 'test.db'}"
os.environ["GP_UPLOAD_DIR"] = str(Path(_tmp) / "uploads")
# jamais de vrais mails / push / Google pendant les tests (le .env local est ignoré : variables déjà définies)
for _k in ("GP_SMTP_USER", "GP_SMTP_PASSWORD", "GP_VAPID_PUBLIC", "GP_VAPID_PRIVATE", "GP_GOOGLE_CLIENT_ID", "GP_APP_URL", "GP_DEMO_DATE"):
    os.environ[_k] = ""
os.environ["GP_REMINDERS"] = "0"  # pas de boucle de rappels pendant les tests (testée directement)
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlmodel import SQLModel  # noqa: E402

from app.db import engine, init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    SQLModel.metadata.drop_all(engine)
    init_db()
    with TestClient(app) as c:
        yield c


def register(client, username: str, name: str | None = None) -> dict:
    r = client.post("/api/auth/register", json={"username": username, "password": "secret12",
                                                "display_name": name or username.title()})
    assert r.status_code == 201, r.text
    body = r.json()
    return {"user": body["user"], "h": {"Authorization": f"Bearer {body['access_token']}"}}
