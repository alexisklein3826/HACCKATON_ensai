from datetime import datetime, timedelta

from conftest import register

from app.services.ics import build_ics


def test_auth_flow(client):
    a = register(client, "lea")
    assert client.get("/api/auth/me", headers=a["h"]).json()["username"] == "lea"
    assert client.post("/api/auth/register", json={"username": "lea", "password": "secret12",
                                                   "display_name": "X"}).status_code == 409
    assert client.post("/api/auth/login", json={"username": "lea", "password": "bad"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "LEA", "password": "secret12"}).status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    # changement de mot de passe
    assert client.post("/api/auth/change-password", headers=a["h"],
                       json={"current_password": "bad", "new_password": "nouveau1"}).status_code == 400
    assert client.post("/api/auth/change-password", headers=a["h"],
                       json={"current_password": "secret12", "new_password": "nouveau1"}).status_code == 204
    assert client.post("/api/auth/login", json={"username": "lea", "password": "secret12"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "lea", "password": "nouveau1"}).status_code == 200


def test_profile_pseudo_and_avatar(client):
    a = register(client, "zoe")
    pic = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="
    r = client.patch("/api/auth/me", headers=a["h"], json={"display_name": "  Zozo ", "avatar": pic})
    assert r.status_code == 200 and r.json()["display_name"] == "Zozo" and r.json()["avatar"] == pic
    assert client.get("/api/auth/me", headers=a["h"]).json()["avatar"] == pic
    # l'avatar suit l'utilisateur dans les groupes
    g = client.post("/api/groups", headers=a["h"], json={"name": "G"}).json()
    assert g["members"][0]["avatar"] == pic
    # refus : pas une image / pseudo vide ; retrait de la photo
    assert client.patch("/api/auth/me", headers=a["h"], json={"avatar": "javascript:alert(1)"}).status_code == 422
    assert client.patch("/api/auth/me", headers=a["h"], json={"display_name": "   "}).status_code == 422
    assert client.patch("/api/auth/me", headers=a["h"], json={"avatar": None}).json()["avatar"] is None


def test_ics_import_dedup(client):
    a = register(client, "lea")
    s = datetime(2026, 12, 1, 8, 30)
    ics = build_ics([{"uid": "c1", "title": "Stat", "start": s, "end": s + timedelta(hours=1, minutes=30)}])
    r = client.post("/api/events/import-ics", headers=a["h"], files={"file": ("edt.ics", ics, "text/calendar")})
    assert r.json() == {"imported": 1, "skipped": 0}
    r = client.post("/api/events/import-ics", headers=a["h"], files={"file": ("edt.ics", ics, "text/calendar")})
    assert r.json() == {"imported": 0, "skipped": 1}
    evs = client.get("/api/events", headers=a["h"]).json()
    assert evs[0]["kind"] == "cours" and evs[0]["start"] == "2026-12-01T08:30:00"
    assert evs[0]["subject"] == "Stat" and evs[0]["slot_type"] == "td" and evs[0]["color"]
    bad = client.post("/api/events/import-ics", headers=a["h"], files={"file": ("x.ics", b"nope", "text/calendar")})
    assert bad.status_code == 400


