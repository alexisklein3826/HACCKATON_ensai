from datetime import datetime, timedelta

from app import clock as _clock

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep
from app.models import Event, PersonalTask, UserProfile, not_declined
from app.schemas import EventRead, PersonalScheduleIn, PersonalTaskIn, PersonalTaskRead, PersonalTaskUpdate, SlotOut
from app.services.planner import place_sessions
from app.services.prefs import awake, chrono_rank, preferred, prefs_of
from app.services.life import busy_with_life, meals_of
from app.services.slots import free_in_windows

router = APIRouter(prefix="/personal-tasks", tags=["travail personnel"])


def _own(session: Session, task_id: int, user_id: int) -> PersonalTask:
    t = session.get(PersonalTask, task_id)
    if t is None or t.owner_id != user_id:
        raise HTTPException(404, "Tâche introuvable")
    return t


def _uid(t: PersonalTask) -> str:
    return f"perso-{t.id}"


def _now() -> datetime:
    return _clock.now().replace(second=0, microsecond=0)


def _future_sessions(session: Session, t: PersonalTask) -> list[Event]:
    return list(session.exec(select(Event).where(Event.owner_id == t.owner_id, Event.uid == _uid(t), Event.end > _now())
                             .order_by(Event.start)))


def _drop_future(session: Session, t: PersonalTask) -> None:
    for e in _future_sessions(session, t):
        session.delete(e)
    session.flush()


