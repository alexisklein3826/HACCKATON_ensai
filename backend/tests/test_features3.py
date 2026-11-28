from datetime import datetime, time, timedelta

from sqlmodel import Session, select

from conftest import register
from test_collab import _project


def _exam_date(days: int) -> datetime:
    d = datetime.combine((datetime.now() + timedelta(days=days)).date(), time(9))
    return d


def test_exam_revisions_spaced_and_deleted(client):
    a = register(client, "alexis")
    date = _exam_date(8)
    r = client.post("/api/exams", headers=a["h"], json={"subject": "Probabilités", "date": date.isoformat(), "difficulty": 2})
    assert r.status_code == 201, r.text
    x = r.json()
    assert x["prep_hours"] == 8 and abs(x["planned_hours"] - 8) < 0.01 and x["sessions"] >= 6
    evs = [e for e in client.get("/api/events", headers=a["h"]).json() if e["slot_type"] == "revision"]
    assert evs and all(datetime.fromisoformat(e["end"]) <= datetime.combine(date.date(), time(0)) for e in evs)
    assert all((datetime.fromisoformat(e["end"]) - datetime.fromisoformat(e["start"])) <= timedelta(minutes=90) for e in evs)
    # répétition espacée : plus d'heures dans la seconde moitié que dans la première
    mid = datetime.now() + (date - datetime.now()) / 2
    h = lambda es: sum((datetime.fromisoformat(e["end"]) - datetime.fromisoformat(e["start"])).total_seconds() for e in es)  # noqa: E731
    assert h([e for e in evs if datetime.fromisoformat(e["start"]) >= mid]) > h([e for e in evs if datetime.fromisoformat(e["start"]) < mid])
    assert client.get("/api/exams", headers=a["h"]).json()[0]["days_left"] in (8, 9)
    assert client.post(f"/api/exams/{x['id']}/reschedule", headers=a["h"]).json()["sessions"] == x["sessions"]
    # examen passé refusé, examen d'un autre invisible
    assert client.post("/api/exams", headers=a["h"], json={"subject": "X", "date": "2000-01-01T09:00:00"}).status_code == 422
    b = register(client, "remi")
    assert client.delete(f"/api/exams/{x['id']}", headers=b["h"]).status_code == 404
    assert client.delete(f"/api/exams/{x['id']}", headers=a["h"]).status_code == 204
    assert not [e for e in client.get("/api/events", headers=a["h"]).json() if e["slot_type"] == "revision"]
    assert client.get("/api/exams", headers=a["h"]).json() == []


def test_activity_and_report(client):
    a, b, c, g, p = _project(client)
    tid = p["tasks"][0]["id"]
    client.post(f"/api/tasks/{tid}/join", headers=b["h"])
    client.post(f"/api/tasks/{tid}/comments", headers=b["h"], json={"body": "Intro faite"})
    assert client.patch(f"/api/tasks/{tid}", headers=a["h"], json={"status": "done"}).status_code == 200
    acts = client.get(f"/api/projects/{p['id']}/activity", headers=c["h"]).json()
    kinds = [x["kind"] for x in acts]
    assert kinds[0] == "task_status" and acts[0]["label"].startswith("done|") and acts[0]["actor"]["id"] == a["user"]["id"]
    assert {"plan", "task_people", "comment", "project_created"} <= set(kinds)
    rep = client.get(f"/api/projects/{p['id']}/report", headers=c["h"]).json()
    assert rep["progress"] == 1 and rep["done_hours"] == 4 and rep["tasks_done"] == rep["tasks_total"] == 1
    by = {m["user"]["id"]: m for m in rep["members"]}
    assert by[a["user"]["id"]]["hours_done"] == 2 and by[b["user"]["id"]]["share_done"] == 0.5
    assert by[b["user"]["id"]]["comments"] == 1 and by[c["user"]["id"]]["hours_planned"] == 0
    assert by[a["user"]["id"]]["tasks"][0]["shared"] is True
    outsider = register(client, "zoe")
    assert client.get(f"/api/projects/{p['id']}/report", headers=outsider["h"]).status_code in (403, 404)


def test_reminders_sent_once(client):
    from app.db import engine
    from app.models import Notification, Task
    from app.services.reminders import run_reminders

    a, b, c, g, p = _project(client)
    exam = client.post("/api/exams", headers=b["h"], json={"subject": "Stat", "date": _exam_date(3).isoformat()}).json()
    with Session(engine) as s:
        task = s.get(Task, p["tasks"][0]["id"])
        at = task.due - timedelta(hours=2)
        assert run_reminders(s, now=at) >= 1
        assert run_reminders(s, now=at) == 0  # jamais deux fois
        kinds = {n.kind for n in s.exec(select(Notification).where(Notification.user_id == a["user"]["id"]))}
        assert "reminder_task" in kinds
        assert run_reminders(s, now=datetime.fromisoformat(exam["date"]) - timedelta(hours=3)) >= 1
        assert s.exec(select(Notification).where(Notification.user_id == b["user"]["id"],
                                                 Notification.kind == "reminder_exam")).first()
        # tâche terminée : plus de rappel
        task.status = "done"
        s.add(task)
        s.commit()
        n = s.exec(select(Notification).where(Notification.kind == "reminder_task")).all()
        run_reminders(s, now=task.due - timedelta(hours=1))
        assert len(s.exec(select(Notification).where(Notification.kind == "reminder_task")).all()) == len(n)


def test_exam_hours_editable(client):
    a = register(client, "alexis")
    x = client.post("/api/exams", headers=a["h"], json={"subject": "Probas", "date": _exam_date(8).isoformat()}).json()
    r = client.patch(f"/api/exams/{x['id']}", headers=a["h"], json={"prep_hours": 3})
    assert r.status_code == 200, r.text
    assert r.json()["prep_hours"] == 3 and abs(r.json()["planned_hours"] - 3) < 0.01
    assert client.patch(f"/api/exams/{x['id']}", headers=a["h"], json={"date": "2000-01-01T09:00:00"}).status_code == 422


def test_task_partial_progress(client):
    a, b, c, g, p = _project(client)
    tid = p["tasks"][0]["id"]  # « Rapport », 4 h, Alexis
    planned = lambda: sum(  # noqa: E731
        (datetime.fromisoformat(e["end"]) - datetime.fromisoformat(e["start"])).total_seconds() / 3600
        for e in client.get("/api/events", headers=a["h"]).json() if e["task_id"] == tid)
    assert abs(planned() - 4) < 0.01
    t = client.patch(f"/api/tasks/{tid}", headers=a["h"], json={"done_hours": 1.5}).json()
    assert t["done_hours"] == 1.5 and t["status"] == "doing"
    assert abs(planned() - 2.5) < 0.01  # seules les heures restantes sont replanifiées
    rep = client.get(f"/api/projects/{p['id']}/report", headers=a["h"]).json()
    assert rep["done_hours"] == 1.5 and rep["members"][0]["tasks"][0]["hours_done"] == 1.5
    health = client.get(f"/api/projects/{p['id']}/health", headers=a["h"]).json()
    assert abs(health["progress"] - 1.5 / 4) < 0.01
    assert client.get(f"/api/projects/{p['id']}/activity", headers=a["h"]).json()[0]["kind"] == "task_progress"
    assert client.patch(f"/api/tasks/{tid}", headers=a["h"], json={"done_hours": 99}).json()["done_hours"] == 4  # plafonné
