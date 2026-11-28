"""« Coup dur » : un membre est absent quelques jours -> redistribution équitable de ce qu'il ne peut plus faire.

Pour chaque tâche où il est, on simule ses sessions avec l'absence. S'il manque des heures :
- il peut encore en faire au moins la moitié -> « aide » : un co-équipier est ajouté (heures partagées) ;
- sinon -> « transfert » : la tâche passe à un autre membre.
Le membre choisi est celui qui peut placer le plus d'heures avant l'échéance (sous son plafond), puis le moins chargé.
"""
from datetime import date, datetime, timedelta

from app import clock as _clock

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep, group_members
from app.models import Notification, Project, ProjectAnswer, Task, TaskMember, User
from app.routers.projects import _get_project, place_for, schedule_task, task_people
from app.schemas import SetbackAction, SetbackIn, SetbackMember, SetbackOut
from app.services.activity import log_activity
from app.services.notify import dispatch
from app.deps import user_read

router = APIRouter(tags=["coup dur"])


def _hours(sessions) -> float:
    return sum((e - s).total_seconds() / 3600 for s, e in sessions)


def _remaining(t: Task) -> float:
    return max(0.0, t.est_hours - min(t.done_hours or 0.0, t.est_hours))


def _days(data: SetbackIn) -> set[date]:
    if data.end < data.start:
        raise HTTPException(422, "La fin de l'absence doit être après le début")
    if (data.end - data.start).days > 60:
        raise HTTPException(422, "Absence trop longue (60 jours maximum)")
    return {data.start + timedelta(days=i) for i in range((data.end - data.start).days + 1)}


def compute(session: Session, p: Project, user: User, absent: set[date]):
    """Plan de redistribution (déterministe, sans rien écrire) : (actions, charges avant/après, perdu, non placé)."""
    if p.status == "draft":
        raise HTTPException(409, "Le rétroplanning n'est pas encore généré")
    now = _clock.now().replace(second=0, microsecond=0)
    members = group_members(session, p.group_id)
    tasks = [t for t in session.exec(select(Task).where(Task.project_id == p.id).order_by(Task.due, Task.order))
             if t.status != "done" and t.due > now]
    people = {t.id: task_people(session, t) for t in tasks}
    load = {m.id: 0.0 for m in members}
    for t in tasks:
        for uid in people[t.id]:
            if uid in load:
                load[uid] += _remaining(t) / len(people[t.id])
    before = dict(load)
    actions, lost, unplaced = [], 0.0, 0.0
    for t in tasks:
        ppl = people[t.id]
        remaining = _remaining(t)
        if user.id not in ppl or remaining <= 0:
            continue
        share = remaining / len(ppl)
        start = max(t.start, now)
        can = _hours(place_for(session, t, p, user.id, share, start, absent))
        deficit = share - can
        if deficit < 0.25:
            continue
        lost += deficit
        candidates = [m for m in members if m.id not in ppl]
        if not candidates:
            unplaced += deficit
            continue
        kind = "help" if can >= share / 2 else "transfer"
        their = remaining / (len(ppl) + 1) if kind == "help" else share
        scored = [(min(their, _hours(place_for(session, t, p, c.id, their, start))), c) for c in candidates]
        cap, best = max(scored, key=lambda x: (round(x[0] * 4), -load[x[1].id], -x[1].id))
        unplaced += max(0.0, their - cap)
        if kind == "help":
            for uid in ppl:
                load[uid] -= share - their
            load[best.id] += their
        else:
            load[user.id] -= share
            load[best.id] += share
        actions.append((t, kind, best, their))
    return actions, before, load, lost, unplaced, members


def _out(actions, before, after, lost, unplaced, members) -> SetbackOut:
    return SetbackOut(
        lost_hours=round(lost, 2), unplaced_hours=round(unplaced, 2), feasible=unplaced < 0.25,
        actions=[SetbackAction(task_id=t.id, title=t.title, kind=k, to=user_read(u), hours=round(h, 2)) for t, k, u, h in actions],
        members=[SetbackMember(user=user_read(m), before=round(before[m.id], 2), after=round(after[m.id], 2)) for m in members],
    )


@router.post("/projects/{project_id}/setback/preview", response_model=SetbackOut)
def setback_preview(project_id: int, data: SetbackIn, session: SessionDep, user: CurrentUser):
    p = _get_project(session, project_id, user)
    return _out(*compute(session, p, user, _days(data)))


@router.post("/projects/{project_id}/setback/apply", response_model=SetbackOut)
def setback_apply(project_id: int, data: SetbackIn, session: SessionDep, user: CurrentUser):
    p = _get_project(session, project_id, user)
    absent = _days(data)
    result = compute(session, p, user, absent)
    actions = result[0]
    # 1. l'absence est retenue par le planificateur (questionnaire du projet)
    answer = session.get(ProjectAnswer, (p.id, user.id))
    if answer is None:
        answer = ProjectAnswer(project_id=p.id, user_id=user.id)
    answer.unavailable = sorted({*(answer.unavailable or []), *(d.isoformat() for d in absent)})
    session.add(answer)
    # 2. aides et transferts
    for t, kind, to, hours in actions:
        if kind == "help":
            session.add(TaskMember(task_id=t.id, user_id=to.id))
        elif t.assignee_id == user.id:
            t.assignee_id = to.id
            session.add(t)
        else:
            tm = session.get(TaskMember, (t.id, user.id))
            if tm:
                session.delete(tm)
            session.add(TaskMember(task_id=t.id, user_id=to.id))
        log_activity(session, p.id, to.id, "task_people", f"backup|{t.title}", t.id)
        session.add(Notification(user_id=to.id, kind="setback", actor_id=user.id, project_id=p.id, task_id=t.id,
                                 excerpt=f"{t.title} · {hours:g} h"))
    session.flush()
    # 3. tout le monde est replanifié
    for t in session.exec(select(Task).where(Task.project_id == p.id)).all():
        if t.status != "done":
            schedule_task(session, t, p)
    log_activity(session, p.id, user.id, "setback", f"{data.start:%d/%m}–{data.end:%d/%m}|{len(actions)}")
    session.commit()
    for t, kind, to, hours in actions:
        dispatch([to.id], f"{user.display_name} a un coup dur",
                 f"{p.title} · tu {'aides sur' if kind == 'help' else 'reprends'} « {t.title} » ({hours:g} h)",
                 f"/projets/{p.id}?tache={t.id}")
    return _out(*result)
