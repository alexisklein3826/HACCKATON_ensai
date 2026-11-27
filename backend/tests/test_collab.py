from datetime import datetime, timedelta

from conftest import register


def _project(client):
    a, b, c = register(client, "alexis", "Alexis"), register(client, "remi", "Rémi"), register(client, "marius", "Marius")
    g = client.post("/api/groups", headers=a["h"], json={"name": "G"}).json()
    for who in (b, c):
        client.post("/api/groups/join", headers=who["h"], json={"invite_code": g["invite_code"]})
    deadline = (datetime.now() + timedelta(days=10)).isoformat()
    p = client.post(f"/api/groups/{g['id']}/projects", headers=a["h"],
                    json={"title": "P", "deadline": deadline, "type": "rapport", "status": "draft"}).json()
    for who in (a, b, c):
        client.put("/api/me/profile", headers=who["h"], json={"availability": [["matin", "aprem", "soir"]] * 7})
        client.put(f"/api/projects/{p['id']}/answer", headers=who["h"], json={})
    p = client.post(f"/api/projects/{p['id']}/plan", headers=a["h"], json={"tasks": [
        {"title": "Rapport", "est_hours": 4, "assignee_id": a["user"]["id"]}]}).json()
    return a, b, c, g, p


def _notifs(client, who):
    return client.get("/api/notifications", headers=who["h"]).json()["items"]


def test_task_comments_and_mentions(client):
    a, b, c, g, p = _project(client)
    tid = p["tasks"][0]["id"]
    r = client.post(f"/api/tasks/{tid}/comments", headers=b["h"], json={"body": "J'ai fini l'intro, @marius tu peux relire ?"})
    assert r.status_code == 201, r.text
    assert [n["kind"] for n in _notifs(client, c)] == ["task_mention"]  # mentionné
    assert [n["kind"] for n in _notifs(client, a)] == ["task_comment"]  # responsable de la tâche
    assert _notifs(client, c)[0]["task_id"] == tid
    comments = client.get(f"/api/tasks/{tid}/comments", headers=a["h"]).json()
    assert len(comments) == 1 and comments[0]["author"]["username"] == "remi"
    proj = client.get(f"/api/projects/{p['id']}", headers=a["h"]).json()
    assert proj["tasks"][0]["comments_count"] == 1
    assert client.delete(f"/api/comments/{comments[0]['id']}", headers=a["h"]).status_code == 404  # pas l'auteur
    assert client.delete(f"/api/comments/{comments[0]['id']}", headers=b["h"]).status_code == 204


def test_join_task_shares_hours(client):
    a, b, c, g, p = _project(client)
    tid = p["tasks"][0]["id"]
    t = client.post(f"/api/tasks/{tid}/join", headers=b["h"]).json()
    assert t["assignee_id"] == a["user"]["id"] and t["members"] == [b["user"]["id"]]

    def hours(who):
        return sum((datetime.fromisoformat(e["end"]) - datetime.fromisoformat(e["start"])).total_seconds() / 3600
                   for e in client.get("/api/events", headers=who["h"]).json() if e["task_id"] == tid)
    assert hours(a) == 2 and hours(b) == 2  # 4 h partagées en deux
    health = client.get(f"/api/projects/{p['id']}/health", headers=a["h"]).json()
    assert {m["user_id"]: m["hours_assigned"] for m in health["members"]}[b["user"]["id"]] == 2
    # le responsable se retire : le co-équipier prend le relais
    t = client.delete(f"/api/tasks/{tid}/join", headers=a["h"]).json()
    assert t["assignee_id"] == b["user"]["id"] and t["members"] == []
    assert hours(a) == 0 and hours(b) == 4


def test_polls(client):
    a, b, c, g, p = _project(client)
    r = client.post(f"/api/projects/{p['id']}/polls", headers=a["h"],
                    json={"question": "On se voit quand ?", "options": ["Lundi", "Mardi", " "], "multiple": False})
    assert r.status_code == 201, r.text
    poll = r.json()
    assert len(poll["options"]) == 2 and poll["members_count"] == 3
    assert any(n["kind"] == "poll" for n in _notifs(client, b))
    o1, o2 = (o["id"] for o in poll["options"])
    assert client.post(f"/api/polls/{poll['id']}/vote", headers=b["h"], json={"option_ids": [o1, o2]}).status_code == 422
    v = client.post(f"/api/polls/{poll['id']}/vote", headers=b["h"], json={"option_ids": [o2]}).json()
    assert v["my_votes"] == [o2] and v["voters_count"] == 1
    v = client.post(f"/api/polls/{poll['id']}/vote", headers=b["h"], json={"option_ids": [o1]}).json()
    assert [len(o["voters"]) for o in v["options"]] == [1, 0]  # le vote est remplacé
    assert client.post(f"/api/polls/{poll['id']}/close", headers=b["h"]).status_code == 403
    assert client.post(f"/api/polls/{poll['id']}/close", headers=a["h"]).json()["closed"] is True
    assert client.post(f"/api/polls/{poll['id']}/vote", headers=c["h"], json={"option_ids": [o1]}).status_code == 409
    # suppression du projet : sondages, commentaires et co-équipiers partent avec
    client.post(f"/api/tasks/{p['tasks'][0]['id']}/comments", headers=a["h"], json={"body": "ok"})
    assert client.delete(f"/api/projects/{p['id']}", headers=a["h"]).status_code == 204


