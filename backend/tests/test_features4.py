from datetime import date, datetime, timedelta

from conftest import register
from test_collab import _project


def _task_events(client, who, tid):
    return [e for e in client.get("/api/events", headers=who["h"]).json() if e["task_id"] == tid]


def test_setback_transfers_and_replans(client):
    a, b, c, g, p = _project(client)
    t = p["tasks"][0]  # « Rapport », 4 h, Alexis
    due = datetime.fromisoformat(t["due"]).date()
    body = {"start": date.today().isoformat(), "end": due.isoformat()}  # absent jusqu'à l'échéance
    pre = client.post(f"/api/projects/{p['id']}/setback/preview", headers=a["h"], json=body)
    assert pre.status_code == 200, pre.text
    pre = pre.json()
    assert pre["lost_hours"] > 3.5 and len(pre["actions"]) == 1 and pre["actions"][0]["kind"] == "transfer"
    to = pre["actions"][0]["to"]["id"]
    assert to in (b["user"]["id"], c["user"]["id"]) and pre["feasible"]
    after = {m["user"]["id"]: m for m in pre["members"]}
    assert after[a["user"]["id"]]["after"] == 0 and after[to]["after"] > 3.5

    res = client.post(f"/api/projects/{p['id']}/setback/apply", headers=a["h"], json=body).json()
    assert res["actions"] == pre["actions"]  # aperçu = application
    task = client.get(f"/api/projects/{p['id']}", headers=a["h"]).json()["tasks"][0]
    assert task["assignee_id"] == to
    assert not _task_events(client, a, t["id"])
    receiver = b if to == b["user"]["id"] else c
    assert abs(sum((datetime.fromisoformat(e["end"]) - datetime.fromisoformat(e["start"])).total_seconds() / 3600
                   for e in _task_events(client, receiver, t["id"])) - 4) < 0.01
    kinds = {n["kind"] for n in client.get("/api/notifications", headers=receiver["h"]).json()["items"]}
    assert "setback" in kinds
    assert client.get(f"/api/projects/{p['id']}/activity", headers=a["h"]).json()[0]["kind"] == "setback"


def test_setback_nothing_to_move_and_validation(client):
    a, b, c, g, p = _project(client)
    far = (date.today() - timedelta(days=30)).isoformat()  # absence passée : rien ne change
    pre = client.post(f"/api/projects/{p['id']}/setback/preview", headers=a["h"], json={"start": far, "end": far}).json()
    assert pre["actions"] == [] and pre["lost_hours"] == 0 and pre["feasible"]
    bad = {"start": date.today().isoformat(), "end": (date.today() - timedelta(days=1)).isoformat()}
    assert client.post(f"/api/projects/{p['id']}/setback/preview", headers=a["h"], json=bad).status_code == 422


def test_calendar_feed(client):
    a, b, c, g, p = _project(client)
    st = (datetime.now() + timedelta(days=1)).replace(hour=9, minute=0, second=0, microsecond=0)
    client.post("/api/events", headers=a["h"], json={"title": "Cours de probas", "slot_type": "cm",
                                                     "start": st.isoformat(), "end": (st + timedelta(hours=2)).isoformat()})
    tok = client.get("/api/me/calendar-link", headers=a["h"]).json()["token"]
    assert client.get("/api/me/calendar-link", headers=a["h"]).json()["token"] == tok  # stable
    r = client.get(f"/api/calendar/{tok}.ics")  # sans connexion
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/calendar")
    assert "BEGIN:VEVENT" in r.text and "Rapport" in r.text and "Cours de probas" not in r.text
    assert client.get("/api/calendar/nimportequoi-nimportequoi.ics").status_code == 404
    new = client.post("/api/me/calendar-link/reset", headers=a["h"]).json()["token"]
    assert new != tok and client.get(f"/api/calendar/{tok}.ics").status_code == 404


def test_challenges(client):
    a, b, c, g, p = _project(client)
    tid = p["tasks"][0]["id"]
    client.post(f"/api/tasks/{tid}/join", headers=b["h"])
    client.patch(f"/api/tasks/{tid}", headers=a["h"], json={"status": "done"})
    ch = client.get(f"/api/projects/{p['id']}/challenges", headers=c["h"]).json()
    assert ch["streak"] >= 1 and ch["best_streak"] >= ch["streak"]
    got = {(x["code"], x["user"]["id"]) for x in ch["badges"]}
    assert ("reliable", a["user"]["id"]) in got and ("backup", b["user"]["id"]) in got
    assert any(code == "engine" for code, _ in got)
    outsider = register(client, "zoe")
    assert client.get(f"/api/projects/{p['id']}/challenges", headers=outsider["h"]).status_code in (403, 404)
