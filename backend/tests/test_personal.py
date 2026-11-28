from conftest import register


def test_personal_tasks_crud_and_isolation(client):
    a, b = register(client, "alexis"), register(client, "remi")
    r = client.post("/api/personal-tasks", headers=a["h"], json={
        "title": "TD probas", "subject": "Probabilités", "due": "2026-12-01T23:59:00", "est_minutes": 90, "priority": "high"})
    assert r.status_code == 201, r.text
    tid = r.json()["id"]
    assert client.get("/api/personal-tasks", headers=b["h"]).json() == []  # privé
    assert client.patch(f"/api/personal-tasks/{tid}", headers=b["h"], json={"done": True}).status_code == 404

    t = client.patch(f"/api/personal-tasks/{tid}", headers=a["h"], json={"done": True}).json()
    assert t["done"] and t["done_at"]
    t = client.patch(f"/api/personal-tasks/{tid}", headers=a["h"], json={"done": False}).json()
    assert not t["done"] and t["done_at"] is None

    assert client.post("/api/personal-tasks", headers=a["h"], json={
        "title": "x", "due": "2026-12-01T10:00:00", "priority": "urgent"}).status_code == 422
    assert client.delete(f"/api/personal-tasks/{tid}", headers=a["h"]).status_code == 204
    assert client.get("/api/personal-tasks", headers=a["h"]).json() == []


def test_personal_progress_and_chosen_slot(client):
    from datetime import datetime, timedelta

    from conftest import register

    a = register(client, "alexis")
    due = (datetime.now() + timedelta(days=5)).replace(hour=23, minute=59, second=0, microsecond=0)
    t = client.post("/api/personal-tasks", headers=a["h"], json={"title": "DM de probas", "subject": "Probabilités",
                                                                  "due": due.isoformat(), "est_minutes": 120}).json()
    # avancement : plafonné au temps estimé
    r = client.patch(f"/api/personal-tasks/{t['id']}", headers=a["h"], json={"done_minutes": 45}).json()
    assert r["done_minutes"] == 45
    assert client.patch(f"/api/personal-tasks/{t['id']}", headers=a["h"], json={"done_minutes": 999}).json()["done_minutes"] == 120
    client.patch(f"/api/personal-tasks/{t['id']}", headers=a["h"], json={"done_minutes": 30})

    # créneaux proposés : libres, de la bonne durée, avant l'échéance
    st = (datetime.now() + timedelta(days=1)).replace(hour=14, minute=0, second=0, microsecond=0)
    client.post("/api/events", headers=a["h"], json={"title": "Cours", "slot_type": "cm", "start": st.isoformat(),
                                                     "end": (st + timedelta(hours=3)).isoformat()})
    slots = client.get(f"/api/personal-tasks/{t['id']}/slots?minutes=60", headers=a["h"]).json()
    assert slots and len(slots) <= 6
    for s in slots:
        s0, s1 = datetime.fromisoformat(s["start"]), datetime.fromisoformat(s["end"])
        assert s1 - s0 == timedelta(hours=1) and s1 <= due and not (s0 < st + timedelta(hours=3) and st < s1)

    # séance à l'heure choisie ; refusée si l'agenda est pris ou dans le passé
    ok = client.post(f"/api/personal-tasks/{t['id']}/schedule", headers=a["h"], json={"start": slots[0]["start"], "minutes": 60})
    assert ok.status_code == 201 and len(ok.json()) == 1
    clash = client.post(f"/api/personal-tasks/{t['id']}/schedule", headers=a["h"], json={"start": st.isoformat(), "minutes": 60})
    assert clash.status_code == 409
    past = client.post(f"/api/personal-tasks/{t['id']}/schedule", headers=a["h"], json={"start": "2000-01-01T10:00:00", "minutes": 60})
    assert past.status_code == 422
    listed = next(x for x in client.get("/api/personal-tasks", headers=a["h"]).json() if x["id"] == t["id"])
    assert listed["planned_minutes"] == 60 and listed["next_session"] == slots[0]["start"]

    # automatique : remplace les séances à venir par le reste (120 − 30 = 90 min)
    auto = client.post(f"/api/personal-tasks/{t['id']}/schedule", headers=a["h"])
    assert auto.status_code == 201
    listed = next(x for x in client.get("/api/personal-tasks", headers=a["h"]).json() if x["id"] == t["id"])
    assert listed["planned_minutes"] == 90

    # terminée : les séances à venir disparaissent de l'agenda
    client.patch(f"/api/personal-tasks/{t['id']}", headers=a["h"], json={"done": True})
    listed = next(x for x in client.get("/api/personal-tasks", headers=a["h"]).json() if x["id"] == t["id"])
    assert listed["planned_minutes"] == 0
    assert not [e for e in client.get("/api/events", headers=a["h"]).json() if e["title"] == "DM de probas"]


def test_overdue_personal_task_still_gets_slots(client):
    from datetime import datetime, timedelta

    from conftest import register

    a = register(client, "alexis")
    t = client.post("/api/personal-tasks", headers=a["h"], json={"title": "Dossier CAF", "subject": "Administratif",
                                                                  "due": (datetime.now() - timedelta(days=1)).isoformat(),
                                                                  "est_minutes": 40}).json()
    slots = client.get(f"/api/personal-tasks/{t['id']}/slots?minutes=30", headers=a["h"]).json()
    assert slots and all(datetime.fromisoformat(s["start"]) > datetime.now() for s in slots)
    assert client.post(f"/api/personal-tasks/{t['id']}/schedule", headers=a["h"]).status_code == 201
