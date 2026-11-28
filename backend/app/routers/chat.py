"""Discussion par projet : salons (Général + sous-salons), messages, réponses, épingles,
mentions @pseudo, non-lus et notifications."""
import re
from datetime import datetime

from app import clock as _clock
from typing import Optional

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, func, select

from app.deps import CurrentUser, SessionDep, group_members, require_member, user_read
from app.models import Channel, ChannelRead, Message, Notification, Project, User
from app.services.notify import dispatch
from app.schemas import (ChannelIn, ChannelOut, MessageEdit, MessageIn, MessageOut, MuteIn, NotificationOut,
                         NotificationsOut, NotifReadIn, ReadIn, ReplyPreview, UnreadProject)

router = APIRouter(tags=["discussion"])

MENTION_RE = re.compile(r"@([\wÀ-ÿ.-]+)", re.UNICODE)
EVERYONE = {"tous", "all", "everyone", "todos"}


def _excerpt(text: str, n: int = 120) -> str:
    text = " ".join(text.split())
    return text if len(text) <= n else text[: n - 1] + "…"


def _slug(s: str) -> str:
    return re.sub(r"\s+", "", s).lower()


# ---------- accès ----------
def _project(session: Session, project_id: int, user: User) -> Project:
    p = session.get(Project, project_id)
    if p is None:
        raise HTTPException(404, "Projet introuvable")
    require_member(session, p.group_id, user)
    return p


def can_see(c: Channel, user_id: int) -> bool:
    """Salon ouvert à tout le groupe, ou sous-groupe dont on fait partie."""
    return not c.member_ids or user_id in c.member_ids


def channel_members(session: Session, c: Channel, p: Project) -> list[User]:
    members = group_members(session, p.group_id)
    return [m for m in members if can_see(c, m.id)]


def _channel(session: Session, channel_id: int, user: User) -> tuple[Channel, Project]:
    c = session.get(Channel, channel_id)
    if c is None or not can_see(c, user.id):
        raise HTTPException(404, "Salon introuvable")
    return c, _project(session, c.project_id, user)


def _message(session: Session, message_id: int, user: User) -> tuple[Message, Channel, Project]:
    m = session.get(Message, message_id)
    if m is None or m.deleted:
        raise HTTPException(404, "Message introuvable")
    c, p = _channel(session, m.channel_id, user)
    return m, c, p


def ensure_default(session: Session, project: Project) -> Channel:
    c = session.exec(select(Channel).where(Channel.project_id == project.id, Channel.is_default)).first()
    if c is None:
        c = Channel(project_id=project.id, name="Général", is_default=True, created_by=project.created_by)
        session.add(c)
        session.commit()
        session.refresh(c)
    return c


def _read_state(session: Session, user_id: int, channel_id: int) -> ChannelRead:
    return session.get(ChannelRead, (user_id, channel_id)) or ChannelRead(user_id=user_id, channel_id=channel_id)


def _unread(session: Session, user_id: int, channel_id: int, last_read_id: int) -> int:
    return session.exec(select(func.count()).select_from(Message).where(
        Message.channel_id == channel_id, Message.id > last_read_id,
        Message.author_id != user_id, Message.deleted == False)).one()  # noqa: E712


def _mentions(session: Session, user_id: int, channel_id: int) -> int:
    return session.exec(select(func.count()).select_from(Notification).where(
        Notification.user_id == user_id, Notification.channel_id == channel_id,
        Notification.kind == "mention", Notification.read == False)).one()  # noqa: E712


def _channel_out(session: Session, c: Channel, user: User) -> ChannelOut:
    st = _read_state(session, user.id, c.id)
    last = session.exec(select(func.max(Message.created_at)).where(Message.channel_id == c.id, Message.deleted == False)).one()  # noqa: E712
    return ChannelOut(id=c.id, project_id=c.project_id, name=c.name, is_default=c.is_default, created_by=c.created_by,
                      member_ids=c.member_ids or None,
                      unread=_unread(session, user.id, c.id, st.last_read_id), mentions=_mentions(session, user.id, c.id),
                      muted=st.muted, last_message_at=last)


def _mentioned_ids(body: str, members: list[User], author_id: int) -> set[int]:
    tokens = {t.lower().rstrip(".-") for t in MENTION_RE.findall(body)}
    if tokens & EVERYONE:
        return {m.id for m in members if m.id != author_id}
    out = set()
    for m in members:
        names = {m.username.lower(), _slug(m.display_name), _slug(m.display_name.split(" ")[0])}
        if m.id != author_id and names & tokens:
            out.add(m.id)
    return out


