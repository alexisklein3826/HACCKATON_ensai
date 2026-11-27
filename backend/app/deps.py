from typing import Annotated

from fastapi import Depends, HTTPException
from sqlmodel import Session, select

from app.auth import get_current_user
from app.db import get_session
from app.models import Group, Membership, User
from app.schemas import UserRead

SessionDep = Annotated[Session, Depends(get_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]


def user_read(u: User) -> UserRead:
    return UserRead(id=u.id, username=u.username, display_name=u.display_name, color=u.color, avatar=u.avatar)


def group_members(session: Session, group_id: int) -> list[User]:
    return list(
        session.exec(
            select(User).join(Membership, Membership.user_id == User.id)
            .where(Membership.group_id == group_id).order_by(User.id)
        )
    )


def require_member(session: Session, group_id: int, user: User) -> Group:
    group = session.get(Group, group_id)
    if group is None:
        raise HTTPException(404, "Groupe introuvable")
    if session.get(Membership, (user.id, group_id)) is None:
        raise HTTPException(403, "Vous n'êtes pas membre de ce groupe")
    return group


def is_owner(session: Session, group_id: int, user_id: int) -> bool:
    m = session.get(Membership, (user_id, group_id))
    return m is not None and m.role == "owner"
