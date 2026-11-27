from datetime import datetime

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep
from app.models import Event, PersonalTask, UserProfile, not_declined
from app.schemas import EventRead, FocusIn, PersonalTaskIn, PersonalTaskRead, PersonalTaskUpdate
from app.services.planner import place_sessions
from app.services.prefs import awake, chrono_rank, preferred, prefs_of

router = APIRouter(prefix="/personal-tasks", tags=["travail personnel"])


def _own(session: Session, task_id: int, user_id: int) -> PersonalTask:
    t = session.get(PersonalTask, task_id)
    if t is None or t.owner_id != user_id:
        raise HTTPException(404, "Tâche introuvable")
    return t


@router.get("", response_model=list[PersonalTaskRead])
def list_tasks(session: SessionDep, user: CurrentUser):
    return session.exec(select(PersonalTask).where(PersonalTask.owner_id == user.id).order_by(PersonalTask.due)).all()


@router.post("", response_model=PersonalTaskRead, status_code=201)
def create_task(data: PersonalTaskIn, session: SessionDep, user: CurrentUser):
    t = PersonalTask(owner_id=user.id, **data.model_dump())
    t.subject = t.subject.strip()
    session.add(t)
    session.commit()
    session.refresh(t)
    return t


@router.patch("/{task_id}", response_model=PersonalTaskRead)
def update_task(task_id: int, data: PersonalTaskUpdate, session: SessionDep, user: CurrentUser):
    t = _own(session, task_id, user.id)
    changes = data.model_dump(exclude_unset=True)
    if "done" in changes and changes["done"] != t.done:
        t.done_at = datetime.now() if changes["done"] else None
    for k, v in changes.items():
        setattr(t, k, v)
    session.add(t)
    session.commit()
    session.refresh(t)
    return t


@router.delete("/{task_id}", status_code=204)
def delete_task(task_id: int, session: SessionDep, user: CurrentUser):
    session.delete(_own(session, task_id, user.id))
    session.commit()


@router.post("/{task_id}/focus", response_model=PersonalTaskRead)
def add_focus(task_id: int, data: FocusIn, session: SessionDep, user: CurrentUser):
    """Ajoute le temps d'une session Pomodoro terminée."""
    t = _own(session, task_id, user.id)
    t.focus_minutes += data.minutes
    session.add(t)
    session.commit()
    session.refresh(t)
    return t


@router.post("/{task_id}/schedule", response_model=list[EventRead], status_code=201)
def schedule_task(task_id: int, session: SessionDep, user: CurrentUser):
    """Réserve du temps dans l'agenda avant l'échéance, en respectant sommeil, créneaux préférés et chronotype."""
    t = _own(session, task_id, user.id)
    start = datetime.now().replace(second=0, microsecond=0)
    if t.due <= start:
        raise HTTPException(409, "Aucun créneau libre avant l'échéance")
    busy = [(e.start, e.end) for e in session.exec(
        select(Event).where(Event.owner_id == user.id, Event.end > start, Event.start < t.due, not_declined()))]
    prefs = prefs_of(session.get(UserProfile, user.id))
    sessions = place_sessions(
        t.est_minutes / 60, start, t.due, busy,
        allowed=(lambda d: [awake(prefs, d)]) if prefs.has_profile else None,
        preferred=(lambda d: preferred(prefs, d)) if prefs.has_profile else None,
        rank=lambda dt: chrono_rank(prefs, dt),
    )
    if not sessions:
        raise HTTPException(409, "Aucun créneau libre avant l'échéance")
    events = [Event(owner_id=user.id, title=t.title, start=s, end=e, kind="perso", slot_type="perso", subject=t.subject)
              for s, e in sessions]
    session.add_all(events)
    session.commit()
    for e in events:
        session.refresh(e)
    return events
