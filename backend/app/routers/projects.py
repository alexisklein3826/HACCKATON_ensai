from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, or_, select

from app.deps import CurrentUser, SessionDep, group_members, is_owner, require_member
from app.models import (Event, Poll, PollOption, PollVote, Project, ProjectAnswer, Task, TaskComment, TaskMember, User,
                        UserProfile, not_declined)
from app.routers.profiles import blocked_days, compute_charter, member_contexts, require_ready
from app.schemas import (AlertOut, AssignIn, AssignOut, ProjectPlanIn, HealthOut, MemberHealth, MemberLoad, ProjectCreate, ProjectRead, ProjectType, SuggestedTask, TaskRead, TaskUpdate)
from app.services.activity import log_activity
from app.services.planner import assign_tasks, compute_load, place_sessions, plan_project, suggest_tasks
from app.services.prefs import awake, chrono_rank, preferred, prefs_of

router = APIRouter(tags=["projets"])


def project_read(session: Session, p: Project) -> ProjectRead:
    tasks = session.exec(select(Task).where(Task.project_id == p.id).order_by(Task.order)).all()
    return ProjectRead(**p.model_dump(), tasks=[task_read(session, t) for t in tasks])


def _get_project(session: Session, project_id: int, user: User) -> Project:
    p = session.get(Project, project_id)
    if p is None:
        raise HTTPException(404, "Projet introuvable")
    require_member(session, p.group_id, user)
    return p


def task_people(session: Session, task: Task) -> list[int]:
    """Responsable + co-équipiers d'une tâche (sans doublon)."""
    ids = [task.assignee_id] if task.assignee_id else []
    for tm in session.exec(select(TaskMember).where(TaskMember.task_id == task.id)).all():
        if tm.user_id not in ids:
            ids.append(tm.user_id)
    return ids


def add_members(session: Session, task: Task, user_ids: list[int]) -> None:
    for uid in dict.fromkeys(user_ids):
        if uid != task.assignee_id and session.get(TaskMember, (task.id, uid)) is None:
            session.add(TaskMember(task_id=task.id, user_id=uid))
    session.flush()


def hours_done(t: Task) -> float:
    """Heures faites : toute la tâche si terminée, sinon l'avancement déclaré."""
    return t.est_hours if t.status == "done" else min(t.done_hours or 0.0, t.est_hours)


def task_read(session: Session, t: Task) -> TaskRead:
    members = [tm.user_id for tm in session.exec(select(TaskMember).where(TaskMember.task_id == t.id)).all()
               if tm.user_id != t.assignee_id]
    n = len(session.exec(select(TaskComment.id).where(TaskComment.task_id == t.id)).all())
    return TaskRead(**t.model_dump(), members=members, comments_count=n)


def place_for(session: Session, task: Task, project: Project, uid: int, hours: float, start: datetime,
              extra_blocked: set[date] = frozenset()) -> list[tuple[datetime, datetime]]:
    """Sessions qu'on PEUT poser pour `uid` sur cette tâche (sans rien écrire) : agenda occupé (hors sessions de
    la tâche elle-même), sommeil, créneaux préférés, chronotype, absences (+ `extra_blocked`), plafond hebdo."""
    busy = [(e.start, e.end) for e in session.exec(
        select(Event).where(Event.owner_id == uid, Event.end > start, Event.start < task.due, not_declined(),
                            or_(Event.task_id.is_(None), Event.task_id != task.id)))]
    prefs = prefs_of(session.get(UserProfile, uid))
    answer = session.get(ProjectAnswer, (project.id, uid))
    week_hours: dict = {}
    for ev in session.exec(select(Event).join(Task, Event.task_id == Task.id).where(
            Task.project_id == project.id, Event.owner_id == uid, Event.task_id != task.id)):
        wk = ev.start.isocalendar()[:2]
        week_hours[wk] = week_hours.get(wk, 0.0) + (ev.end - ev.start).total_seconds() / 3600
    return place_sessions(
        hours, start, task.due, busy,
        allowed=(lambda d, p=prefs: [awake(p, d)]) if prefs.has_profile else None,
        preferred=(lambda d, p=prefs: preferred(p, d)) if prefs.has_profile else None,
        blocked=blocked_days(answer) | set(extra_blocked), weekly_cap=answer.max_hours_week if answer else None,
        week_hours=week_hours, rank=lambda dt, p=prefs: chrono_rank(p, dt),
    )


