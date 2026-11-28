import secrets
import uuid
from datetime import datetime, time, timedelta

from app import clock as _clock

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep, group_members, is_owner, require_member, user_read
from app.models import Event, Group, Membership, Notification, User, UserProfile, not_declined
from app.services.notify import dispatch
from app.schemas import EventRead, GroupIn, GroupPreview, GroupRead, JoinIn, MeetingIn, SlotOut, SlotQuery
from app.services.prefs import awake, intersect, preferred, prefs_of
from app.services.slots import free_in_windows

router = APIRouter(prefix="/groups", tags=["groupes"])

MAX_SLOTS = 40


# Codes d'invitation sans caractères ambigus à recopier (0/O/Q, 1/I/L, 5/S, 8/B, 2/Z, U/V)
CODE_ALPHABET = "ACEFHJKMNPRWXY34679"
_LOOKALIKE = str.maketrans({"O": "0", "Q": "0", "D": "0", "I": "1", "L": "1", "S": "5",
                            "B": "8", "Z": "2", "U": "V", "G": "6"})


def _canon(code: str) -> str:
    """Forme canonique tolérante aux confusions de lecture (I↔1, O↔0, S↔5…), sans espaces ni tirets."""
    return "".join(ch for ch in code.upper() if ch.isalnum()).translate(_LOOKALIKE)


def _code(session: Session) -> str:
    alphabet = CODE_ALPHABET
    while True:
        code = "".join(secrets.choice(alphabet) for _ in range(6))
        if not session.exec(select(Group).where(Group.invite_code == code)).first():
            return code


def group_read(session: Session, g: Group) -> GroupRead:
    return GroupRead(
        id=g.id, name=g.name, invite_code=g.invite_code, created_by=g.created_by,
        members=[user_read(u) for u in group_members(session, g.id)],
    )


@router.get("", response_model=list[GroupRead])
def list_groups(session: SessionDep, user: CurrentUser):
    groups = session.exec(
        select(Group).join(Membership, Membership.group_id == Group.id)
        .where(Membership.user_id == user.id).order_by(Group.created_at)
    ).all()
    return [group_read(session, g) for g in groups]


@router.post("", response_model=GroupRead, status_code=201)
def create_group(data: GroupIn, session: SessionDep, user: CurrentUser):
    g = Group(name=data.name.strip(), invite_code=_code(session), created_by=user.id)
    session.add(g)
    session.commit()
    session.refresh(g)
    session.add(Membership(user_id=user.id, group_id=g.id, role="owner"))
    session.commit()
    return group_read(session, g)


def _find_group(session: Session, raw: str) -> Group | None:
    typed = "".join(ch for ch in raw.upper() if ch.isalnum())
    g = session.exec(select(Group).where(Group.invite_code == typed)).first()
    if g is None:  # tolère I/1, O/0, S/5… (anciens codes ou recopie approximative)
        canon = _canon(typed)
        matches = [x for x in session.exec(select(Group)).all() if _canon(x.invite_code) == canon]
        g = matches[0] if len(matches) == 1 else None
    return g


@router.post("/join", response_model=GroupRead)
def join_group(data: JoinIn, session: SessionDep, user: CurrentUser):
    g = _find_group(session, data.invite_code)
    if g is None:
        raise HTTPException(404, "Code d'invitation invalide")
    if session.get(Membership, (user.id, g.id)) is None:
        session.add(Membership(user_id=user.id, group_id=g.id))
        session.commit()
    return group_read(session, g)


@router.get("/invite/{code}", response_model=GroupPreview)
def invite_preview(code: str, session: SessionDep):
    """Public (lien / QR code d'invitation) : nom du groupe et membres, avant connexion ou avant de rejoindre."""
    g = _find_group(session, code)
    if g is None:
        raise HTTPException(404, "Lien d'invitation invalide")
    return GroupPreview(id=g.id, name=g.name, members=[user_read(u) for u in group_members(session, g.id)])


@router.get("/{group_id}", response_model=GroupRead)
def get_group(group_id: int, session: SessionDep, user: CurrentUser):
    return group_read(session, require_member(session, group_id, user))


@router.delete("/{group_id}/leave", status_code=204)
def leave_group(group_id: int, session: SessionDep, user: CurrentUser):
    _remove_member(session, require_member(session, group_id, user), user)
    session.commit()


@router.delete("/{group_id}/members/{user_id}", status_code=204)
def remove_member(group_id: int, user_id: int, session: SessionDep, user: CurrentUser):
    """Admin (créateur / propriétaire du groupe) : retirer un membre indésirable. Même nettoyage que « quitter »."""
    group = require_member(session, group_id, user)
    if not is_owner(session, group_id, user.id):
        raise HTTPException(403, "Seul l'administrateur du groupe peut retirer un membre")
    if user_id == user.id:
        raise HTTPException(400, "Pour partir, utilisez « Quitter le groupe »")
    target = session.get(User, user_id)
    if target is None or session.get(Membership, (user_id, group_id)) is None:
        raise HTTPException(404, "Ce membre ne fait pas partie du groupe")
    _remove_member(session, group, target)
    session.commit()
    dispatch([user_id], "Retiré du groupe", f"Vous avez été retiré du groupe « {group.name} »", "/groupes", mail=False)


