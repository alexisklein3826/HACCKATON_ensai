"""Mode révisions : un examen → des sessions de révision espacées dans les créneaux libres."""
import math
from datetime import datetime, timedelta

from app import clock as _clock

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep
from app.models import Event, Exam, User, UserProfile, not_declined
from app.schemas import ExamIn, ExamOut, ExamPatch
from app.services.planner import plan_revisions
from app.services.prefs import awake, chrono_rank, preferred, prefs_of

router = APIRouter(prefix="/exams", tags=["révisions"])

DEFAULT_HOURS = {1: 4.0, 2: 8.0, 3: 12.0}  # facile / moyen / difficile


def _uid(exam: Exam) -> str:
    return f"exam-{exam.id}"


def _own(session: Session, exam_id: int, user: User) -> Exam:
    e = session.get(Exam, exam_id)
    if e is None or e.owner_id != user.id:
        raise HTTPException(404, "Examen introuvable")
    return e


def _sessions(session: Session, exam: Exam) -> list[Event]:
    return list(session.exec(select(Event).where(Event.owner_id == exam.owner_id, Event.uid == _uid(exam))
                             .order_by(Event.start)))


def _hours(events: list[Event]) -> float:
    return sum((e.end - e.start).total_seconds() / 3600 for e in events)


def schedule_exam(session: Session, exam: Exam) -> None:
    """(Re)pose les sessions futures : heures restantes = prévues − déjà révisées."""
    now = _clock.now().replace(second=0, microsecond=0)
    events = _sessions(session, exam)
    for e in events:
        if e.start >= now:
            session.delete(e)
    session.flush()
    remaining = exam.prep_hours - _hours([e for e in events if e.start < now])
    if remaining <= 0 or exam.date <= now:
        return
    from app.services.life import busy_with_life, meals_of

    busy = busy_with_life(session, exam.owner_id, now, exam.date)
    profile = session.get(UserProfile, exam.owner_id)
    prefs = prefs_of(profile)
    for s, e in plan_revisions(
        remaining, now, exam.date, busy,
        allowed=(lambda d: [awake(prefs, d)]) if prefs.has_profile else None,
        preferred=(lambda d: preferred(prefs, d)) if prefs.has_profile else None,
        rank=lambda dt: chrono_rank(prefs, dt), meals=meals_of(profile),
    ):
        session.add(Event(owner_id=exam.owner_id, title=f"Révisions · {exam.subject}", start=s, end=e, kind="perso",
                          slot_type="revision", subject=exam.subject, uid=_uid(exam)))


def exam_out(session: Session, exam: Exam) -> ExamOut:
    now = _clock.now()
    events = _sessions(session, exam)
    upcoming = [e for e in events if e.start >= now]
    return ExamOut(
        id=exam.id, subject=exam.subject, title=exam.title, date=exam.date, difficulty=exam.difficulty,
        prep_hours=exam.prep_hours, planned_hours=round(_hours(events), 2),
        done_hours=round(_hours([e for e in events if e.end <= now]), 2),
        days_left=max(0, math.ceil((exam.date - now).total_seconds() / 86400)),
        sessions=len(events), next_session=upcoming[0].start if upcoming else None,
    )


@router.get("", response_model=list[ExamOut])
def list_exams(session: SessionDep, user: CurrentUser):
    exams = session.exec(select(Exam).where(Exam.owner_id == user.id, Exam.date > _clock.now() - timedelta(days=1))
                         .order_by(Exam.date)).all()
    return [exam_out(session, e) for e in exams]


@router.post("", response_model=ExamOut, status_code=201)
def create_exam(data: ExamIn, session: SessionDep, user: CurrentUser):
    if data.date <= _clock.now():
        raise HTTPException(422, "La date de l'examen doit être dans le futur")
    exam = Exam(owner_id=user.id, subject=data.subject.strip(), title=(data.title or "").strip(), date=data.date,
                difficulty=data.difficulty, prep_hours=data.prep_hours or DEFAULT_HOURS[data.difficulty])
    session.add(exam)
    session.flush()
    schedule_exam(session, exam)
    session.commit()
    session.refresh(exam)
    return exam_out(session, exam)


@router.patch("/{exam_id}", response_model=ExamOut)
def update_exam(exam_id: int, data: ExamPatch, session: SessionDep, user: CurrentUser):
    """Changer les heures de révision voulues (ou la date / la difficulté) : les séances futures sont replanifiées."""
    exam = _own(session, exam_id, user)
    changes = data.model_dump(exclude_unset=True, exclude_none=True)
    if "date" in changes and changes["date"] <= _clock.now():
        raise HTTPException(422, "La date de l'examen doit être dans le futur")
    for k, v in changes.items():
        setattr(exam, k, v)
    session.add(exam)
    schedule_exam(session, exam)
    session.commit()
    return exam_out(session, exam)


@router.post("/{exam_id}/reschedule", response_model=ExamOut)
def reschedule_exam(exam_id: int, session: SessionDep, user: CurrentUser):
    exam = _own(session, exam_id, user)
    schedule_exam(session, exam)
    session.commit()
    return exam_out(session, exam)


@router.delete("/{exam_id}", status_code=204)
def delete_exam(exam_id: int, session: SessionDep, user: CurrentUser):
    exam = _own(session, exam_id, user)
    now = _clock.now()
    for e in _sessions(session, exam):
        if e.start >= now:  # on garde l'historique des révisions passées
            session.delete(e)
    session.delete(exam)
    session.commit()
