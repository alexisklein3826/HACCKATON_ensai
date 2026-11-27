from datetime import datetime, timedelta

from conftest import register
from test_collab import _project


def test_delete_account_cleans_everything(client):
    a, b, c, g, p = _project(client)
    tid = p["tasks"][0]["id"]
    # b laisse des traces partout : tâche, commentaire, sondage, vote, message, fichier, examen
    client.post(f"/api/tasks/{tid}/join", headers=b["h"])
    client.post(f"/api/tasks/{tid}/comments", headers=b["h"], json={"body": "@alexis regarde"})
    poll = client.post(f"/api/projects/{p['id']}/polls", headers=b["h"], json={"question": "Q ?", "options": ["x", "y"]}).json()
    client.post(f"/api/polls/{poll['id']}/vote", headers=a["h"], json={"option_ids": [poll["options"][0]["id"]]})
    ch = client.get(f"/api/projects/{p['id']}/channels", headers=b["h"]).json()[0]
    msg = client.post(f"/api/channels/{ch['id']}/messages", headers=b["h"], json={"body": "salut @alexis"}).json()
    client.post(f"/api/channels/{ch['id']}/messages", headers=a["h"], json={"body": "re", "reply_to_id": msg["id"]})
    client.post(f"/api/groups/{g['id']}/files", headers=b["h"], files={"file": ("n.md", b"# notes", "text/markdown")})
    client.post("/api/exams", headers=b["h"], json={"subject": "Stat", "date": (datetime.now() + timedelta(days=5)).isoformat()})
    # b crée aussi son propre groupe, dont il est le seul membre
    solo = client.post("/api/groups", headers=b["h"], json={"name": "Solo"}).json()

    assert client.post("/api/auth/delete-account", headers=b["h"], json={"password": "faux"}).status_code == 400
    assert client.post("/api/auth/delete-account", headers=b["h"], json={"password": "secret12"}).status_code == 204
    assert client.get("/api/auth/me", headers=b["h"]).status_code == 401
    assert client.post("/api/auth/login", json={"username": "remi", "password": "secret12"}).status_code == 401
    # le reste du groupe fonctionne toujours
    for url in (f"/api/projects/{p['id']}", f"/api/projects/{p['id']}/polls", f"/api/channels/{ch['id']}/messages",
                f"/api/groups/{g['id']}/files", f"/api/projects/{p['id']}/report", f"/api/projects/{p['id']}/activity",
                "/api/notifications", f"/api/tasks/{tid}/comments", f"/api/groups/{g['id']}"):
        assert client.get(url, headers=a["h"]).status_code == 200, url
    proj = client.get(f"/api/projects/{p['id']}", headers=a["h"]).json()
    assert b["user"]["id"] not in proj["tasks"][0]["members"] + [proj["tasks"][0]["assignee_id"]]
    assert client.get(f"/api/projects/{p['id']}/polls", headers=a["h"]).json() == []
    assert len(client.get(f"/api/groups/{g['id']}/files", headers=a["h"]).json()) == 1  # le fichier reste au groupe
    assert len(client.get(f"/api/groups/{g['id']}", headers=a["h"]).json()["members"]) == 2
    assert client.get(f"/api/groups/{solo['id']}", headers=a["h"]).status_code in (403, 404)
    # le nom d'utilisateur est libre de nouveau
    assert register(client, "remi")["user"]["username"] == "remi"
