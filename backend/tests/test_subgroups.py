from datetime import datetime, timedelta

from conftest import register
from test_collab import _project


def test_private_channel_only_for_its_members(client):
    a, b, c, g, p = _project(client)
    r = client.post(f"/api/projects/{p['id']}/channels", headers=a["h"], json={"name": "slides", "member_ids": [b["user"]["id"]]})
    assert r.status_code == 201, r.text
    ch = r.json()
    assert sorted(ch["member_ids"]) == sorted([a["user"]["id"], b["user"]["id"]])
    names = lambda who: [x["name"] for x in client.get(f"/api/projects/{p['id']}/channels", headers=who["h"]).json()]  # noqa: E731
    assert "slides" in names(b) and "slides" not in names(c)
    assert client.get(f"/api/channels/{ch['id']}/messages", headers=c["h"]).status_code == 404
    assert client.post(f"/api/channels/{ch['id']}/messages", headers=c["h"], json={"body": "coucou"}).status_code == 404
    # @tous / @marius dans le sous-groupe : Marius (hors du salon) n'est pas notifié
    assert client.post(f"/api/channels/{ch['id']}/messages", headers=a["h"], json={"body": "@tous @marius on avance ?"}).status_code == 201
    kinds_c = [n["kind"] for n in client.get("/api/notifications", headers=c["h"]).json()["items"]]
    kinds_b = [n["kind"] for n in client.get("/api/notifications", headers=b["h"]).json()["items"]]
    assert "mention" in kinds_b and "mention" not in kinds_c and "channel" not in kinds_c
    # tout le groupe sélectionné = salon ouvert
    open_ch = client.post(f"/api/projects/{p['id']}/channels", headers=a["h"],
                          json={"name": "tous", "member_ids": [b["user"]["id"], c["user"]["id"]]}).json()
    assert open_ch["member_ids"] is None and "tous" in names(c)
    outsider = register(client, "zoe")
    assert client.post(f"/api/projects/{p['id']}/channels", headers=a["h"],
                       json={"name": "x", "member_ids": [outsider["user"]["id"]]}).status_code == 422


def test_meeting_and_slots_for_part_of_the_group(client):
    a, b, c, g, p = _project(client)
    d = (datetime.now() + timedelta(days=2)).replace(hour=0, minute=0, second=0, microsecond=0)
    # Marius est pris toute l'après-midi
    client.post("/api/events", headers=c["h"], json={"title": "Job", "slot_type": "perso",
                                                     "start": (d + timedelta(hours=13)).isoformat(), "end": (d + timedelta(hours=19)).isoformat()})
    q = {"start": (d + timedelta(hours=13)).isoformat(), "end": (d + timedelta(hours=19)).isoformat(), "duration_minutes": 60,
         "day_start_hour": 8, "day_end_hour": 22}
    assert client.post(f"/api/groups/{g['id']}/slots", headers=a["h"], json=q).json() == []  # tout le groupe : rien
    duo = client.post(f"/api/groups/{g['id']}/slots", headers=a["h"], json={**q, "member_ids": [b["user"]["id"]]}).json()
    assert duo  # Alexis + Rémi : libres
    r = client.post(f"/api/groups/{g['id']}/meetings", headers=a["h"], json={
        "title": "Point slides", "start": duo[0]["start"], "end": (datetime.fromisoformat(duo[0]["start"]) + timedelta(hours=1)).isoformat(),
        "member_ids": [b["user"]["id"]]})
    assert r.status_code == 201 and len(r.json()) == 2
    assert [e for e in client.get("/api/events", headers=b["h"]).json() if e["title"] == "Point slides"]
    assert not [e for e in client.get("/api/events", headers=c["h"]).json() if e["title"] == "Point slides"]
    assert "meeting" not in [n["kind"] for n in client.get("/api/notifications", headers=c["h"]).json()["items"]]
    assert "meeting" in [n["kind"] for n in client.get("/api/notifications", headers=b["h"]).json()["items"]]
