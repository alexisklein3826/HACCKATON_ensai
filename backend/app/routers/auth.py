import os
import random
import re
import secrets

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, func, select

from app.auth import create_token, hash_password, verify_password
from app.deps import CurrentUser, SessionDep
from app import clock as _clock
from app.models import User
from app.schemas import AuthConfig, DeleteAccountIn, GoogleIn, LoginIn, MeRead, MeUpdate, PasswordChange, RegisterIn, TokenOut
from app.services.notify import cfg, push_key, smtp_ready

router = APIRouter(prefix="/auth", tags=["auth"])

PALETTE = ["#6366f1", "#ec4899", "#f59e0b", "#10b981", "#06b6d4", "#8b5cf6", "#ef4444", "#84cc16"]


def me_read(u: User) -> MeRead:
    return MeRead(id=u.id, username=u.username, display_name=u.display_name, color=u.color, avatar=u.avatar,
                  email=u.email, email_notifs=u.email_notifs, google=bool(u.google_sub))


def _token(u: User) -> TokenOut:
    return TokenOut(access_token=create_token(u.id), user=me_read(u))


def _email_free(session: Session, email: str, me_id: int | None = None) -> str:
    email = email.strip().lower()
    other = session.exec(select(User).where(func.lower(User.email) == email)).first()
    if other and other.id != me_id:
        raise HTTPException(409, "Cette adresse e-mail est déjà utilisée par un autre compte")
    return email


@router.get("/config", response_model=AuthConfig)
def auth_config():
    """Ce qui est configuré côté serveur (le front n'affiche que ces options)."""
    return AuthConfig(google_client_id=cfg("GP_GOOGLE_CLIENT_ID") or None, push_key=push_key(), email=smtp_ready(),
                      demo=os.getenv("GP_DEMO", "1") != "0", app_url=cfg("GP_APP_URL").rstrip("/") or None,
                      clock_offset_ms=_clock.offset_ms())


@router.post("/register", response_model=TokenOut, status_code=201)
def register(data: RegisterIn, session: SessionDep):
    username = data.username.lower()
    if session.exec(select(User).where(User.username == username)).first():
        raise HTTPException(409, "Ce nom d'utilisateur est déjà pris")
    user = User(
        username=username,
        password_hash=hash_password(data.password),
        display_name=data.display_name.strip(),
        color=random.choice(PALETTE),
        email=_email_free(session, data.email) if data.email else None,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return _token(user)


@router.post("/login", response_model=TokenOut)
def login(data: LoginIn, session: SessionDep):
    user = session.exec(select(User).where(User.username == data.username.lower())).first()
    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Identifiants incorrects")
    return _token(user)


def verify_google(credential: str) -> dict:
    """Vérifie le jeton « Se connecter avec Google » (signature, audience, expiration). Isolé pour les tests."""
    client_id = cfg("GP_GOOGLE_CLIENT_ID")
    if not client_id:
        raise HTTPException(503, "Connexion Google non configurée sur le serveur")
    from google.auth.transport import requests as g_requests
    from google.oauth2 import id_token

    try:
        return id_token.verify_oauth2_token(credential, g_requests.Request(), client_id)
    except ValueError as e:
        raise HTTPException(401, f"Jeton Google invalide : {e}") from e


def _free_username(session: Session, base: str) -> str:
    base = re.sub(r"[^a-z0-9_.-]", "", base.lower())[:24] or "etudiant"
    if len(base) < 3:
        base = f"{base}{secrets.randbelow(900) + 100}"
    name, n = base, 1
    while session.exec(select(User).where(User.username == name)).first():
        n += 1
        name = f"{base}{n}"
    return name


@router.post("/google", response_model=TokenOut)
def google_login(data: GoogleIn, session: SessionDep):
    """Connexion / inscription avec un compte Google (jeton Google Identity Services)."""
    info = verify_google(data.credential)
    sub, email = info.get("sub"), (info.get("email") or "").lower()
    if not sub or not email or not info.get("email_verified", False):
        raise HTTPException(401, "Adresse Google non vérifiée")
    user = session.exec(select(User).where(User.google_sub == sub)).first() \
        or session.exec(select(User).where(func.lower(User.email) == email)).first()
    if user is None:
        user = User(username=_free_username(session, email.split("@")[0]),
                    password_hash=hash_password(secrets.token_urlsafe(24)),  # mot de passe inutilisable : connexion Google
                    display_name=(info.get("given_name") or info.get("name") or email.split("@")[0])[:50],
                    color=random.choice(PALETTE), email=email)
    user.google_sub = sub
    if not user.email:
        user.email = email
    session.add(user)
    session.commit()
    session.refresh(user)
    return _token(user)


@router.get("/me", response_model=MeRead)
def me(user: CurrentUser):
    return me_read(user)


@router.patch("/me", response_model=MeRead)
def update_me(data: MeUpdate, session: SessionDep, user: CurrentUser):
    """Pseudo, photo de profil (null = retirer), e-mail (null = retirer), mails de notification on/off."""
    changes = data.model_dump(exclude_unset=True)
    if "display_name" in changes:
        if data.display_name is None or not data.display_name.strip():
            raise HTTPException(422, "Le pseudo ne peut pas être vide")
        user.display_name = data.display_name.strip()
    if "avatar" in changes:
        user.avatar = data.avatar
    if "email" in changes:
        user.email = _email_free(session, data.email, user.id) if data.email else None
    if data.email_notifs is not None:
        user.email_notifs = data.email_notifs
    session.add(user)
    session.commit()
    session.refresh(user)
    return me_read(user)


@router.post("/change-password", status_code=204)
def change_password(data: PasswordChange, session: SessionDep, user: CurrentUser):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(400, "Mot de passe actuel incorrect")
    user.password_hash = hash_password(data.new_password)
    session.add(user)
    session.commit()


@router.post("/delete-account", status_code=204)
def delete_my_account(data: DeleteAccountIn, session: SessionDep, user: CurrentUser):
    """Suppression définitive du compte (mot de passe demandé, sauf compte Google)."""
    from app.services.account import delete_account

    if not user.google_sub and not verify_password(data.password or "", user.password_hash):
        raise HTTPException(400, "Mot de passe actuel incorrect")
    delete_account(session, user)
