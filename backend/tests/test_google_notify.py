from datetime import datetime, timedelta

import pytest
from conftest import register

import app.services.notify as notify


@pytest.fixture()
def outbox(monkeypatch):
    """Envoi synchrone + mails et push capturés (aucun envoi réel)."""
    sent = {"mail": [], "push": []}
    monkeypatch.setattr(notify, "SYNC", True)
    monkeypatch.setattr(notify, "send_mail", lambda to, title, body, url: sent["mail"].append((to, title, url)) or True)
    import pywebpush
    monkeypatch.setattr(pywebpush, "webpush", lambda **kw: sent["push"].append(kw["subscription_info"]["endpoint"]))
    return sent


def test_email_profile_and_privacy(client):
    r = client.post("/api/auth/register", json={"username": "zoe", "password": "secret12", "display_name": "Zoé",
                                                "email": "Zoe@Example.com"})
    assert r.status_code == 201 and r.json()["user"]["email"] == "zoe@example.com"
    a = {"Authorization": f"Bearer {r.json()['access_token']}"}
    b = register(client, "max")
    assert client.patch("/api/auth/me", headers=b["h"], json={"email": "zoe@example.com"}).status_code == 409
    assert client.patch("/api/auth/me", headers=b["h"], json={"email": "pas-un-mail"}).status_code == 422
    me = client.patch("/api/auth/me", headers=a, json={"email_notifs": False}).json()
    assert me["email_notifs"] is False and me["email"] == "zoe@example.com"
    # l'adresse n'est jamais visible des autres membres
    g = client.post("/api/groups", headers=a, json={"name": "G"}).json()
    g = client.post("/api/groups/join", headers=b["h"], json={"invite_code": g["invite_code"]}).json()
    assert all("email" not in m for m in g["members"])
    assert client.patch("/api/auth/me", headers=a, json={"email": None}).json()["email"] is None


def test_mail_and_push_on_mention_and_meeting(client, outbox, monkeypatch):
    monkeypatch.setenv("GP_VAPID_PUBLIC", "pub")
    monkeypatch.setenv("GP_VAPID_PRIVATE", "priv")
    a, b = register(client, "lea"), register(client, "hugo")
    client.patch("/api/auth/me", headers=b["h"], json={"email": "hugo@ex.com"})
    assert client.post("/api/push/subscribe", headers=b["h"], json={
        "endpoint": "https://push.example/abc", "keys": {"p256dh": "k", "auth": "a"}}).status_code == 204
    g = client.post("/api/groups", headers=a["h"], json={"name": "G"}).json()
    client.post("/api/groups/join", headers=b["h"], json={"invite_code": g["invite_code"]})
    p = client.post(f"/api/groups/{g['id']}/projects", headers=a["h"], json={
        "title": "Rapport", "deadline": (datetime.now() + timedelta(days=9)).isoformat(timespec="minutes"),
        "type": "rapport", "status": "draft", "tasks": [{"title": "Intro", "est_hours": 2}]}).json()
    gen = client.get(f"/api/projects/{p['id']}/channels", headers=a["h"]).json()[0]["id"]

    client.post(f"/api/channels/{gen}/messages", headers=a["h"], json={"body": "@hugo tu relis ?"})
    assert outbox["mail"][-1][0] == "hugo@ex.com" and "mentionné" in outbox["mail"][-1][1]
    assert "tab=discussion" in outbox["mail"][-1][2] and outbox["push"] == ["https://push.example/abc"]

    # message sans mention : ni mail ni push
    n_mail, n_push = len(outbox["mail"]), len(outbox["push"])
    client.post(f"/api/channels/{gen}/messages", headers=a["h"], json={"body": "simple message"})
    assert (len(outbox["mail"]), len(outbox["push"])) == (n_mail, n_push)

    # réunion : notification « meeting » dans la cloche + mail + push à l'invité, rien pour l'organisateur
    start = (datetime.now() + timedelta(days=2)).replace(hour=14, minute=0, second=0, microsecond=0)
    client.post(f"/api/groups/{g['id']}/meetings", headers=a["h"], json={
        "title": "Point", "start": start.isoformat(), "end": (start + timedelta(hours=1)).isoformat()})
    assert "réunion" in outbox["mail"][-1][1] and len(outbox["push"]) == n_push + 1
    assert client.get("/api/notifications", headers=b["h"]).json()["items"][0]["kind"] == "meeting"
    assert not any(x[0] != "hugo@ex.com" for x in outbox["mail"])

    # préférences : mails coupés -> plus de mail, le push continue
    client.patch("/api/auth/me", headers=b["h"], json={"email_notifs": False})
    n_mail = len(outbox["mail"])
    client.post(f"/api/channels/{gen}/messages", headers=a["h"], json={"body": "@hugo encore"})
    assert len(outbox["mail"]) == n_mail and len(outbox["push"]) == n_push + 2


def test_push_requires_config_and_unsubscribe(client, monkeypatch):
    a = register(client, "ines")
    body = {"endpoint": "https://push.example/xyz", "keys": {"p256dh": "k", "auth": "a"}}
    assert client.post("/api/push/subscribe", headers=a["h"], json=body).status_code == 503
    assert client.get("/api/auth/config").json() == {"google_client_id": None, "push_key": None, "email": False, "demo": True, "app_url": None, "clock_offset_ms": 0}
    monkeypatch.setenv("GP_VAPID_PUBLIC", "pub")
    monkeypatch.setenv("GP_VAPID_PRIVATE", "priv")
    assert client.get("/api/auth/config").json()["push_key"] == "pub"
    assert client.post("/api/push/subscribe", headers=a["h"], json=body).status_code == 204
    assert client.post("/api/push/unsubscribe", headers=a["h"], json={"endpoint": body["endpoint"]}).status_code == 204


def test_google_login_creates_then_reuses_and_links(client, monkeypatch):
    import app.routers.auth as auth_router
    assert client.post("/api/auth/google", json={"credential": "x" * 20}).status_code == 503  # pas configuré
    monkeypatch.setenv("GP_GOOGLE_CLIENT_ID", "test.apps.googleusercontent.com")
    info = {"sub": "g-123", "email": "Lucie.Dupont@gmail.com", "email_verified": True, "given_name": "Lucie"}
    monkeypatch.setattr(auth_router, "verify_google", lambda cred: info)
    r1 = client.post("/api/auth/google", json={"credential": "x" * 20}).json()
    assert r1["user"]["username"] == "lucie.dupont" and r1["user"]["display_name"] == "Lucie" and r1["user"]["google"]
    r2 = client.post("/api/auth/google", json={"credential": "x" * 20}).json()
    assert r2["user"]["id"] == r1["user"]["id"]
    # compte existant avec la même adresse : relié, pas de doublon
    r = client.post("/api/auth/register", json={"username": "tom", "password": "secret12", "display_name": "Tom",
                                                "email": "tom@gmail.com"}).json()
    monkeypatch.setattr(auth_router, "verify_google",
                        lambda cred: {"sub": "g-9", "email": "tom@gmail.com", "email_verified": True, "name": "T"})
    assert client.post("/api/auth/google", json={"credential": "x" * 20}).json()["user"]["id"] == r["user"]["id"]
    # adresse non vérifiée refusée
    monkeypatch.setattr(auth_router, "verify_google", lambda cred: {"sub": "g-0", "email": "a@b.c", "email_verified": False})
    assert client.post("/api/auth/google", json={"credential": "x" * 20}).status_code == 401
