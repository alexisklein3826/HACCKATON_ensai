import os
import sys
import tempfile
from pathlib import Path

_tmp = tempfile.mkdtemp()
os.environ["GP_DB_URL"] = f"sqlite:///{Path(_tmp) / 'test.db'}"
os.environ["GP_UPLOAD_DIR"] = str(Path(_tmp) / "uploads")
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