def schedule_task(session: Session, task: Task, project: Project) -> None:
    """(Re)pose les sessions de travail d'une tâche dans l'agenda de son assigné."""
    for ev in session.exec(select(Event).where(Event.task_id == task.id)):
        session.delete(ev)
    session.flush()
    if task.status == "done" or project.status == "draft":
        return
    people = task_people(session, task)
    if not people:
        return
    start = max(task.start, datetime.now().replace(second=0, microsecond=0))
    if task.due <= start:
        return
    remaining = task.est_hours - min(task.done_hours or 0.0, task.est_hours)
    if remaining <= 0:
        return
    share = remaining / len(people)  # tâche à plusieurs : les heures restantes sont partagées
    for uid in people:
        for s, e in place_for(session, task, project, uid, share, start):
            session.add(Event(owner_id=uid, title=f"{task.title} · {project.title}", start=s, end=e,
                              kind="tache", slot_type="groupe", subject=project.title, group_id=project.group_id, task_id=task.id))


@router.get("/groups/{group_id}/projects", response_model=list[ProjectRead])
def list_projects(group_id: int, session: SessionDep, user: CurrentUser):
    require_member(session, group_id, user)
    projects = session.exec(select(Project).where(Project.group_id == group_id).order_by(Project.deadline)).all()
    return [project_read(session, p) for p in projects]


@router.post("/groups/{group_id}/projects", response_model=ProjectRead, status_code=201)
def create_project(group_id: int, data: ProjectCreate, session: SessionDep, user: CurrentUser):
    """Valide le planning : crée le projet, ses tâches, et pose les sessions dans les agendas."""
    require_member(session, group_id, user)
    member_ids = {m.id for m in group_members(session, group_id)}
    if data.status == "active" and len(member_ids) > 1:
        raise HTTPException(409, "Tout le groupe doit d'abord répondre aux questionnaires")
    if data.status == "active" and not data.tasks:
        raise HTTPException(422, "Ajoutez au moins une tâche")
    if any((t.assignee_id is not None and t.assignee_id not in member_ids)
           or any(x not in member_ids for x in t.members) for t in data.tasks):
        raise HTTPException(422, "Une tâche est assignée à un non-membre du groupe")
    project = Project(group_id=group_id, title=data.title, deadline=data.deadline, type=data.type,
                      status=data.status, created_by=user.id)
    session.add(project)
    session.flush()
    now = datetime.now().replace(second=0, microsecond=0)
    drafts = [t.model_dump(exclude={"order"}) for t in data.tasks]
    if data.status == "active":  # responsables manquants : répartition selon les profils
        members = group_members(session, group_id)
        drafts = assign_tasks(drafts, member_contexts(session, None, members), now, data.deadline, 1)
    else:  # brouillon : seulement les dates, la répartition attend le questionnaire
        drafts = assign_tasks(drafts, [], now, data.deadline, 0)
    for i, t in enumerate(drafts):
        task = Task(project_id=project.id, title=t["title"], phase=t.get("phase") or "", skill=t.get("skill"),
                    est_hours=t["est_hours"], assignee_id=t.get("assignee_id"), start=t["start"], due=t["due"], order=i)
        session.add(task)
        session.flush()
        add_members(session, task, t.get("members") or [])
        schedule_task(session, task, project)
    log_activity(session, project.id, user.id, "project_created", project.title)
    session.commit()
    session.refresh(project)
    return project_read(session, project)


@router.get("/projects/{project_id}", response_model=ProjectRead)
def get_project(project_id: int, session: SessionDep, user: CurrentUser):
    return project_read(session, _get_project(session, project_id, user))


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: int, session: SessionDep, user: CurrentUser):
    p = _get_project(session, project_id, user)
    if p.created_by != user.id and not is_owner(session, p.group_id, user.id):
        raise HTTPException(403, "Seuls le créateur du projet et le propriétaire du groupe peuvent le supprimer")
    purge_project(session, p)
    session.commit()


def purge_project(session: Session, p: Project) -> None:
    """Supprime un projet et tout ce qui en dépend (sans commit)."""
    for t in session.exec(select(Task).where(Task.project_id == p.id)).all():
        for ev in session.exec(select(Event).where(Event.task_id == t.id)):
            session.delete(ev)
        session.delete(t)
    for a in session.exec(select(ProjectAnswer).where(ProjectAnswer.project_id == p.id)).all():
        session.delete(a)  # réponses au questionnaire du projet
    from app.routers.chat import purge_project_chat  # discussion du projet (salons, messages, notifications)
    from app.routers.collab import purge_project_collab  # commentaires, co-équipiers, sondages
    purge_project_collab(session, p.id)
    purge_project_chat(session, p.id)
    session.flush()
    session.delete(p)


