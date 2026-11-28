"""Agenda sur le téléphone : lien d'abonnement .ics personnel (sessions de groupe, réunions, révisions, partiels).

Le lien contient un jeton secret (pas de connexion possible depuis une appli Calendrier) : le changer coupe l'ancien.
Les cours ne sont pas inclus : ils sont déjà dans l'emploi du temps du téléphone.
"""
import secrets
from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException, Response
from icalendar import Calendar
from icalendar import Event as IEvent
from sqlmodel import select

from app.deps import CurrentUser, SessionDep
from app.models import Event, Exam, User, not_declined
from app.schemas import CalendarLink

router = APIRouter(tags=["calendrier"])
EXPORTED = ("groupe", "reunion", "revision")


@router.get("/me/calendar-link", response_model=CalendarLink)
def calendar_link(session: SessionDep, user: CurrentUser):
    if not user.calendar_token:
        user.calendar_token = secrets.token_urlsafe(24)
        session.add(user)
        session.commit()
    return CalendarLink(token=user.calendar_token)


@router.post("/me/calendar-link/reset", response_model=CalendarLink)
def reset_calendar_link(session: SessionDep, user: CurrentUser):
    user.calendar_token = secrets.token_urlsafe(24)
    session.add(user)
    session.commit()
    return CalendarLink(token=user.calendar_token)


@router.get("/calendar/{token}.ics")
def calendar_feed(token: str, session: SessionDep):
    user = session.exec(select(User).where(User.calendar_token == token)).first() if len(token) >= 16 else None
    if user is None:
        raise HTTPException(404, "Lien d'agenda introuvable")
    now = datetime.now()
    cal = Calendar()
    cal.add("prodid", "-//Confluence//Agenda//FR")
    cal.add("version", "2.0")
    cal.add("x-wr-calname", "Confluence")
    cal.add("x-published-ttl", "PT1H")
    events = session.exec(select(Event).where(
        Event.owner_id == user.id, Event.slot_type.in_(EXPORTED), not_declined(),
        Event.end >= now - timedelta(days=30), Event.start <= now + timedelta(days=180))).all()
    for e in events:
        ev = IEvent()
        ev.add("uid", f"confluence-{e.id}")
        ev.add("summary", e.title)
        ev.add("dtstart", e.start)
        ev.add("dtend", e.end)
        ev.add("dtstamp", now)
        if e.location:
            ev.add("location", e.location)
        cal.add_component(ev)
    for x in session.exec(select(Exam).where(Exam.owner_id == user.id, Exam.date >= now - timedelta(days=30))).all():
        ev = IEvent()
        ev.add("uid", f"confluence-exam-{x.id}")
        ev.add("summary", f"Partiel — {x.subject}")
        ev.add("dtstart", x.date)
        ev.add("dtend", x.date + timedelta(hours=2))
        ev.add("dtstamp", now)
        cal.add_component(ev)
    return Response(cal.to_ical(), media_type="text/calendar; charset=utf-8",
                    headers={"Content-Disposition": 'inline; filename="confluence.ics"', "Cache-Control": "no-cache"})
