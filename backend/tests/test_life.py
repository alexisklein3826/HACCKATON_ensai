from datetime import date, datetime, time, timedelta

from conftest import register

from app.services.life import recovery_blocks
from app.services.slots import free_in_windows


def test_recovery_blocks_pure():
    d = date(2026, 12, 1)
    at = lambda h, m=0: datetime.combine(d, time(h, m))  # noqa: E731
    courses = [(at(8), at(12)), (at(13), at(17))]  # 8 h de cours
    blocks = recovery_blocks(courses, class_break_min=15, heavy_day_h=6)
    assert (at(12), at(12, 15)) in blocks and (at(17), at(17, 15)) in blocks
    assert (at(17), datetime.combine(d + timedelta(days=1), time(4))) in blocks  # soirée libre
    assert recovery_blocks(courses, 0, 9) == []  # rien d'activé (journée < 9 h)


def test_custom_meals_are_kept_free():
    d = date(2026, 12, 2)
    free = free_in_windows([], [(datetime.combine(d, time(8)), datetime.combine(d, time(21)))], timedelta(minutes=30),
                           meals=(time(13, 30), time(20, 0)))
    lunch = (datetime.combine(d, time(13, 30)), datetime.combine(d, time(14, 15)))
    assert all(not (s < lunch[1] and lunch[0] < e) for s, e in free)


def test_routines_put_in_agenda_and_removed(client):
    a = register(client, "alexis")
    r = client.post("/api/routines", headers=a["h"], json={"title": "Foot", "kind": "sport", "days": [2], "start": "18:00", "end": "20:00"})
    assert r.status_code == 201, r.text
    evs = [e for e in client.get("/api/events", headers=a["h"]).json() if e["title"] == "Foot"]
    assert len(evs) >= 15 and all(e["slot_type"] == "sport" and datetime.fromisoformat(e["start"]).weekday() == 2 for e in evs)
    up = client.patch(f"/api/routines/{r.json()['id']}", headers=a["h"],
                      json={"title": "Foot", "kind": "sport", "days": [1, 3], "start": "19:00", "end": "20:30"})
    assert up.status_code == 200
    evs = [e for e in client.get("/api/events", headers=a["h"]).json() if e["title"] == "Foot"]
    assert {datetime.fromisoformat(e["start"]).weekday() for e in evs} == {1, 3}
    assert client.get("/api/routines", headers=a["h"]).json()[0]["days"] == [1, 3]
    assert client.delete(f"/api/routines/{r.json()['id']}", headers=a["h"]).status_code == 204
    assert not [e for e in client.get("/api/events", headers=a["h"]).json() if e["title"] == "Foot"]


def test_recovery_respected_by_suggestions(client):
    a = register(client, "alexis")
    assert client.patch("/api/me/life", headers=a["h"], json={"lunch_time": "12:15", "dinner_time": "19:30",
                                                              "class_break": 30, "heavy_day": 6}).status_code == 200
    assert client.get("/api/me/life", headers=a["h"]).json()["class_break"] == 30
    d = (datetime.now() + timedelta(days=1)).date()
    client.post("/api/events", headers=a["h"], json={"title": "CM", "slot_type": "cm", "start": f"{d}T09:00:00", "end": f"{d}T16:00:00"})
    t = client.post("/api/personal-tasks", headers=a["h"], json={
        "title": "DM", "subject": "Maths", "due": f"{d + timedelta(days=1)}T23:59:00", "est_minutes": 60}).json()
    slots = client.get(f"/api/personal-tasks/{t['id']}/slots?minutes=30", headers=a["h"]).json()
    for s in slots:
        st = datetime.fromisoformat(s["start"])
        assert not (st.date() == d and st.time() >= time(16)), s  # soirée libre après 7 h de cours


def test_week_summary(client):
    a = register(client, "alexis")
    today = date.today()
    client.post("/api/events", headers=a["h"], json={"title": "TD", "slot_type": "td", "start": f"{today}T08:00:00", "end": f"{today}T12:00:00"})
    client.post("/api/events", headers=a["h"], json={"title": "Projet", "slot_type": "groupe", "start": f"{today}T22:00:00", "end": f"{today}T23:00:00"})
    w = client.get("/api/me/week", headers=a["h"]).json()
    assert len(w["days"]) == 7 and w["classes"] == 4 and w["work"] == 1
    day = next(x for x in w["days"] if x["date"] == today.isoformat())
    assert day["late"] == 1 and day["free"] > 0
    assert any(x["code"] == "late" for x in w["alerts"])


def test_demo_clock_offset():
    from app.clock import compute_offset

    sat = date(2026, 11, 28)
    assert compute_offset("lundi", sat) == timedelta(days=2)
    assert compute_offset("lundi", date(2026, 11, 30)) == timedelta(0)  # déjà lundi
    assert compute_offset("2026-12-07", sat) == timedelta(days=9)
    assert compute_offset("", sat) == timedelta(0)