def _message_out(session: Session, m: Message, me: User, users: dict[int, User]) -> MessageOut:
    def u(uid: int) -> User:
        if uid not in users:
            users[uid] = session.get(User, uid)
        return users[uid]

    reply = None
    if m.reply_to_id:
        r = session.get(Message, m.reply_to_id)
        if r:
            reply = ReplyPreview(id=r.id, author=u(r.author_id).display_name,
                                 excerpt="(message supprimé)" if r.deleted else _excerpt(r.body, 80))
    mine = {me.username.lower(), _slug(me.display_name), _slug(me.display_name.split(" ")[0])} | EVERYONE
    tokens = {t.lower().rstrip(".-") for t in MENTION_RE.findall(m.body)}
    return MessageOut(
        id=m.id, channel_id=m.channel_id, author=user_read(u(m.author_id)),
        body="" if m.deleted else m.body, created_at=m.created_at, edited_at=m.edited_at, deleted=m.deleted,
        pinned=m.pinned, pinned_by=u(m.pinned_by).display_name if m.pinned_by else None, reply_to=reply,
        mentions_me=m.author_id != me.id and bool(tokens & mine),
    )


OUT_TITLES = {
    "mention": "{name} vous a mentionné",
    "reply": "{name} a répondu à votre message",
    "pin": "{name} a épinglé votre message",
    "channel": "{name} a créé le salon #{channel}",
}


def _notify(session: Session, user_ids: set[int], kind: str, actor: User, project: Project,
            channel: Channel, message: Optional[Message], excerpt: str) -> None:
    for uid in user_ids:
        session.add(Notification(user_id=uid, kind=kind, actor_id=actor.id, project_id=project.id, channel_id=channel.id,
                                 message_id=message.id if message else None, excerpt=_excerpt(excerpt)))
    # hors de l'appli : push sur les appareils + mail (mentions et réponses seulement, pour ne pas spammer)
    title = OUT_TITLES[kind].format(name=actor.display_name, channel=channel.name)
    where = f"{project.title} · #{channel.name}"
    path = f"/groupes/{project.group_id}?tab=discussion&projet={project.id}&salon={channel.id}"
    if message:
        path += f"&msg={message.id}"
    dispatch(user_ids, title, f"{where}\n« {_excerpt(excerpt, 300)} »" if kind != "channel" else where, path,
             mail=kind in ("mention", "reply"))


# ---------- salons ----------
@router.get("/projects/{project_id}/channels", response_model=list[ChannelOut])
def list_channels(project_id: int, session: SessionDep, user: CurrentUser):
    p = _project(session, project_id, user)
    ensure_default(session, p)
    chans = session.exec(select(Channel).where(Channel.project_id == p.id)
                         .order_by(Channel.is_default.desc(), Channel.created_at)).all()
    return [_channel_out(session, c, user) for c in chans if can_see(c, user.id)]


@router.post("/projects/{project_id}/channels", response_model=ChannelOut, status_code=201)
def create_channel(project_id: int, data: ChannelIn, session: SessionDep, user: CurrentUser):
    p = _project(session, project_id, user)
    ensure_default(session, p)
    name = data.name.strip().lstrip("#").strip()
    if not name:
        raise HTTPException(422, "Nom de salon vide")
    if session.exec(select(Channel).where(Channel.project_id == p.id, func.lower(Channel.name) == name.lower())).first():
        raise HTTPException(409, "Un salon porte déjà ce nom")
    group_ids = [m.id for m in group_members(session, p.group_id)]
    member_ids = None
    if data.member_ids:
        if any(i not in group_ids for i in data.member_ids):
            raise HTTPException(422, "Participant hors du groupe")
        member_ids = [i for i in group_ids if i in set(data.member_ids) | {user.id}]
        if len(member_ids) == len(group_ids):
            member_ids = None  # tout le monde : salon ouvert
    c = Channel(project_id=p.id, name=name, created_by=user.id, member_ids=member_ids)
    session.add(c)
    session.commit()
    session.refresh(c)
    others = {m.id for m in group_members(session, p.group_id) if m.id != user.id and can_see(c, m.id)}
    _notify(session, others, "channel", user, p, c, None, f"#{c.name}")
    session.commit()
    return _channel_out(session, c, user)


def purge_channel(session: Session, c: Channel) -> None:
    """Supprime un salon et tout ce qui en dépend (sans commit)."""
    for n in session.exec(select(Notification).where(Notification.channel_id == c.id)).all():
        session.delete(n)
    for r in session.exec(select(ChannelRead).where(ChannelRead.channel_id == c.id)).all():
        session.delete(r)
    for m in session.exec(select(Message).where(Message.channel_id == c.id)).all():
        m.reply_to_id = None
        session.add(m)
    session.flush()
    for m in session.exec(select(Message).where(Message.channel_id == c.id)).all():
        session.delete(m)
    session.delete(c)


