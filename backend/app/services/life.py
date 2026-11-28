"""Rythme de vie : récupération après les cours, soirée libre après une grosse journée, repas personnels.

`recovery_blocks` est pur (testé à part) ; `busy_with_life` = agenda occupé + ces blocs, utilisé par tous
les planificateurs (sessions de projet, révisions, travail perso).
"""
from datetime import datetime, time, timedelta
from typing import Optional

from sqlmodel import Session, or_, select

from app.models import Event, UserProfile, not_declined
from app.services.slots import Interval, merge_intervals


def recovery_blocks(courses: list[Interval], class_break_min: int = 0, heavy_day_h: float = 0) -> list[Interval]:
    """Pause de `class_break_min` après chaque cours ; soirée bloquée après une journée de cours ≥ `heavy_day_h` h."""
    out: list[Interval] = []
    if class_break_min > 0:
        out += [(e, e + timedelta(minutes=class_break_min)) for _, e in courses]
    if heavy_day_h > 0:
        by_day: dict = {}
        for s, e in courses:
            by_day.setdefault(s.date(), []).append((s, e))
        for d, items in by_day.items():
            hours = sum((e - s).total_seconds() for s, e in merge_intervals(items)) / 3600
            if hours >= heavy_day_h:
                out.append((max(e for _, e in items), datetime.combine(d + timedelta(days=1), time(4))))
    return out


def meals_of(profile: Optional[UserProfile]) -> Optional[tuple[time, time]]:
    """Heures de repas de la personne (None = horaires par défaut du moteur)."""
    if profile is None:
        return None
    try:
        lh, lm = map(int, (profile.lunch_time or "12:15").split(":"))
        dh, dm = map(int, (profile.dinner_time or "19:30").split(":"))
        return time(lh, lm), time(dh, dm)
    except ValueError:
        return None


def busy_with_life(session: Session, uid: int, start: datetime, end: datetime,
                   exclude_task_id: Optional[int] = None) -> list[Interval]:
    """Créneaux occupés (événements non refusés) + pauses après les cours + soirées libres des grosses journées."""
    q = select(Event).where(Event.owner_id == uid, Event.end > datetime.combine(start.date(), time(0)),
                            Event.start < end, not_declined())
    if exclude_task_id is not None:
        q = q.where(or_(Event.task_id.is_(None), Event.task_id != exclude_task_id))
    events = session.exec(q).all()
    busy = [(e.start, e.end) for e in events]
    p = session.get(UserProfile, uid)
    if p is not None and ((p.class_break or 0) > 0 or (p.heavy_day or 0) > 0):
        courses = [(e.start, e.end) for e in events if e.kind == "cours"]
        busy += recovery_blocks(courses, p.class_break or 0, p.heavy_day or 0)
    return busy