def _read(t: PersonalTask, sessions: list[Event]) -> PersonalTaskRead:
    planned = sum(int((e.end - e.start).total_seconds() // 60) for e in sessions)
    return PersonalTaskRead(**t.model_dump(), planned_minutes=planned, next_session=sessions[0].start if sessions else None)


def _horizon(t: PersonalTask, now: datetime) -> datetime:
    """Jusqu'à quand chercher du temps : l'échéance, ou les 7 prochains jours si elle est (presque) passée."""
    return t.due if t.due > now + timedelta(hours=1) else now + timedelta(days=7)


def _busy(session: Session, user_id: int, start: datetime, end: datetime) -> list[tuple[datetime, datetime]]:
    return [(e.start, e.end) for e in session.exec(
        select(Event).where(Event.owner_id == user_id, Event.end > start, Event.start < end, not_declined()))]


@router.get("", response_model=list[PersonalTaskRead])
def list_tasks(session: SessionDep, user: CurrentUser):
    tasks = session.exec(select(PersonalTask).where(PersonalTask.owner_id == user.id).order_by(PersonalTask.due)).all()
    by_uid: dict[str, list[Event]] = {}
    for e in session.exec(select(Event).where(Event.owner_id == user.id, Event.uid.like("perso-%"), Event.end > _now())
                          .order_by(Event.start)):
        by_uid.setdefault(e.uid, []).append(e)
    return [_read(t, by_uid.get(_uid(t), [])) for t in tasks]


@router.post("", response_model=PersonalTaskRead, status_code=201)
def create_task(data: PersonalTaskIn, session: SessionDep, user: CurrentUser):
    t = PersonalTask(owner_id=user.id, **data.model_dump())
    t.subject = t.subject.strip()
    session.add(t)
    session.commit()
    session.refresh(t)
    return _read(t, [])


@router.patch("/{task_id}", response_model=PersonalTaskRead)
def update_task(task_id: int, data: PersonalTaskUpdate, session: SessionDep, user: CurrentUser):
    t = _own(session, task_id, user.id)
    changes = data.model_dump(exclude_unset=True)
    if "done" in changes and changes["done"] != t.done:
        t.done_at = _clock.now() if changes["done"] else None
        if changes["done"]:
            _drop_future(session, t)  # terminée : ses séances à venir libèrent l'agenda
    if "done_minutes" in changes:
        changes["done_minutes"] = min(changes["done_minutes"] or 0, changes.get("est_minutes") or t.est_minutes)
    for k, v in changes.items():
        setattr(t, k, v)
    session.add(t)
    session.commit()
    session.refresh(t)
    return _read(t, _future_sessions(session, t))


@router.delete("/{task_id}", status_code=204)
def delete_task(task_id: int, session: SessionDep, user: CurrentUser):
    t = _own(session, task_id, user.id)
    _drop_future(session, t)
    session.delete(t)
    session.commit()


@router.get("/{task_id}/slots", response_model=list[SlotOut])
def suggest_slots(task_id: int, session: SessionDep, user: CurrentUser, minutes: int = 60):
    """Créneaux libres proposés pour une séance de `minutes` avant l'échéance (2 par jour au plus, 6 au total),
    pendant les heures d'éveil ; « ideal » = dans les créneaux où l'on aime travailler."""
    t = _own(session, task_id, user.id)
    minutes = max(15, min(minutes, 600))
    start = _now() + timedelta(minutes=-_now().minute % 15)
    end = min(_horizon(t, start), start + timedelta(days=14))
    if end <= start:
        return []
    profile = session.get(UserProfile, user.id)
    prefs = prefs_of(profile)
    windows = []
    d = start.date()
    while d <= end.date():
        a, b = awake(prefs, d) if prefs.has_profile else (datetime.combine(d, datetime.min.time()) + timedelta(hours=8),
                                                            datetime.combine(d, datetime.min.time()) + timedelta(hours=22))
        a, b = max(a, start), min(b, end)
        if b > a:
            windows.append((a, b))
        d += timedelta(days=1)
    free = free_in_windows(busy_with_life(session, user.id, start, end), windows, timedelta(minutes=minutes),
                           meals=meals_of(profile))
    liked = []
    if prefs.has_profile:
        for w in windows:
            liked += preferred(prefs, w[0].date())
    out, per_day = [], {}
    for s, e in free:
        s = s + timedelta(minutes=-s.minute % 15)  # au quart d'heure
        if s + timedelta(minutes=minutes) > e or per_day.get(s.date(), 0) >= 2:
            continue
        per_day[s.date()] = per_day.get(s.date(), 0) + 1
        slot_end = s + timedelta(minutes=minutes)
        out.append(SlotOut(start=s, end=slot_end, ideal=any(a <= s and slot_end <= b for a, b in liked)))
        if len(out) >= 6:
            break
    return out


@router.post("/{task_id}/schedule", response_model=list[EventRead], status_code=201)
def schedule_task(task_id: int, session: SessionDep, user: CurrentUser, data: PersonalScheduleIn | None = None):
    """Avec `start` : ajoute UNE séance à l'heure choisie (refusée si l'agenda est déjà pris).
    Sans `start` : replanifie automatiquement tout le reste (temps estimé − avancement) avant l'échéance,
    en respectant sommeil, créneaux préférés et chronotype."""
    t = _own(session, task_id, user.id)
    now = _now()
    data = data or PersonalScheduleIn()
    if data.start is not None:
        start = data.start.replace(second=0, microsecond=0)
        end = start + timedelta(minutes=data.minutes or 60)
        if start < now - timedelta(minutes=5):
            raise HTTPException(422, "Choisis un créneau dans le futur")
        if _busy(session, user.id, start, end):
            raise HTTPException(409, "Ce créneau est déjà pris dans ton agenda")
        events = [Event(owner_id=user.id, title=t.title, start=start, end=end, kind="perso", slot_type="perso",
                        subject=t.subject, uid=_uid(t))]
    else:
        horizon = _horizon(t, now)
        _drop_future(session, t)
        remaining = max(15, t.est_minutes - (t.done_minutes or 0))
        profile = session.get(UserProfile, user.id)
        prefs = prefs_of(profile)
        sessions = place_sessions(
            remaining / 60, now, horizon, busy_with_life(session, user.id, now, horizon), meals=meals_of(profile),
            allowed=(lambda d: [awake(prefs, d)]) if prefs.has_profile else None,
            preferred=(lambda d: preferred(prefs, d)) if prefs.has_profile else None,
            rank=lambda dt: chrono_rank(prefs, dt),
        )
        if not sessions:
            raise HTTPException(409, "Aucun créneau libre avant l'échéance")
        events = [Event(owner_id=user.id, title=t.title, start=s, end=e, kind="perso", slot_type="perso",
                        subject=t.subject, uid=_uid(t)) for s, e in sessions]
    session.add_all(events)
    session.commit()
    for e in events:
        session.refresh(e)
    return events