def purge_project_chat(session: Session, project_id: int) -> None:
    for c in session.exec(select(Channel).where(Channel.project_id == project_id)).all():
        purge_channel(session, c)
    session.flush()


@router.delete("/channels/{channel_id}", status_code=204)
def delete_channel(channel_id: int, session: SessionDep, user: CurrentUser):
    c, p = _channel(session, channel_id, user)
    if c.is_default:
        raise HTTPException(409, "Le salon Général ne peut pas être supprimé")
    if c.created_by != user.id and p.created_by != user.id:
        raise HTTPException(403, "Seul le créateur du salon peut le supprimer")
    purge_channel(session, c)
    session.commit()


@router.post("/channels/{channel_id}/mute", response_model=ChannelOut)
def mute_channel(channel_id: int, data: MuteIn, session: SessionDep, user: CurrentUser):
    c, _ = _channel(session, channel_id, user)
    st = _read_state(session, user.id, c.id)
    st.muted = data.muted
    session.add(st)
    session.commit()
    return _channel_out(session, c, user)


# ---------- messages ----------
@router.get("/channels/{channel_id}/messages", response_model=list[MessageOut])
def list_messages(channel_id: int, session: SessionDep, user: CurrentUser,
                  after_id: int = 0, before_id: Optional[int] = None, limit: int = 100):
    c, _ = _channel(session, channel_id, user)
    q = select(Message).where(Message.channel_id == c.id, Message.id > after_id)
    if before_id:
        q = q.where(Message.id < before_id)
    rows = list(session.exec(q.order_by(Message.id.desc()).limit(min(max(limit, 1), 200))).all())[::-1]
    users: dict[int, User] = {}
    return [_message_out(session, m, user, users) for m in rows]


@router.get("/channels/{channel_id}/pins", response_model=list[MessageOut])
def list_pins(channel_id: int, session: SessionDep, user: CurrentUser):
    c, _ = _channel(session, channel_id, user)
    rows = session.exec(select(Message).where(Message.channel_id == c.id, Message.pinned, Message.deleted == False)  # noqa: E712
                        .order_by(Message.pinned_at.desc())).all()
    users: dict[int, User] = {}
    return [_message_out(session, m, user, users) for m in rows]


@router.post("/channels/{channel_id}/messages", response_model=MessageOut, status_code=201)
def post_message(channel_id: int, data: MessageIn, session: SessionDep, user: CurrentUser):
    c, p = _channel(session, channel_id, user)
    body = data.body.strip()
    if not body:
        raise HTTPException(422, "Message vide")
    reply = None
    if data.reply_to_id:
        reply = session.get(Message, data.reply_to_id)
        if reply is None or reply.channel_id != c.id:
            raise HTTPException(422, "Message de réponse introuvable dans ce salon")
    m = Message(channel_id=c.id, author_id=user.id, body=body, reply_to_id=reply.id if reply else None)
    session.add(m)
    session.commit()
    session.refresh(m)
    # notifications : mentions, puis réponse (si l'auteur d'origine n'est pas déjà mentionné)
    members = channel_members(session, c, p)  # sous-groupe : seuls ses membres peuvent être mentionnés
    mentioned = _mentioned_ids(body, members, user.id)
    _notify(session, mentioned, "mention", user, p, c, m, body)
    if reply and reply.author_id != user.id and reply.author_id not in mentioned and not reply.deleted:
        _notify(session, {reply.author_id}, "reply", user, p, c, m, body)
    # l'auteur a forcément lu son propre message
    st = _read_state(session, user.id, c.id)
    st.last_read_id = max(st.last_read_id, m.id)
    session.add(st)
    session.commit()
    return _message_out(session, m, user, {})


@router.patch("/messages/{message_id}", response_model=MessageOut)
def edit_message(message_id: int, data: MessageEdit, session: SessionDep, user: CurrentUser):
    m, _, _ = _message(session, message_id, user)
    if m.author_id != user.id:
        raise HTTPException(403, "Vous ne pouvez modifier que vos messages")
    m.body = data.body.strip()
    m.edited_at = _clock.now()
    session.add(m)
    session.commit()
    session.refresh(m)
    return _message_out(session, m, user, {})


@router.delete("/messages/{message_id}", status_code=204)
def delete_message(message_id: int, session: SessionDep, user: CurrentUser):
    m, _, _ = _message(session, message_id, user)
    if m.author_id != user.id:
        raise HTTPException(403, "Vous ne pouvez supprimer que vos messages")
    m.deleted, m.pinned, m.body = True, False, ""
    for n in session.exec(select(Notification).where(Notification.message_id == m.id)).all():
        session.delete(n)
    session.add(m)
    session.commit()


