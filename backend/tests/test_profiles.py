from datetime import datetime, timedelta

from conftest import register

from app.services.planner import place_sessions
from app.services.prefs import Prefs, awake, preferred

ALL_DAYS = [["matin", "aprem", "soir"]] * 7


def profile(skills, likes=(), avoids=(), wake="08:00", sleep="23:00", availability=ALL_DAYS, chrono="neutre"):
    return {"skills": skills, "likes": list(likes), "avoids": list(avoids), "availability": availability,
            "wake_week": wake, "sleep_week": sleep, "wake_weekend": wake, "sleep_weekend": sleep, "chronotype": chrono}


def iso(d):
    return d.replace(microsecond=0).isoformat()


# --- Services purs -------------------------------------------------------------
def test_awake_and_preferred_windows():
    p = Prefs(wake_week="07:30", sleep_week="00:30", availability=[["matin", "soir"]] * 7, has_profile=True)
    d = datetime(2026, 12, 1).date()  # mardi
    s, e = awake(p, d)
    assert (s.hour, s.minute) == (8, 30) and e == datetime(2026, 12, 1, 23, 30)
    assert [(a.hour, b.hour) for a, b in preferred(p, d)] == [(8, 12), (18, 22)]


def test_place_sessions_blocked_days_and_weekly_cap():
    start, due = datetime(2026, 12, 1, 0, 0), datetime(2026, 12, 4, 23, 0)
    blocked = {datetime(2026, 12, 1).date(), datetime(2026, 12, 2).date()}
    sessions = place_sessions(3, start, due, [], blocked=blocked)
    assert sessions and all(s.date() not in blocked for s, _ in sessions)
    capped = place_sessions(10, start, due, [], weekly_cap=2)
    assert sum((e - s for s, e in capped), timedelta()) == timedelta(hours=2)


def test_place_sessions_respects_preferred_then_chronotype():
    start, due = datetime(2026, 12, 1, 0, 0), datetime(2026, 12, 1, 23, 59)
    p = Prefs(availability=[["soir"]] * 7, chronotype="soir", has_profile=True)
    sessions = place_sessions(1, start, due, [], allowed=lambda d: [awake(p, d)], preferred=lambda d: preferred(p, d))
    assert sessions[0][0].hour >= 18


# --- API -------------------------------------------------------------------------
def test_profile_roundtrip_and_validation(client):
    a = register(client, "alexis")
    assert client.get("/api/me/profile", headers=a["h"]).json()["exists"] is False
    r = client.put("/api/me/profile", headers=a["h"], json=profile({"code": 5, "redaction": 2}, likes=["code"]))
    assert r.status_code == 200 and r.json()["exists"]
    assert client.get("/api/me/profile", headers=a["h"]).json()["skills"]["code"] == 5
    assert client.put("/api/me/profile", headers=a["h"], json=profile({"code": 6})).status_code == 422


def _group(client):
    a, b = register(client, "alexis"), register(client, "remi")
    g = client.post("/api/groups", headers=a["h"], json={"name": "G"}).json()
    client.post("/api/groups/join", headers=b["h"], json={"invite_code": g["invite_code"]})
    client.put("/api/me/profile", headers=a["h"], json=profile({"code": 5, "redaction": 2}, likes=["code"], avoids=["redaction"]))
    client.put("/api/me/profile", headers=b["h"], json=profile({"code": 2, "redaction": 5}, likes=["redaction"], avoids=["code"],
                                                                 wake="10:00", sleep="22:00"))
    return a, b, g


def test_manual_tasks_assigned_by_skills(client):
    a, b, g = _group(client)
    deadline = iso(datetime.now() + timedelta(days=10))
    sugg = client.get(f"/api/groups/{g['id']}/projects/suggestions?type=code", headers=a["h"]).json()
    assert sugg and all(s["skill"] for s in sugg)
    r = client.post(f"/api/groups/{g['id']}/projects/assign", headers=a["h"], json={"deadline": deadline, "tasks": [
        {"title": "Script R", "skill": "code", "est_hours": 4}, {"title": "Rapport", "skill": "redaction", "est_hours": 4}]})
    assert r.status_code == 200, r.text
    tasks = r.json()["tasks"]
    assert tasks[0]["assignee_id"] == a["user"]["id"] and tasks[1]["assignee_id"] == b["user"]["id"]
    assert tasks[0]["reasons"] and tasks[0]["due"] <= tasks[1]["due"]


