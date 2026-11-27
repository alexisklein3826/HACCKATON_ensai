"""Envoi des notifications hors de l'appli : mails (Gmail SMTP) et push (Web Push / VAPID).

Configuration par variables d'environnement (backend/.env) ; sans configuration, rien ne casse :
les mails sont écrits dans la console et le push est simplement désactivé.
"""
import json
import logging
import os
import smtplib
import threading
from email.message import EmailMessage
from html import escape

from sqlmodel import Session, select

log = logging.getLogger("confluence.notify")


def cfg(name: str) -> str:
    return os.getenv(name, "").strip()


def smtp_ready() -> bool:
    return bool(cfg("GP_SMTP_USER") and cfg("GP_SMTP_PASSWORD"))


def push_key() -> str | None:
    return cfg("GP_VAPID_PUBLIC") or None if cfg("GP_VAPID_PRIVATE") else None


def app_url(path: str = "/") -> str:
    return (cfg("GP_APP_URL") or "http://localhost:5173").rstrip("/") + path


# ---------- mails ----------
def _html(title: str, body: str, url: str) -> str:
    return f"""<!doctype html><html><body style="margin:0;background:#0b1220;font-family:Inter,Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table width="100%" style="max-width:520px;background:#0f1a2c;border:1px solid #1e293b;border-radius:16px;padding:28px">
<tr><td style="color:#22d3ee;font-weight:800;font-size:18px;padding-bottom:16px">Confluence</td></tr>
<tr><td style="color:#f1f5f9;font-size:17px;font-weight:700;padding-bottom:8px">{escape(title)}</td></tr>
<tr><td style="color:#cbd5e1;font-size:14px;line-height:1.55;padding-bottom:22px;white-space:pre-wrap">{escape(body)}</td></tr>
<tr><td><a href="{escape(url)}" style="display:inline-block;background:#22d3ee;color:#082f49;text-decoration:none;
font-weight:700;padding:10px 18px;border-radius:10px">Ouvrir dans Confluence</a></td></tr>
<tr><td style="color:#64748b;font-size:11px;padding-top:22px">Vous recevez ce mail car les notifications par e-mail sont
activées dans vos Paramètres Confluence.</td></tr>
</table></td></tr></table></body></html>"""


def send_mail(to: str, title: str, body: str, url: str) -> bool:
    msg = EmailMessage()
    sender = cfg("GP_SMTP_USER")
    msg["Subject"] = f"Confluence · {title}"
    msg["From"] = f"Confluence <{sender or 'no-reply@confluence.local'}>"
    msg["To"] = to
    msg.set_content(f"{title}\n\n{body}\n\n{url}")
    msg.add_alternative(_html(title, body, url), subtype="html")
    if not smtp_ready():
        log.warning("[mail non envoyé — SMTP non configuré] à %s : %s — %s (%s)", to, title, body, url)
        print(f"[MAIL simulé] à {to} : {title} — {body} ({url})", flush=True)
        return False
    try:
        with smtplib.SMTP(cfg("GP_SMTP_HOST") or "smtp.gmail.com", int(cfg("GP_SMTP_PORT") or 587), timeout=15) as s:
            s.starttls()
            s.login(sender, cfg("GP_SMTP_PASSWORD").replace(" ", ""))
            s.send_message(msg)
        return True
    except Exception as e:  # noqa: BLE001 — un mail raté ne doit jamais casser l'appli
        log.error("échec d'envoi du mail à %s : %s", to, e)
        return False


# ---------- push ----------
def send_push(session: Session, user_id: int, title: str, body: str, url: str) -> int:
    """Envoie à tous les appareils de l'utilisateur ; supprime les abonnements expirés. Renvoie le nb d'envois réussis."""
    if not push_key():
        return 0
    from pywebpush import WebPushException, webpush

    from app.models import PushSubscription

    ok = 0
    payload = json.dumps({"title": title, "body": body, "url": url})
    for sub in session.exec(select(PushSubscription).where(PushSubscription.user_id == user_id)).all():
        try:
            webpush(subscription_info={"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}},
                    data=payload, vapid_private_key=cfg("GP_VAPID_PRIVATE"),
                    vapid_claims={"sub": f"mailto:{cfg('GP_SMTP_USER') or 'contact@confluence.local'}"}, ttl=3600)
            ok += 1
        except WebPushException as e:
            if e.response is not None and e.response.status_code in (404, 410):
                session.delete(sub)  # appareil désabonné / expiré
            else:
                log.error("échec push (%s) : %s", sub.endpoint[:40], e)
        except Exception as e:  # noqa: BLE001
            log.error("échec push : %s", e)
    session.commit()
    return ok


# ---------- point d'entrée ----------
def _deliver(user_ids: list[int], title: str, body: str, path: str, mail: bool) -> None:
    from app.db import engine
    from app.models import User

    url = app_url(path)
    with Session(engine) as session:
        for uid in user_ids:
            u = session.get(User, uid)
            if u is None:
                continue
            send_push(session, uid, title, body, path)
            if mail and u.email and u.email_notifs:
                send_mail(u.email, title, body, url)


# Les tests passent SYNC=True pour exécuter l'envoi immédiatement.
SYNC = False


def dispatch(user_ids, title: str, body: str, path: str, mail: bool = True) -> None:
    """Prévient des utilisateurs hors de l'appli (push + mail) sans bloquer la requête en cours."""
    ids = sorted(set(user_ids))
    if not ids:
        return
    if SYNC:
        _deliver(ids, title, body, path, mail)
    else:
        threading.Thread(target=_deliver, args=(ids, title, body, path, mail), daemon=True).start()