@router.post("/messages/{message_id}/pin", response_model=MessageOut)
def pin_message(message_id: int, session: SessionDep, user: CurrentUser):
    m, c, p = _message(session, message_id, user)
    if not m.pinned:
        m.pinned, m.pinned_by, m.pinned_at = True, user.id, _clock.now()
        session.add(m)
        if m.author_id != user.id:
            _notify(session, {m.author_id}, "pin", user, p, c, m, m.body)
        session.commit()
        session.refresh(m)
    return _message_out(session, m, user, {})


@router.delete("/messages/{message_id}/pin", response_model=MessageOut)
def unpin_message(message_id: int, session: SessionDep, user: CurrentUser):
    m, _, _ = _message(session, message_id, user)
    m.pinned, m.pinned_by, m.pinned_at = False, None, None
    session.add(m)
    session.commit()
    session.refresh(m)
    return _message_out(session, m, user, {})


@router.post("/channels/{channel_id}/read", status_code=204)
def mark_read(channel_id: int, data: ReadIn, session: SessionDep, user: CurrentUser):
    c, _ = _channel(session, channel_id, user)
    st = _read_state(session, user.id, c.id)
    st.last_read_id = max(st.last_read_id, data.message_id)
    session.add(st)
    # les notifications liées aux messages désormais lus de ce salon passent en lues
    for n in session.exec(select(Notification).where(
            Notification.user_id == user.id, Notification.channel_id == c.id, Notification.read == False,  # noqa: E712
            Notification.message_id <= st.last_read_id)).all():
        n.read = True
        session.add(n)
    session.commit()


# ---------- notifications ----------
@router.get("/notifications", response_model=NotificationsOut)
def notifications(session: SessionDep, user: CurrentUser, limit: int = 30):
    rows = session.exec(select(Notification).where(Notification.user_id == user.id)
                        .order_by(Notification.id.desc()).limit(min(limit, 100))).all()
    users: dict[int, User] = {}
    projects: dict[int, Project] = {}
    chans: dict[int, Channel] = {}
    items = []
    for n in rows:
        actor = users.setdefault(n.actor_id, session.get(User, n.actor_id)) if n.actor_id else None
        p = projects.setdefault(n.project_id, session.get(Project, n.project_id)) if n.project_id else None
        c = chans.setdefault(n.channel_id, session.get(Channel, n.channel_id)) if n.channel_id else None
        items.append(NotificationOut(
            id=n.id, kind=n.kind, actor=user_read(actor) if actor else None, project_id=n.project_id,
            project_title=p.title if p else None, group_id=p.group_id if p else None, channel_id=n.channel_id, channel_name=c.name if c else None,
            message_id=n.message_id, task_id=n.task_id, poll_id=n.poll_id,
            excerpt=n.excerpt, created_at=n.created_at, read=n.read))
    unread_notifs = session.exec(select(func.count()).select_from(Notification).where(
        Notification.user_id == user.id, Notification.read == False)).one()  # noqa: E712

    # messages non lus par projet (hors salons en sourdine), sur les projets de mes groupes
    from app.models import Membership
    group_ids = [m.group_id for m in session.exec(select(Membership).where(Membership.user_id == user.id)).all()]
    per_project: list[UnreadProject] = []
    total = 0
    if group_ids:
        for p in session.exec(select(Project).where(Project.group_id.in_(group_ids))).all():
            unread = mentions = 0
            for c in session.exec(select(Channel).where(Channel.project_id == p.id)).all():
                if not can_see(c, user.id):
                    continue
                st = _read_state(session, user.id, c.id)
                mentions += _mentions(session, user.id, c.id)
                if not st.muted:
                    unread += _unread(session, user.id, c.id, st.last_read_id)
            if unread or mentions:
                per_project.append(UnreadProject(project_id=p.id, group_id=p.group_id, project_title=p.title, unread=unread, mentions=mentions))
                total += unread
    return NotificationsOut(items=items, unread_notifications=unread_notifs, unread_messages=total, projects=per_project)


@router.post("/notifications/read", status_code=204)
def notifications_read(data: NotifReadIn, session: SessionDep, user: CurrentUser):
    q = select(Notification).where(Notification.user_id == user.id, Notification.read == False)  # noqa: E712
    if data.ids is not None:
        q = q.where(Notification.id.in_(data.ids))
    for n in session.exec(q).all():
        n.read = True
        session.add(n)
    session.commit()
