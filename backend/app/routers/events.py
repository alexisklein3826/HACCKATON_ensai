from datetime import datetime
from typing import Optional

from fastapi import APIRouter, File, HTTPException, UploadFile
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep
from app.models import Event
from app.schemas import EventIn, EventRead, EventUpdate, ImportResult
from app.services.ics import parse_ics

router = APIRouter(prefix="/events", tags=["agenda"])

MAX_ICS_BYTES = 5 * 1024 * 1024


def import_ics_for_user(session: Session, user_id: int, data: bytes) -> ImportResult:
    """Importe un .ics dans l'agenda d'un utilisateur (kind=cours), dédoublonné par UID.
    Réutilisé par seed.py."""
    parsed = parse_ics(data)
    existing = set(session.exec(select(Event.uid).where(Event.owner_id == user_id, Event.uid.is_not(None))))
    imported = skipped = 0
    for e in parsed:
        if e["uid"] in existing:
            skipped += 1
            continue
        session.add(Event(owner_id=user_id, kind="cours", **e))
        existing.add(e["uid"])
        imported += 1
    session.commit()
    return ImportResult(imported=imported, skipped=skipped)


def _own_event(session: Session, event_id: int, user_id: int) -> Event:
    ev = session.get(Event, event_id)
    if ev is None or ev.owner_id != user_id:
        raise HTTPException(404, "Événement introuvable")
    return ev


@router.get("", response_model=list[EventRead])
def list_events(
    session: SessionDep,
    user: CurrentUser,
    start: Optional[datetime] = None,
    end: Optional[datetime] = None,
):
    q = select(Event).where(Event.owner_id == user.id)
    if start:
        q = q.where(Event.end > start)
    if end:
        q = q.where(Event.start < end)
    return session.exec(q.order_by(Event.start)).all()


@router.post("", response_model=EventRead, status_code=201)
def create_event(data: EventIn, session: SessionDep, user: CurrentUser):
    ev = Event(owner_id=user.id, **data.model_dump())
    session.add(ev)
    session.commit()
    session.refresh(ev)
    return ev


@router.patch("/{event_id}", response_model=EventRead)
def update_event(event_id: int, data: EventUpdate, session: SessionDep, user: CurrentUser):
    ev = _own_event(session, event_id, user.id)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(ev, k, v)
    if ev.end <= ev.start:
        raise HTTPException(422, "end doit être après start")
    session.add(ev)
    session.commit()
    session.refresh(ev)
    return ev


@router.delete("/{event_id}", status_code=204)
def delete_event(event_id: int, session: SessionDep, user: CurrentUser):
    session.delete(_own_event(session, event_id, user.id))
    session.commit()


@router.post("/import-ics", response_model=ImportResult)
async def import_ics(session: SessionDep, user: CurrentUser, file: UploadFile = File(...)):
    data = await file.read(MAX_ICS_BYTES + 1)
    if len(data) > MAX_ICS_BYTES:
        raise HTTPException(413, "Fichier trop volumineux (5 Mo max)")
    try:
        return import_ics_for_user(session, user.id, data)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
