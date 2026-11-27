from datetime import datetime, timedelta

from conftest import register


def _setup(client):
    a, b, c = register(client, "lea", "Léa Martin"), register(client, "hugo"), register(client, "ines")
    g = client.post("/api/groups", headers=a["h"], json={"name": "G"}).json()
    for x in (b, c):
        client.post("/api/groups/join", headers=x["h"], json={"invite_code": g["invite_code"]})
    p = client.post(f"/api/groups/{g['id']}/projects", headers=a["h"], json={
        "title": "Rapport", "deadline": (datetime.now() + timedelta(days=10)).isoformat(timespec="minutes"),
        "type": "rapport", "status": "draft", "tasks": [{"title": "Intro", "est_hours": 2}]}).json()
    return a, b, c, p


def test_channels_messages_pins_and_notifications(client):
    a, b, c, p = _setup(client)
    chans = client.get(f"/api/projects/{p['id']}/channels", headers=b["h"]).json()
    assert [x["name"] for x in chans] == ["Général"] and chans[0]["is_default"]
    gen = chans[0]["id"]

    # sous-salon : notification « channel » aux autres membres, doublon refusé
    r = client.post(f"/api/projects/{p['id']}/channels", headers=a["h"], json={"name": "#Biblio"})
    assert r.status_code == 201 and r.json()["name"] == "Biblio"
    assert client.post(f"/api/projects/{p['id']}/channels", headers=b["h"], json={"name": "biblio"}).status_code == 409
    assert client.get("/api/notifications", headers=b["h"]).json()["items"][0]["kind"] == "channel"

    # message avec mention (@hugo) → notification mention + non-lu pour hugo et ines
    m1 = client.post(f"/api/channels/{gen}/messages", headers=a["h"], json={"body": "Salut @hugo, tu relis ?"}).json()
    n = client.get("/api/notifications", headers=b["h"]).json()
    assert n["items"][0]["kind"] == "mention" and n["unread_messages"] == 1 and n["projects"][0]["mentions"] == 1
    assert client.get("/api/notifications", headers=c["h"]).json()["unread_messages"] == 1
    msgs = client.get(f"/api/channels/{gen}/messages", headers=b["h"]).json()
    assert msgs[0]["mentions_me"] and msgs[0]["author"]["display_name"] == "Léa Martin"

    # réponse de hugo → notification « reply » pour léa ; @léa par le prénom fonctionne aussi
    m2 = client.post(f"/api/channels/{gen}/messages", headers=b["h"],
                     json={"body": "Oui !", "reply_to_id": m1["id"]}).json()
    assert m2["reply_to"]["author"] == "Léa Martin"
    assert client.get("/api/notifications", headers=a["h"]).json()["items"][0]["kind"] == "reply"
    client.post(f"/api/channels/{gen}/messages", headers=c["h"], json={"body": "@léa ok pour moi"})
    assert client.get("/api/notifications", headers=a["h"]).json()["items"][0]["kind"] == "mention"

    # lecture : remet les non-lus à zéro et marque les notifications du salon comme lues
    last = client.get(f"/api/channels/{gen}/messages", headers=b["h"]).json()[-1]["id"]
    assert client.post(f"/api/channels/{gen}/read", headers=b["h"], json={"message_id": last}).status_code == 204
    nb = client.get("/api/notifications", headers=b["h"]).json()
    assert nb["unread_messages"] == 0 and all(x["read"] for x in nb["items"] if x["channel_id"] == gen)

    # épingle (notifie l'auteur), liste des épingles, désépingle
    assert client.post(f"/api/messages/{m1['id']}/pin", headers=b["h"]).json()["pinned_by"] == "Hugo"
    assert [x["id"] for x in client.get(f"/api/channels/{gen}/pins", headers=c["h"]).json()] == [m1["id"]]
    assert client.get("/api/notifications", headers=a["h"]).json()["items"][0]["kind"] == "pin"
    assert not client.delete(f"/api/messages/{m1['id']}/pin", headers=a["h"]).json()["pinned"]

    # édition / suppression : seulement l'auteur
    assert client.patch(f"/api/messages/{m1['id']}", headers=b["h"], json={"body": "x"}).status_code == 403
    assert client.patch(f"/api/messages/{m1['id']}", headers=a["h"], json={"body": "Salut !"}).json()["edited_at"]
    assert client.delete(f"/api/messages/{m1['id']}", headers=b["h"]).status_code == 403
    assert client.delete(f"/api/messages/{m1['id']}", headers=a["h"]).status_code == 204
    first = client.get(f"/api/channels/{gen}/messages", headers=c["h"]).json()[0]
    assert first["deleted"] and first["body"] == ""

    # sourdine : les non-lus du salon ne comptent plus
    client.post(f"/api/channels/{gen}/mute", headers=c["h"], json={"muted": True})
    client.post(f"/api/channels/{gen}/messages", headers=a["h"], json={"body": "encore un"})
    assert client.get("/api/notifications", headers=c["h"]).json()["unread_messages"] == 0

    # tout marquer comme lu
    client.post("/api/notifications/read", headers=a["h"], json={})
    assert client.get("/api/notifications", headers=a["h"]).json()["unread_notifications"] == 0

    # accès : non-membre refusé ; suppression du projet = discussion supprimée
    x = register(client, "intrus")
    assert client.get(f"/api/channels/{gen}/messages", headers=x["h"]).status_code == 403
    assert client.delete(f"/api/projects/{p['id']}", headers=a["h"]).status_code == 204
    assert client.get(f"/api/channels/{gen}/messages", headers=a["h"]).status_code == 404


def test_everyone_mention(client):
    a, b, c, p = _setup(client)
    gen = client.get(f"/api/projects/{p['id']}/channels", headers=a["h"]).json()[0]["id"]
    client.post(f"/api/channels/{gen}/messages", headers=a["h"], json={"body": "@tous réunion demain"})
    for x in (b, c):
        assert client.get("/api/notifications", headers=x["h"]).json()["items"][0]["kind"] == "mention"
    assert client.get("/api/notifications", headers=a["h"]).json()["unread_notifications"] == 0
