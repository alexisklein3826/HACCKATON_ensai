"""Rappels automatiques (push + mail + notification dans l'appli), sans jamais de doublon.

- tâche non terminée dont l'échéance tombe dans les 24 h -> chaque personne de la tâche
- rendu d'un projet dans les 24 h -> tous les membres du groupe
- réunion dans moins d'1 h (non refusée) -> le membre concerné
- examen demain (ou dans moins de 24 h) -> son propriétaire
"""
import asyncio
import logging
import os
from datetime import datetime, timedelta

from app import clock as _clock

from sqlmodel import Session, select

log = logging.getLogger("uvicorn.error")
INTERVAL = 10 * 60  # secondes


def _once(session: Session, key: str) -> bool:
    """True si ce rappel n'a jamais été envoyé (et le marque comme envoyé)."""
    from app.models import ReminderSent

    if session.get(ReminderSent, key):
        return False
    session.add(ReminderSent(key=key))
    return True


def run_reminders(session: Session, now: datetime | None = None) -> int:
    from app.deps import group_members
    from app.models import Event, Exam, Notification, Project, Task
    from app.routers.projects import task_people
    from app.services.notify import dispatch

    now = now or _clock.now()
    soon = now + timedelta(hours=24)
    sent: list[tuple[set[int], str, str, str]] = []  # (destinataires, titre push, texte, lien)

    def notify(uids: set[int], kind: str, excerpt: str, title: str, path: str, project_id=None, task_id=None):
        if not uids:
            return
        for uid in uids:
            session.add(Notification(user_id=uid, kind=kind, project_id=project_id, task_id=task_id, excerpt=excerpt[:200]))
        sent.append((uids, title, excerpt, path))

    projects = {p.id: p for p in session.exec(select(Project).where(Project.status == "active")).all()}
    # 1. tâches à rendre dans les 24 h
    if projects:
        for t in session.exec(select(Task).where(Task.project_id.in_(list(projects)), Task.status != "done",
                                                 Task.due > now, Task.due <= soon)).all():
            p = projects[t.project_id]
            uids = {u for u in task_people(session, t) if _once(session, f"task:{t.id}:{u}")}
            notify(uids, "reminder_task", f"{t.title} · {p.title}", "⏰ Tâche à rendre bientôt",
                   f"/projets/{p.id}?tache={t.id}", p.id, t.id)
    # 2. rendus de projet dans les 24 h
    for p in projects.values():
        if now < p.deadline <= soon:
            uids = {m.id for m in group_members(session, p.group_id) if _once(session, f"project:{p.id}:{m.id}")}
            notify(uids, "reminder_project", p.title, "⏰ Rendu du projet dans moins de 24 h", f"/projets/{p.id}", p.id)
    # 3. réunions dans moins d'1 h
    for e in session.exec(select(Event).where(Event.kind == "reunion", Event.start > now,
                                              Event.start <= now + timedelta(hours=1))).all():
        if getattr(e, "rsvp", None) == "declined" or not _once(session, f"meeting:{e.id}"):
            continue
        notify({e.owner_id}, "reminder_meeting", f"{e.title} · {e.start:%H:%M}", "⏰ Réunion dans moins d'1 h", "/agenda")
    # 4. examens dans les 24 h
    for x in session.exec(select(Exam).where(Exam.date > now, Exam.date <= soon)).all():
        if _once(session, f"exam:{x.id}"):
            notify({x.owner_id}, "reminder_exam", f"{x.subject} · {x.date:%d/%m %H:%M}", "⏰ Examen demain", "/travail")

    session.commit()
    for uids, title, body, path in sent:
        dispatch(uids, title, body, path, mail=True)
    return sum(len(u) for u, *_ in sent)


async def reminders_loop() -> None:
    """Tâche de fond : toutes les 10 min (désactivée avec GP_REMINDERS=0)."""
    if os.getenv("GP_REMINDERS", "1") == "0":
        return
    from app.db import engine

    def tick() -> int:
        with Session(engine) as session:
            return run_reminders(session)

    await asyncio.sleep(30)
    while True:
        try:
            n = await asyncio.to_thread(tick)
            if n:
                log.info("rappels envoyés : %s", n)
        except Exception as exc:  # noqa: BLE001 — la boucle ne doit jamais s'arrêter
            log.error("rappels : %s", exc)
        await asyncio.sleep(INTERVAL)