@router.patch("/tasks/{task_id}", response_model=TaskRead)
def update_task(task_id: int, data: TaskUpdate, session: SessionDep, user: CurrentUser):
    task = session.get(Task, task_id)
    if task is None:
        raise HTTPException(404, "Tâche introuvable")
    project = _get_project(session, task.project_id, user)
    changes = data.model_dump(exclude_unset=True)
    if "assignee_id" in changes and changes["assignee_id"] is not None:
        if changes["assignee_id"] not in {m.id for m in group_members(session, project.group_id)}:
            raise HTTPException(422, "Assigné hors du groupe")
    if "status" in changes and changes["status"] != task.status:
        log_activity(session, project.id, user.id, "task_status", f"{changes['status']}|{task.title}", task.id)
    if "done_hours" in changes:
        changes["done_hours"] = round(min(changes["done_hours"] or 0.0, task.est_hours) * 4) / 4  # au quart d'heure
        if changes["done_hours"] == (task.done_hours or 0.0):
            changes.pop("done_hours")
        else:
            log_activity(session, project.id, user.id, "task_progress",
                         f"{changes['done_hours']:g}/{task.est_hours:g}|{task.title}", task.id)
            if changes["done_hours"] > 0 and task.status == "todo" and "status" not in changes:
                changes["status"] = "doing"  # on a commencé
    reschedule = ("assignee_id" in changes and changes["assignee_id"] != task.assignee_id) or "done_hours" in changes or (
        "status" in changes and (changes["status"] == "done") != (task.status == "done"))
    for k, v in changes.items():
        setattr(task, k, v)
    if "title" in changes:
        for ev in session.exec(select(Event).where(Event.task_id == task.id)):
            ev.title = f"{task.title} · {project.title}"
    if reschedule:
        schedule_task(session, task, project)
    session.add(task)
    session.commit()
    session.refresh(task)
    return task_read(session, task)


@router.get("/projects/{project_id}/health", response_model=HealthOut)
def project_health(project_id: int, session: SessionDep, user: CurrentUser):
    """Météo du projet : avancement réel vs théorique + équité de la répartition."""
    p = _get_project(session, project_id, user)
    tasks = session.exec(select(Task).where(Task.project_id == p.id)).all()
    members = group_members(session, p.group_id)
    now = datetime.now()
    total = sum(t.est_hours for t in tasks) or 1.0
    def progress_h(t: Task) -> float:  # heures déclarées ; « en cours » sans avancement déclaré = moitié
        return hours_done(t) if t.status == "done" or t.done_hours else (t.est_hours * 0.5 if t.status == "doing" else 0.0)

    progress = sum(progress_h(t) for t in tasks) / total

    def frac(t: Task) -> float:
        span = (t.due - t.start).total_seconds()
        return 1.0 if span <= 0 else min(1.0, max(0.0, (now - t.start).total_seconds() / span))

    expected = sum(t.est_hours * frac(t) for t in tasks) / total
    gap = progress - expected
    weather = "soleil" if gap >= -0.05 else "nuageux" if gap >= -0.2 else "pluie"

    stats = []
    for m in members:
        mine = [t for t in tasks if m.id in task_people(session, t)]
        stats.append(MemberHealth(
            user_id=m.id, display_name=m.display_name, color=m.color,
            hours_assigned=sum(t.est_hours / len(task_people(session, t)) for t in mine),
            hours_done=sum(hours_done(t) / len(task_people(session, t)) for t in mine),
        ))

    alerts = []
    late = [t for t in tasks if t.status != "done" and t.due < now]
    if late:
        alerts.append(AlertOut(code="late", params={"count": len(late), "titles": ", ".join(t.title for t in late[:3])}))
    unassigned = [t for t in tasks if t.assignee_id is None]
    if unassigned:
        alerts.append(AlertOut(code="unassigned", params={"count": len(unassigned)}))
    if len(stats) >= 2:
        loads = [s.hours_assigned for s in stats]
        avg = sum(loads) / len(loads)
        for s in stats:
            if avg and s.hours_assigned > 1.4 * avg:
                alerts.append(AlertOut(code="overloaded", params={"name": s.display_name, "hours": s.hours_assigned, "avg": round(avg, 1)}))
            elif avg and s.hours_assigned < 0.6 * avg:
                alerts.append(AlertOut(code="underloaded", params={"name": s.display_name, "hours": s.hours_assigned, "avg": round(avg, 1)}))
    if gap < -0.2:
        alerts.append(AlertOut(code="behind", params={"points": round(-gap * 100)}))

    return HealthOut(
        progress=round(progress, 3), expected_progress=round(expected, 3), weather=weather,
        days_left=round(max(0.0, (p.deadline - now).total_seconds() / 86400), 1),
        members=stats, alerts=alerts,
    )