def test_draft_project_survey_then_activate(client):
    a, b, g = _group(client)
    deadline = iso(datetime.now() + timedelta(days=12))
    p = client.post(f"/api/groups/{g['id']}/projects", headers=a["h"], json={
        "title": "Projet", "deadline": deadline, "type": "mixte", "status": "draft",
        "tasks": [{"title": "Analyse", "skill": "stats", "est_hours": 4}, {"title": "Slides", "skill": "oral", "est_hours": 3}]}).json()
    assert p["status"] == "draft" and all(t["assignee_id"] is None for t in p["tasks"])
    assert not any(e["kind"] == "tache" for e in client.get("/api/events", headers=a["h"]).json())
    pending = client.get("/api/me/pending-surveys", headers=b["h"]).json()
    assert [x["project_id"] for x in pending] == [p["id"]]

    slides = p["tasks"][1]["id"]
    r = client.put(f"/api/projects/{p['id']}/answer", headers=b["h"], json={
        "wanted_skills": ["oral"], "avoid_skills": ["stats"], "max_hours_week": 4, "target": "max", "buffer_days": 3,
        "familiarity": "decouverte", "work_mode": "ensemble", "note": "Partiels le 10",
        "unavailable": [(datetime.now() + timedelta(days=1)).date().isoformat()]})
    assert r.status_code == 200, r.text
    assert client.get("/api/me/pending-surveys", headers=b["h"]).json() == []
    ov = client.get(f"/api/projects/{p['id']}/answers", headers=a["h"]).json()
    assert [m["answered"] for m in ov["members"]] == [False, True] and ov["charter"]["buffer_days"] == 3
    assert ov["ready"] is False and ov["charter"]["notes"][0]["note"] == "Partiels le 10"

    # rétroplanning bloqué tant qu'Alexis n'a pas répondu
    plan_tasks = [{"title": t["title"], "skill": t["skill"], "est_hours": t["est_hours"]} for t in p["tasks"]]
    assert client.post(f"/api/projects/{p['id']}/plan", headers=a["h"], json={"tasks": plan_tasks}).status_code == 409
    assert client.post(f"/api/groups/{g['id']}/projects/assign", headers=a["h"], json={
        "deadline": deadline, "project_id": p["id"], "tasks": [{"title": "X", "est_hours": 1}]}).status_code == 409
    client.put(f"/api/projects/{p['id']}/answer", headers=a["h"], json={"wanted_skills": ["stats"]})
    assert client.get(f"/api/projects/{p['id']}/answers", headers=a["h"]).json()["ready"] is True

    act = client.post(f"/api/projects/{p['id']}/plan", headers=a["h"], json={"tasks": plan_tasks}).json()
    assert act["status"] == "active" and all(t["assignee_id"] for t in act["tasks"])
    assert next(t for t in act["tasks"] if t["title"] == "Slides")["assignee_id"] == b["user"]["id"]  # veut faire de l'oral
    assert slides
    # Sessions de Rémi : jamais pendant son sommeil (réveil 10 h -> pas avant 11 h, coucher 22 h -> fin avant 21 h)
    remi = [e for e in client.get("/api/events", headers=b["h"]).json() if e["kind"] == "tache"]
    assert remi and all("11:00" <= e["start"][11:16] and e["end"][11:16] <= "21:00" for e in remi)


def test_slots_ideal_and_personal_schedule(client):
    a, b, g = _group(client)
    day = (datetime.now() + timedelta(days=2)).replace(hour=0, minute=0, second=0, microsecond=0)
    slots = client.post(f"/api/groups/{g['id']}/slots", headers=a["h"], json={
        "start": iso(day), "end": iso(day + timedelta(hours=23)), "duration_minutes": 60,
        "day_start_hour": 8, "day_end_hour": 22}).json()
    assert slots and slots[0]["start"][11:16] >= "11:00"  # Rémi dort jusqu'à 10 h (+1 h de marge)
    assert any(s["ideal"] for s in slots)

    t = client.post("/api/personal-tasks", headers=a["h"], json={
        "title": "TD", "subject": "Stat", "due": iso(day + timedelta(days=1)), "est_minutes": 90}).json()
    evs = client.post(f"/api/personal-tasks/{t['id']}/schedule", headers=a["h"]).json()
    assert sum(1 for _ in evs) >= 1 and all(e["slot_type"] == "perso" for e in evs)


def test_draft_without_tasks_then_plan(client):
    a, b, g = _group(client)
    deadline = iso(datetime.now() + timedelta(days=12))
    p = client.post(f"/api/groups/{g['id']}/projects", headers=a["h"], json={
        "title": "Exposé", "deadline": deadline, "type": "oral", "status": "draft"}).json()
    assert p["status"] == "draft" and p["tasks"] == []
    tasks = [{"title": "Plan", "skill": "orga", "est_hours": 2}, {"title": "Diapos", "skill": "oral", "est_hours": 3}]
    assert client.post(f"/api/projects/{p['id']}/plan", headers=a["h"], json={"tasks": tasks}).status_code == 409
    for who in (a, b):
        assert client.put(f"/api/projects/{p['id']}/answer", headers=who["h"], json={}).status_code == 200
    r = client.post(f"/api/projects/{p['id']}/plan", headers=b["h"], json={"tasks": tasks})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["status"] == "active" and len(out["tasks"]) == 2 and all(t["assignee_id"] for t in out["tasks"])
