"""Rythme de vie : activités récurrentes, repas et récupération, bilan de la semaine."""
from datetime import date, datetime, time, timedelta

from app import clock as _clock
from typing import Optional

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep
from app.models import Event, Routine, UserProfile, not_declined
from app.schemas import AlertOut, LifeSettings, RoutineIn, RoutineOut, WeekDay, WeekOut
from app.services.prefs import awake, prefs_of

router = APIRouter(tags=["rythme de vie"])
WEEKS = 16
WORK = {"groupe", "revision", "reunion"}


def _hm(s: str) -> time:
    h, m = map(int, s.split(":"))
    return time(h, m)


def materialize(session: Session, r: Routine, since: Optional[date] = None) -> int:
    """(Re)pose l'activité dans l'agenda de `since` (défaut : aujourd'hui) à +16 semaines."""
    since = since or _clock.today()
    for e in session.exec(select(Event).where(Event.owner_id == r.owner_id, Event.uid == f"routine-{r.id}",
                                              Event.start >= datetime.combine(since, time(0)))):
        session.delete(e)
    n = 0
    for i in range(WEEKS * 7):
        d = since + timedelta(days=i)
        if d.weekday() not in r.days:
            continue
        st, en = datetime.combine(d, _hm(r.start)), datetime.combine(d, _hm(r.end))
        if en <= st:
            en += timedelta(days=1)  # finit après minuit
        session.add(Event(owner_id=r.owner_id, title=r.title, start=st, end=en, kind="perso",
                          slot_type="sport" if r.kind == "sport" else "perso", uid=f"routine-{r.id}"))
        n += 1
    return n


def _own(session: Session, rid: int, uid: int) -> Routine:
    r = session.get(Routine, rid)
    if r is None or r.owner_id != uid:
        raise HTTPException(404, "Activité introuvable")
    return r


def _check(data: RoutineIn) -> None:
    if any(d < 0 or d > 6 for d in data.days):
        raise HTTPException(422, "Jour invalide")
    if data.start == data.end:
        raise HTTPException(422, "L'activité doit durer au moins quelques minutes")


@router.get("/routines", response_model=list[RoutineOut])
def list_routines(session: SessionDep, user: CurrentUser):
    return session.exec(select(Routine).where(Routine.owner_id == user.id).order_by(Routine.id)).all()


@router.post("/routines", response_model=RoutineOut, status_code=201)
def create_routine(data: RoutineIn, session: SessionDep, user: CurrentUser):
    _check(data)
    r = Routine(owner_id=user.id, **{**data.model_dump(), "days": sorted(set(data.days))})
    session.add(r)
    session.flush()
    materialize(session, r)
    session.commit()
    session.refresh(r)
    return r


@router.patch("/routines/{routine_id}", response_model=RoutineOut)
def update_routine(routine_id: int, data: RoutineIn, session: SessionDep, user: CurrentUser):
    _check(data)
    r = _own(session, routine_id, user.id)
    for k, v in {**data.model_dump(), "days": sorted(set(data.days))}.items():
        setattr(r, k, v)
    session.add(r)
    materialize(session, r)
    session.commit()
    session.refresh(r)
    return r


@router.delete("/routines/{routine_id}", status_code=204)
def delete_routine(routine_id: int, session: SessionDep, user: CurrentUser):
    r = _own(session, routine_id, user.id)
    for e in session.exec(select(Event).where(Event.owner_id == user.id, Event.uid == f"routine-{r.id}",
                                              Event.start >= _clock.now())):
        session.delete(e)
    session.delete(r)
    session.commit()


@router.get("/me/life", response_model=LifeSettings)
def get_life(session: SessionDep, user: CurrentUser):
    p = session.get(UserProfile, user.id)
    return LifeSettings() if p is None else LifeSettings(lunch_time=p.lunch_time, dinner_time=p.dinner_time,
                                                         class_break=p.class_break or 0, heavy_day=p.heavy_day or 0)


@router.patch("/me/life", response_model=LifeSettings)
def set_life(data: LifeSettings, session: SessionDep, user: CurrentUser):
    p = session.get(UserProfile, user.id) or UserProfile(user_id=user.id)
    for k, v in data.model_dump().items():
        setattr(p, k, v)
    session.add(p)
    session.commit()
    return data


def _hours(a: datetime, b: datetime) -> float:
    return max(0.0, (b - a).total_seconds() / 3600)


@router.get("/me/week", response_model=WeekOut)
def my_week(session: SessionDep, user: CurrentUser, start: Optional[date] = None):
    """Bilan de la semaine (lundi → dimanche) : cours, travail, activités, temps libre, sommeil, alertes."""
    monday = (start or _clock.today())
    monday -= timedelta(days=monday.weekday())
    lo, hi = datetime.combine(monday, time(0)), datetime.combine(monday + timedelta(days=7), time(0))
    events = session.exec(select(Event).where(Event.owner_id == user.id, Event.end > lo, Event.start < hi, not_declined())).all()
    prefs = prefs_of(session.get(UserProfile, user.id))
    days: list[WeekDay] = []
    late_total = 0
    for i in range(7):
        d = monday + timedelta(days=i)
        mine = [e for e in events if e.start.date() == d and e.slot_type != "autre"]
        classes = sum(_hours(e.start, e.end) for e in mine if e.kind == "cours")
        work = sum(_hours(e.start, e.end) for e in mine if e.slot_type in WORK or (e.uid or "").startswith(("perso-", "exam-")))
        activities = sum(_hours(e.start, e.end) for e in mine if e.slot_type == "sport" or (e.uid or "").startswith("routine-"))
        a0, a1 = awake(prefs, d)
        limit = min(datetime.combine(d, time(22)), a1)
        late = sum(1 for e in mine if (e.slot_type in WORK or (e.uid or "").startswith(("perso-", "exam-"))) and e.end > limit)
        late_total += late
        # sommeil prévu : coucher du jour d -> réveil du lendemain (marges d'awake() retirées)
        bed = a1 + timedelta(hours=1)
        wake = awake(prefs, d + timedelta(days=1))[0] - timedelta(hours=1)
        free = max(0.0, _hours(a0, a1) - classes - work - activities)
        days.append(WeekDay(date=d, classes=round(classes, 2), work=round(work, 2), activities=round(activities, 2),
                            free=round(free, 2), sleep=round(_hours(bed, wake), 2), late=late))
    alerts: list[AlertOut] = []
    if late_total:
        alerts.append(AlertOut(code="late", params={"count": late_total}))
    for x in days:
        if x.classes + x.work > 10:
            alerts.append(AlertOut(code="overloaded", params={"date": x.date.isoformat(), "hours": round(x.classes + x.work, 1)}))
    if all(x.work > 0 for x in days):
        alerts.append(AlertOut(code="no_rest", params={}))
    sleep_avg = round(sum(x.sleep for x in days) / 7, 2)
    if sleep_avg < 7:
        alerts.append(AlertOut(code="short_sleep", params={"hours": sleep_avg}))
    return WeekOut(days=days, classes=round(sum(x.classes for x in days), 2), work=round(sum(x.work for x in days), 2),
                   activities=round(sum(x.activities for x in days), 2), free=round(sum(x.free for x in days), 2),
                   sleep_avg=sleep_avg, alerts=alerts)