@router.get("/groups/{group_id}/projects/suggestions", response_model=list[SuggestedTask])
def task_suggestions(group_id: int, session: SessionDep, user: CurrentUser, type: ProjectType = "rapport",
                     lang: str = "fr", total_hours: Optional[float] = None):
    """Tâches du gabarit : simples suggestions à ajouter (ou non) à la liste."""
    require_member(session, group_id, user)
    n = len(group_members(session, group_id))
    return suggest_tasks(type, total_hours, n, lang if lang in ("fr", "en", "es") else "fr")


@router.post("/groups/{group_id}/projects/assign", response_model=AssignOut)
def assign_preview(group_id: int, data: AssignIn, session: SessionDep, user: CurrentUser):
    """Propose responsables (selon profils) et dates pour une liste de tâches saisies à la main. N'enregistre rien."""
    require_member(session, group_id, user)
    members = group_members(session, group_id)
    now = datetime.now().replace(second=0, microsecond=0)
    if data.deadline <= now:
        raise HTTPException(422, "La deadline doit être dans le futur")
    project, buffer = None, 1
    if data.project_id is not None:
        project = _get_project(session, data.project_id, user)
        if project.group_id != group_id:
            raise HTTPException(404, "Projet introuvable")
        require_ready(session, project, members)
        buffer = compute_charter(session, project, members).buffer_days
    tasks = assign_tasks([t.model_dump() for t in data.tasks], member_contexts(session, project, members), now,
                         data.deadline, buffer)
    load = {m.id: 0.0 for m in members}
    for t in tasks:
        people = [x for x in [t.get("assignee_id"), *(t.get("members") or [])] if x in load]
        for x in people:
            load[x] += t["est_hours"] / len(people)
    return AssignOut(tasks=tasks, load=[MemberLoad(user_id=m.id, display_name=m.display_name, hours=load[m.id]) for m in members],
                     buffer_days=buffer)


@router.post("/projects/{project_id}/plan", response_model=ProjectRead)
def plan_project_tasks(project_id: int, data: ProjectPlanIn, session: SessionDep, user: CurrentUser):
    """Rétroplanning d'un projet brouillon : possible seulement quand tout le groupe a rempli ses
    questionnaires. Enregistre les tâches, complète responsables / dates selon les réponses,
    pose les sessions et passe le projet en « active »."""
    p = _get_project(session, project_id, user)
    members = group_members(session, p.group_id)
    require_ready(session, p, members)
    member_ids = {m.id for m in members}
    if any((t.assignee_id is not None and t.assignee_id not in member_ids)
           or any(x not in member_ids for x in t.members) for t in data.tasks):
        raise HTTPException(422, "Une tâche est assignée à un non-membre du groupe")
    from app.routers.collab import purge_tasks  # commentaires, co-équipiers, notifications des anciennes tâches
    old_tasks = session.exec(select(Task).where(Task.project_id == p.id)).all()
    purge_tasks(session, [t.id for t in old_tasks])
    for old in old_tasks:
        for ev in session.exec(select(Event).where(Event.task_id == old.id)):
            session.delete(ev)
        session.delete(old)
    session.flush()
    charter = compute_charter(session, p, members)
    now = datetime.now().replace(second=0, microsecond=0)
    drafts = assign_tasks([t.model_dump(exclude={"order"}) for t in data.tasks], member_contexts(session, p, members),
                          now, p.deadline, charter.buffer_days)
    p.status = "active"
    session.add(p)
    tasks = []
    for i, t in enumerate(drafts):
        task = Task(project_id=p.id, title=t["title"], phase=t.get("phase") or "", skill=t.get("skill"),
                    est_hours=t["est_hours"], assignee_id=t.get("assignee_id"), start=t["start"], due=t["due"], order=i)
        session.add(task)
        session.flush()
        add_members(session, task, t.get("members") or [])
        tasks.append(task)
    session.flush()
    for task in tasks:
        schedule_task(session, task, p)
    log_activity(session, p.id, user.id, "plan", str(len(tasks)))
    session.commit()
    session.refresh(p)
    return project_read(session, p)