def test_group_slots_meeting_project_files(client):
    a, b = register(client, "lea"), register(client, "hugo")
    g = client.post("/api/groups", headers=a["h"], json={"name": "Groupe 7"}).json()
    assert client.get(f"/api/groups/{g['id']}", headers=b["h"]).status_code == 403
    g = client.post("/api/groups/join", headers=b["h"], json={"invite_code": g["invite_code"].lower()}).json()
    assert len(g["members"]) == 2
    # codes sans caractères ambigus, et recopie approximative tolérée (I↔1, O↔0, espaces…)
    from app.routers.groups import CODE_ALPHABET, _canon
    assert all(c in CODE_ALPHABET for c in g["invite_code"])
    assert _canon("8IU8G1") == _canon("81V8 61") and _canon("7ISYBD") == _canon("7l5Y80")

    # créneaux communs : hugo occupé 10h-12h
    day = (datetime.now() + timedelta(days=3)).replace(hour=0, minute=0, second=0, microsecond=0)
    client.post("/api/events", headers=b["h"], json={"title": "Job", "start": (day + timedelta(hours=10)).isoformat(),
                                                     "end": (day + timedelta(hours=12)).isoformat()})
    slots = client.post(f"/api/groups/{g['id']}/slots", headers=a["h"], json={
        "start": (day + timedelta(hours=8)).isoformat(), "end": (day + timedelta(hours=18)).isoformat(),
        "duration_minutes": 60, "day_start_hour": 8, "day_end_hour": 18}).json()
    # 12h-12h45 : pause repas protégée
    assert [(s["start"][11:16], s["end"][11:16]) for s in slots] == [("08:00", "10:00"), ("12:45", "18:00")]

    # réunion ajoutée dans les 2 agendas
    m = client.post(f"/api/groups/{g['id']}/meetings", headers=a["h"], json={
        "title": "Point", "start": slots[0]["start"], "end": (day + timedelta(hours=9)).isoformat()})
    assert m.status_code == 201 and len(m.json()) == 2
    mine = [e for e in client.get("/api/events", headers=b["h"]).json() if e["kind"] == "reunion"]
    assert mine and mine[0]["rsvp"] == "pending"
    assert {x["rsvp"] for x in m.json()} == {"accepted", "pending"}  # l'organisateur a accepté d'office
    # hugo refuse : la réunion ne bloque plus ses créneaux
    r = client.post(f"/api/events/{mine[0]['id']}/rsvp", headers=b["h"], json={"status": "declined"})
    assert r.status_code == 200 and r.json()["rsvp"] == "declined"
    att = client.get(f"/api/events/{mine[0]['id']}/attendees", headers=b["h"]).json()
    assert sorted(x["rsvp"] for x in att) == ["accepted", "declined"]
    job = next(e for e in client.get("/api/events", headers=b["h"]).json() if e["title"] == "Job")
    assert client.post(f"/api/events/{job['id']}/rsvp", headers=b["h"], json={"status": "accepted"}).status_code == 422

    # rétroplanning : suggestions -> réassignation -> validation (après questionnaires)
    deadline = (datetime.now() + timedelta(days=10)).isoformat()
    sugg = client.get(f"/api/groups/{g['id']}/projects/suggestions?type=rapport", headers=a["h"]).json()
    en = client.get(f"/api/groups/{g['id']}/projects/suggestions?type=rapport&lang=en", headers=a["h"]).json()
    assert sugg and any(t["title"] == "Peer review" for t in en)
    tasks = [{"title": s["title"], "skill": s["skill"], "est_hours": s["est_hours"]} for s in sugg]
    tasks[0]["assignee_id"] = b["user"]["id"]
    # projet actif directement : refusé tant que le groupe n'a pas répondu aux questionnaires
    assert client.post(f"/api/groups/{g['id']}/projects", headers=a["h"], json={
        "title": "Rapport", "deadline": deadline, "type": "rapport", "tasks": tasks}).status_code == 409
    draft = client.post(f"/api/groups/{g['id']}/projects", headers=a["h"],
                        json={"title": "Rapport", "deadline": deadline, "type": "rapport", "status": "draft"}).json()
    for who in (a, b):
        client.put("/api/me/profile", headers=who["h"], json={"availability": [["matin", "aprem", "soir"]] * 7})
        client.put(f"/api/projects/{draft['id']}/answer", headers=who["h"], json={})
    p = client.post(f"/api/projects/{draft['id']}/plan", headers=a["h"], json={"tasks": tasks})
    assert p.status_code == 200, p.text
    p = p.json()
    assert p["status"] == "active"
    assert p["tasks"][0]["assignee_id"] == b["user"]["id"]
    assert any(e["kind"] == "tache" for e in client.get("/api/events", headers=b["h"]).json())

    t = p["tasks"][0]
    r = client.patch(f"/api/tasks/{t['id']}", headers=a["h"], json={"status": "done"})
    assert r.json()["status"] == "done"
    health = client.get(f"/api/projects/{p['id']}/health", headers=a["h"]).json()
    assert health["progress"] > 0 and health["weather"] in {"soleil", "nuageux", "pluie"}

    # fichiers
    up = client.post(f"/api/groups/{g['id']}/files", headers=b["h"], data={"subject": "Éco"},
                     files={"file": ("notes.txt", b"hello", "text/plain")})
    assert up.status_code == 201
    fid = up.json()["id"]
    assert client.get(f"/api/groups/{g['id']}/files?q=note", headers=a["h"]).json()[0]["id"] == fid
    assert client.get(f"/api/files/{fid}/download", headers=a["h"]).content == b"hello"
    assert client.delete(f"/api/files/{fid}", headers=a["h"]).status_code == 204

def test_invite_link_preview(client):
    """Lien / QR code d'invitation : aperçu public du groupe, tolérant comme la jonction."""
    a, b = register(client, "nora"), register(client, "theo")
    g = client.post("/api/groups", headers=a["h"], json={"name": "Projet Stat"}).json()
    r = client.get(f"/api/groups/invite/{g['invite_code']}")  # sans être connecté
    assert r.status_code == 200 and r.json()["id"] == g["id"] and r.json()["name"] == "Projet Stat"
    assert [m["username"] for m in r.json()["members"]] == ["nora"] and "invite_code" not in r.json()
    spaced = " ".join(g["invite_code"].lower())
    assert client.get(f"/api/groups/invite/{spaced}").json()["id"] == g["id"]
    assert client.get("/api/groups/invite/ZZZZZZ").status_code == 404
    joined = client.post("/api/groups/join", headers=b["h"], json={"invite_code": g["invite_code"]}).json()
    assert len(joined["members"]) == 2
    assert len(client.get(f"/api/groups/invite/{g['invite_code']}").json()["members"]) == 2


def test_owner_removes_member(client):
    """L'admin (créateur) peut retirer un membre ; un simple membre ne peut pas."""
    a, b, c = register(client, "adm"), register(client, "bea"), register(client, "cyr")
    g = client.post("/api/groups", headers=a["h"], json={"name": "G"}).json()
    for u in (b, c):
        client.post("/api/groups/join", headers=u["h"], json={"invite_code": g["invite_code"]})
    bid, cid = b["user"]["id"], c["user"]["id"]
    assert client.delete(f"/api/groups/{g['id']}/members/{cid}", headers=b["h"]).status_code == 403
    assert client.delete(f"/api/groups/{g['id']}/members/{a['user']['id']}", headers=a["h"]).status_code == 400
    assert client.delete(f"/api/groups/{g['id']}/members/{cid}", headers=a["h"]).status_code == 204
    assert client.get(f"/api/groups/{g['id']}", headers=c["h"]).status_code == 403
    assert [m["id"] for m in client.get(f"/api/groups/{g['id']}", headers=a["h"]).json()["members"]] == [a["user"]["id"], bid]
    assert client.delete(f"/api/groups/{g['id']}/members/{cid}", headers=a["h"]).status_code == 404
