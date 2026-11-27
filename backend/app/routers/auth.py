import random

from fastapi import APIRouter, HTTPException
from sqlmodel import select

from app.auth import create_token, hash_password, verify_password
from app.deps import CurrentUser, SessionDep, user_read
from app.models import User
from app.schemas import LoginIn, MeUpdate, PasswordChange, RegisterIn, TokenOut, UserRead

router = APIRouter(prefix="/auth", tags=["auth"])

PALETTE = ["#6366f1", "#ec4899", "#f59e0b", "#10b981", "#06b6d4", "#8b5cf6", "#ef4444", "#84cc16"]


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
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return TokenOut(access_token=create_token(user.id), user=user_read(user))


@router.post("/login", response_model=TokenOut)
def login(data: LoginIn, session: SessionDep):
    user = session.exec(select(User).where(User.username == data.username.lower())).first()
    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Identifiants incorrects")
    return TokenOut(access_token=create_token(user.id), user=user_read(user))


@router.get("/me", response_model=UserRead)
def me(user: CurrentUser):
    return user_read(user)


@router.patch("/me", response_model=UserRead)
def update_me(data: MeUpdate, session: SessionDep, user: CurrentUser):
    """Modifier son pseudo (nom affiché) et/ou sa photo de profil (avatar: null = retirer)."""
    changes = data.model_dump(exclude_unset=True)
    if "display_name" in changes:
        if data.display_name is None or not data.display_name.strip():
            raise HTTPException(422, "Le pseudo ne peut pas être vide")
        user.display_name = data.display_name.strip()
    if "avatar" in changes:
        user.avatar = data.avatar
    session.add(user)
    session.commit()
    session.refresh(user)
    return user_read(user)


@router.post("/change-password", status_code=204)
def change_password(data: PasswordChange, session: SessionDep, user: CurrentUser):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(400, "Mot de passe actuel incorrect")
    user.password_hash = hash_password(data.new_password)
    session.add(user)
    session.commit()
