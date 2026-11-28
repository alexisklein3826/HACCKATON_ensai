from datetime import datetime
from typing import Optional

from fastapi import APIRouter, File, HTTPException, UploadFile
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep
from app.models import Event, User
from app.schemas import Attendee, EventIn, EventRead, EventUpdate, ImportResult, RsvpIn
from app.services.ics import INFO_COLOR, PALETTE, classify, parse_ics

router = APIRouter(prefix="/events", tags=["agenda"])

MAX_ICS_BYTES = 5 * 1024 * 1024
# type de créneau -> kind historique (utilisé par les créneaux communs, le tableau de bord…)
SLOT_TO_KIND = {"cm": "cours", "td": "cours", "tp": "cours", "perso": "perso", "sport": "perso", "revision": "perso", "groupe": "tache",
                "reunion": "reunion", "autre": "perso"}
KIND_TO_SLOT = {"cours": "td", "perso": "perso", "tache": "groupe", "reunion": "reunion"}


def subject_colors(session: Session, user_id: int) -> dict[str, str]:
    rows = session.exec(select(Event.subject, Event.color).where(
        Event.owner_id == user_id, Event.subject.is_not(None), Event.color.is_not(None))).all()
    return {s: c for s, c in rows}


def assign_colors(session: Session, user_id: int) -> None:
    """Donne une couleur stable à chaque matière sans couleur. Coloration de graphe : deux matières
    qui ont cours la même semaine n'ont jamais la même couleur (la plus fréquente choisit d'abord)."""
    colors = subject_colors(session, user_id)
    rows = session.exec(select(Event).where(Event.owner_id == user_id, Event.subject.is_not(None),
                                            Event.slot_type != "autre")).all()
    weeks: dict[str, set] = {}
    for ev in rows:
        weeks.setdefault(ev.subject, set()).add(ev.start.isocalendar()[:2])
    todo = [ev for ev in rows if ev.color is None]
    usage: dict[str, int] = {}
    for c in colors.values():
        usage[c] = usage.get(c, 0) + 1
    for subj in sorted({ev.subject for ev in todo} - set(colors), key=lambda s: -len(weeks[s])):
        taken = {colors[o] for o in colors if weeks.get(o, set()) & weeks[subj]}
        options = [c for c in PALETTE if c not in taken] or PALETTE
        colors[subj] = min(options, key=lambda c: usage.get(c, 0))  # répartit aussi les couleurs
        usage[colors[subj]] = usage.get(colors[subj], 0) + 1
    for ev in session.exec(select(Event).where(Event.owner_id == user_id, Event.subject.is_not(None),
                                               Event.color.is_(None))).all():
        ev.color = INFO_COLOR if ev.slot_type == "autre" else colors[ev.subject]
        session.add(ev)


def import_ics_for_user(session: Session, user_id: int, data: bytes) -> ImportResult:
    """Importe un .ics dans l'agenda d'un utilisateur, dédoublonné par UID ; déduit matière,
    type (CM/TD/TP…) et couleur. Réutilisé par seed.py."""
    parsed = parse_ics(data)
    existing = set(session.exec(select(Event.uid).where(Event.owner_id == user_id, Event.uid.is_not(None))))
    imported = skipped = 0
    for e in parsed:
        if e["uid"] in existing:
            skipped += 1
            continue
        subject, slot = classify(e["title"], e["location"])
        session.add(Event(owner_id=user_id, kind=SLOT_TO_KIND[slot], subject=subject, slot_type=slot, **e))
        existing.add(e["uid"])
        imported += 1
    session.flush()
    assign_colors(session, user_id)
    session.commit()
    return ImportResult(imported=imported, skipped=skipped)


def backfill_events(session: Session) -> None:
    """Classe les événements créés avant l'ajout matière/type/couleur (bases existantes)."""
    # Les règles de classement évoluent (sport séparé, salle 013 = CM…) : on reclasse les cours
    # importés d'un .ics (uid présent, hors réunions/seed) ; les créneaux saisis à la main ne bougent pas.
    imported = session.exec(select(Event).where(
        Event.uid.is_not(None), Event.slot_type.in_(["cm", "td", "tp", "perso", "sport", "groupe", "autre"]),
        Event.task_id.is_(None), Event.group_id.is_(None),
        # créneaux créés par l'appli (activités, séances perso, révisions, démo) : jamais reclassés
        *[Event.uid.not_like(f"{prefix}-%") for prefix in ("routine", "perso", "exam", "edt", "seed", "meeting")])).all()
    for ev in imported:
        slot = classify(ev.title, ev.location)[1]
        if slot != ev.slot_type:
            ev.slot_type, ev.kind = slot, SLOT_TO_KIND[slot]
            session.add(ev)
    session.commit()
    old = session.exec(select(Event).where(Event.slot_type.is_(None))).all()
    if not old:
        return
    for ev in old:
        if ev.kind == "cours":
            ev.subject, ev.slot_type = classify(ev.title, ev.location)
        else:
            ev.slot_type = KIND_TO_SLOT.get(ev.kind, "perso")
        session.add(ev)
    session.flush()
    for uid in {ev.owner_id for ev in old}:
        assign_colors(session, uid)
    session.commit()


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
    if ev.slot_type:
        ev.kind = SLOT_TO_KIND[ev.slot_type]
    else:
        ev.slot_type = KIND_TO_SLOT.get(ev.kind, "perso")
    if ev.subject:
        ev.subject = ev.subject.strip()
        if not ev.color:  # même couleur que les autres événements de cette matière
            ev.color = subject_colors(session, user.id).get(ev.subject)
    session.add(ev)
    session.commit()
    session.refresh(ev)
    return ev


@router.patch("/{event_id}", response_model=EventRead)
def update_event(event_id: int, data: EventUpdate, session: SessionDep, user: CurrentUser):
    ev = _own_event(session, event_id, user.id)
    changes = data.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(ev, k, v)
    if changes.get("slot_type"):
        ev.kind = SLOT_TO_KIND[ev.slot_type]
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


@router.post("/{event_id}/rsvp", response_model=EventRead)
def rsvp_event(event_id: int, data: RsvpIn, session: SessionDep, user: CurrentUser):
    """Accepter / refuser une réunion de groupe (sa propre copie de l'événement)."""
    ev = _own_event(session, event_id, user.id)
    if ev.kind != "reunion" or not ev.uid:
        raise HTTPException(422, "Seules les réunions de groupe acceptent une réponse")
    ev.rsvp = data.status
    session.add(ev)
    session.commit()
    session.refresh(ev)
    return ev


@router.get("/{event_id}/attendees", response_model=list[Attendee])
def meeting_attendees(event_id: int, session: SessionDep, user: CurrentUser):
    """Réponses de chaque membre invité à la même réunion."""
    ev = _own_event(session, event_id, user.id)
    if not ev.uid or ev.kind != "reunion":
        return []
    rows = session.exec(select(Event, User).join(User, User.id == Event.owner_id)
                        .where(Event.uid == ev.uid, Event.kind == "reunion")).all()
    return [Attendee(user_id=u.id, display_name=u.display_name, color=u.color, rsvp=e.rsvp) for e, u in rows]


@router.post("/import-ics", response_model=ImportResult)
async def import_ics(session: SessionDep, user: CurrentUser, file: UploadFile = File(...)):
    data = await file.read(MAX_ICS_BYTES + 1)
    if len(data) > MAX_ICS_BYTES:
        raise HTTPException(413, "Fichier trop volumineux (5 Mo max)")
    try:
        return import_ics_for_user(session, user.id, data)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
