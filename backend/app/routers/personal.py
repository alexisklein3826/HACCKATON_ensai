from datetime import datetime

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep
from app.models import PersonalTask
from app.schemas import FocusIn, PersonalTaskIn, PersonalTaskRead, PersonalTaskUpdate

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