def test_task_for_two_from_the_start(client):
    a, b, c, g, p = _project(client)
    pid = p["id"]
    # nouvelle tâche créée directement à deux via le rétroplanning d'un autre brouillon
    deadline = (datetime.now() + timedelta(days=10)).isoformat()
    d = client.post(f"/api/groups/{g['id']}/projects", headers=a["h"],
                    json={"title": "Oral", "deadline": deadline, "type": "oral", "status": "draft"}).json()
    for who in (a, b, c):
        client.put(f"/api/projects/{d['id']}/answer", headers=who["h"], json={})
    prev = client.post(f"/api/groups/{g['id']}/projects/assign", headers=a["h"], json={"deadline": deadline, "project_id": d["id"],
                       "tasks": [{"title": "Slides", "est_hours": 4, "members": [b["user"]["id"], c["user"]["id"]]}]}).json()
    t = prev["tasks"][0]
    assert t["assignee_id"] == b["user"]["id"] and t["members"] == [c["user"]["id"]]
    out = client.post(f"/api/projects/{d['id']}/plan", headers=a["h"], json={"tasks": prev["tasks"]}).json()
    task = out["tasks"][0]
    assert task["assignee_id"] == b["user"]["id"] and task["members"] == [c["user"]["id"]]
    assert sum(1 for e in client.get("/api/events", headers=c["h"]).json() if e["task_id"] == task["id"]) >= 1
    # changer directement les personnes d'une tâche existante (kanban)
    tid = p["tasks"][0]["id"]
    r = client.put(f"/api/tasks/{tid}/people", headers=a["h"], json={"user_ids": [c["user"]["id"], a["user"]["id"]]}).json()
    assert r["assignee_id"] == c["user"]["id"] and r["members"] == [a["user"]["id"]]
    assert any(n["kind"] == "task_added" for n in client.get("/api/notifications", headers=c["h"]).json()["items"])
    assert client.put(f"/api/tasks/{tid}/people", headers=a["h"], json={"user_ids": [999]}).status_code == 422
    assert pid


def test_rights_and_leave_group(client):
    a, b, c, g, p = _project(client)  # a = créateur du groupe (propriétaire) et du projet
    # fichier envoyé par Rémi : Marius ne peut pas le supprimer, le propriétaire si
    f = client.post(f"/api/groups/{g['id']}/files", headers=b["h"], data={"subject": "X"},
                    files={"file": ("n.txt", b"x", "text/plain")}).json()
    assert client.delete(f"/api/files/{f['id']}", headers=c["h"]).status_code == 403
    assert client.delete(f"/api/files/{f['id']}", headers=a["h"]).status_code == 204
    # projet : seul le créateur / propriétaire peut le supprimer
    assert client.delete(f"/api/projects/{p['id']}", headers=b["h"]).status_code == 403
    # le propriétaire quitte le groupe : sa tâche passe au co-équipier, la propriété est transmise
    tid = p["tasks"][0]["id"]
    client.post(f"/api/tasks/{tid}/join", headers=b["h"])
    assert client.delete(f"/api/groups/{g['id']}/leave", headers=a["h"]).status_code == 204
    t = next(x for x in client.get(f"/api/projects/{p['id']}", headers=b["h"]).json()["tasks"] if x["id"] == tid)
    assert t["assignee_id"] == b["user"]["id"] and t["members"] == []
    grp = client.get(f"/api/groups/{g['id']}", headers=b["h"]).json()
    assert grp["created_by"] == b["user"]["id"] and a["user"]["id"] not in [m["id"] for m in grp["members"]]
    assert client.delete(f"/api/projects/{p['id']}", headers=b["h"]).status_code == 204  # nouveau propriétaire