def _remove_member(session: Session, group: Group, user) -> None:
    """Quitter un groupe : on se retire de ses tâches (le co-équipier suivant prend le relais, les heures
    sont replanifiées), on supprime ses sessions et réunions futures du groupe, ses réponses aux
    questionnaires des projets ; si on était propriétaire, le membre le plus ancien le devient (sans commit)."""
    from app.models import Project, ProjectAnswer, Task, TaskMember
    from app.routers.projects import schedule_task

    group_id = group.id
    me = session.get(Membership, (user.id, group_id))
    projects = session.exec(select(Project).where(Project.group_id == group_id)).all()
    touched = []
    for p in projects:
        for t in session.exec(select(Task).where(Task.project_id == p.id)).all():
            tm = session.get(TaskMember, (t.id, user.id))
            if tm:
                session.delete(tm)
                touched.append((t, p))
            if t.assignee_id == user.id:
                nxt = session.exec(select(TaskMember).where(TaskMember.task_id == t.id, TaskMember.user_id != user.id)).first()
                t.assignee_id = nxt.user_id if nxt else None
                if nxt:
                    session.delete(nxt)
                session.add(t)
                touched.append((t, p))
        a = session.get(ProjectAnswer, (p.id, user.id))
        if a:
            session.delete(a)
    for ev in session.exec(select(Event).where(Event.owner_id == user.id, Event.group_id == group_id,
                                               Event.start >= _clock.now())).all():
        session.delete(ev)
    session.delete(me)
    session.flush()
    if me.role == "owner":
        heir = session.exec(select(Membership).where(Membership.group_id == group_id)).first()
        if heir:
            heir.role = "owner"
            group.created_by = heir.user_id
            session.add(heir)
            session.add(group)
    for t, p in {t.id: (t, p) for t, p in touched}.values():
        schedule_task(session, t, p)


def participants(session: Session, group_id: int, user, wanted: list[int] | None) -> list[int]:
    """Membres concernés : tout le groupe, ou la sélection (toujours avec soi), refusée si quelqu'un n'en fait pas partie."""
    members = [m.id for m in group_members(session, group_id)]
    if not wanted:
        return members
    if any(w not in members for w in wanted):
        raise HTTPException(422, "Participant hors du groupe")
    return [m for m in members if m in set(wanted) | {user.id}]


@router.post("/{group_id}/slots", response_model=list[SlotOut])
def common_slots(group_id: int, q: SlotQuery, session: SessionDep, user: CurrentUser):
    """Créneaux où TOUS les membres sont libres (d'après leurs agendas)."""
    require_member(session, group_id, user)
    if q.day_end_hour <= q.day_start_hour:
        raise HTTPException(422, "day_end_hour doit être après day_start_hour")
    member_ids = participants(session, group_id, user, q.member_ids)
    busy = [
        (e.start, e.end)
        for e in session.exec(
            select(Event).where(Event.owner_id.in_(member_ids), Event.end > q.start, Event.start < q.end, not_declined())
        )
    ]
    prefs = [prefs_of(session.get(UserProfile, mid)) for mid in member_ids]
    with_profile = [p for p in prefs if p.has_profile]
    duration = timedelta(minutes=q.duration_minutes)

    def day_window(d):
        end = (datetime.combine(d + timedelta(days=1), time(0)) if q.day_end_hour >= 24
               else datetime.combine(d, time(q.day_end_hour)))
        w = [(datetime.combine(d, time(q.day_start_hour)), end)]
        for p in with_profile:  # personne n'est réveillé ? pas de réunion
            w = intersect(w, [awake(p, d)])
        return intersect(w, [(q.start, q.end)])

    days, d = [], q.start.date()
    while d <= q.end.date():
        days.append(d)
        d += timedelta(days=1)
    out = []
    for s, e in free_in_windows(busy, [w for day in days for w in day_window(day)], duration):
        ideal = None
        if with_profile and len(with_profile) == len(prefs):  # tout le monde a répondu
            common = [(s, e)]
            for p in prefs:
                common = intersect(common, preferred(p, s.date()))
            ideal = next((c for c in common if c[1] - c[0] >= duration), None)
        out.append(SlotOut(start=ideal[0] if ideal else s, end=e, ideal=ideal is not None))
    return out[:MAX_SLOTS]


@router.post("/{group_id}/meetings", response_model=list[EventRead], status_code=201)
def create_meeting(group_id: int, data: MeetingIn, session: SessionDep, user: CurrentUser):
    """Ajoute la réunion d'un coup dans l'agenda de tous les membres du groupe."""
    group = require_member(session, group_id, user)
    meeting_uid = f"meeting-{uuid.uuid4()}"
    ids = participants(session, group_id, user, data.member_ids)
    events = [
        Event(owner_id=mid, title=data.title, start=data.start, end=data.end, kind="reunion", slot_type="reunion",
              location=data.location, group_id=group.id, uid=meeting_uid,
              rsvp="accepted" if mid == user.id else "pending")
        for mid in ids
    ]
    session.add_all(events)
    invited = {mid for mid in ids if mid != user.id}
    when = f"{data.start:%d/%m/%Y} · {data.start:%H:%M}–{data.end:%H:%M}"
    for uid in invited:
        session.add(Notification(user_id=uid, kind="meeting", actor_id=user.id, excerpt=f"{data.title} — {when}"))
    session.commit()
    for e in events:
        session.refresh(e)
    dispatch(invited, f"{user.display_name} vous invite à une réunion",
             f"{group.name} · {data.title}\n{when}" + (f"\n{data.location}" if data.location else "")
             + "\nAcceptez ou refusez depuis votre tableau de bord.", "/")
    return events
