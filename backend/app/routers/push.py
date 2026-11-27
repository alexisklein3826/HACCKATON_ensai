"""Abonnements Web Push (notifications sur l'appareil, même appli fermée)."""
from fastapi import APIRouter, HTTPException
from sqlmodel import select

from app.deps import CurrentUser, SessionDep
from app.models import PushSubscription
from app.schemas import PushSubIn, PushUnsubIn
from app.services.notify import push_key, send_push

router = APIRouter(prefix="/push", tags=["notifications"])


@router.post("/subscribe", status_code=204)
def subscribe(data: PushSubIn, session: SessionDep, user: CurrentUser):
    if not push_key():
        raise HTTPException(503, "Notifications push non configurées sur le serveur")
    if not data.keys.get("p256dh") or not data.keys.get("auth"):
        raise HTTPException(422, "Abonnement push incomplet")
    sub = session.exec(select(PushSubscription).where(PushSubscription.endpoint == data.endpoint)).first()
    if sub is None:
        sub = PushSubscription(user_id=user.id, endpoint=data.endpoint, p256dh=data.keys["p256dh"], auth=data.keys["auth"])
    else:  # appareil déjà connu (éventuellement d'un autre compte) : il appartient désormais à ce compte
        sub.user_id, sub.p256dh, sub.auth = user.id, data.keys["p256dh"], data.keys["auth"]
    session.add(sub)
    session.commit()


@router.post("/unsubscribe", status_code=204)
def unsubscribe(data: PushUnsubIn, session: SessionDep, user: CurrentUser):
    sub = session.exec(select(PushSubscription).where(PushSubscription.endpoint == data.endpoint,
                                                      PushSubscription.user_id == user.id)).first()
    if sub:
        session.delete(sub)
        session.commit()


@router.post("/test")
def test(session: SessionDep, user: CurrentUser):
    """Envoie une notification de test sur tous les appareils de l'utilisateur."""
    sent = send_push(session, user.id, "Confluence", "Les notifications fonctionnent sur cet appareil ✅", "/parametres")
    return {"sent": sent}
