from datetime import datetime

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep, group_members, require_member
from app.models import Event, Project, Task, User
from app.schemas import (AlertOut, HealthOut, MemberHealth, MemberLoad, PlanIn, PlannedTask, PlanPreview,
                         ProjectCreate, ProjectRead, TaskRead, TaskUpdate)
from app.services.planner import compute_load, place_sessions, plan_project

router = APIRouter(tags=["projets"])


def project_read(session: Session, p: Project) -> ProjectRead:
    tasks = session.exec(select(Task).where(Task.project_id == p.id).order_by(Task.order)).all()
    return ProjectRead(**p.model_dump(), tasks=[TaskRead(**t.model_dump()) for t in tasks])


def _get_project(session: Session, project_id: int, user: User) -> Project:
    p = session.get(Project, project_id)
    if p is None:
        raise HTTPException(404, "Projet introuvable")
    require_member(session, p.group_id, user)
    return p


def schedule_task(session: Session, task: Task, project: Project) -> None:
    """(Re)pose les sessions de travail d'une tâche dans l'agenda de son assigné."""
    for ev in session.exec(select(Event).where(Event.task_id == task.id)):
        session.delete(ev)
    session.flush()
    if task.assignee_id is None or task.status == "done":
        return
    start = max(task.start, datetime.now().replace(second=0, microsecond=0))
    if task.due <= start:
        return
    busy = [(e.start, e.end) for e in session.exec(
        select(Event).where(Event.owner_id == task.assignee_id, Event.end > start, Event.start < task.due))]
    for s, e in place_sessions(task.est_hours, start, task.due, busy):
        session.add(Event(owner_id=task.assignee_id, title=f"{task.title} · {project.title}", start=s, end=e,
                          kind="tache", slot_type="groupe", subject=project.title, group_id=project.group_id, task_id=task.id))


@router.get("/groups/{group_id}/projects", response_model=list[ProjectRead])
def list_projects(group_id: int, session: SessionDep, user: CurrentUser):
    require_member(session, group_id, user)
    projects = session.exec(select(Project).where(Project.group_id == group_id).order_by(Project.deadline)).all()
    return [project_read(session, p) for p in projects]


@router.post("/groups/{group_id}/projects/plan-preview", response_model=PlanPreview)
def plan_preview(group_id: int, data: PlanIn, session: SessionDep, user: CurrentUser):
    """Génère un rétroplanning SANS l'enregistrer (aperçu modifiable côté front)."""
    require_member(session, group_id, user)
    members = group_members(session, group_id)
    try:
        planned = plan_project([m.id for m in members], datetime.now().replace(second=0, microsecond=0),
                               data.deadline, data.type, data.total_hours, lang=data.lang)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    load = compute_load(planned, [m.id for m in members])
    return PlanPreview(
        tasks=[PlannedTask(**p.__dict__) for p in planned],
        load=[MemberLoad(user_id=m.id, display_name=m.display_name, hours=load[m.id]) for m in members],
    )


@router.post("/groups/{group_id}/projects", response_model=ProjectRead, status_code=201)
def create_project(group_id: int, data: ProjectCreate, session: SessionDep, user: CurrentUser):
    """Valide le planning : crée le projet, ses tâches, et pose les sessions dans les agendas."""
    require_member(session, group_id, user)
    member_ids = {m.id for m in group_members(session, group_id)}
    if any(t.assignee_id is not None and t.assignee_id not in member_ids for t in data.tasks):
        raise HTTPException(422, "Une tâche est assignée à un non-membre du groupe")
    project = Project(group_id=group_id, title=data.title, deadline=data.deadline, type=data.type)
    session.add(project)
    session.flush()
    for i, t in enumerate(data.tasks):
        task = Task(project_id=project.id, **t.model_dump(exclude={"order"}), order=i)
        session.add(task)
        session.flush()
        schedule_task(session, task, project)
    session.commit()
    session.refresh(project)
    return project_read(session, project)


@router.get("/projects/{project_id}", response_model=ProjectRead)
def get_project(project_id: int, session: SessionDep, user: CurrentUser):
    return project_read(session, _get_project(session, project_id, user))


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: int, session: SessionDep, user: CurrentUser):
    p = _get_project(session, project_id, user)
    for t in session.exec(select(Task).where(Task.project_id == p.id)).all():
        for ev in session.exec(select(Event).where(Event.task_id == t.id)):
            session.delete(ev)
        session.delete(t)
    session.delete(p)
    session.commit()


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
    reschedule = ("assignee_id" in changes and changes["assignee_id"] != task.assignee_id) or (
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
    return TaskRead(**task.model_dump())


@router.get("/projects/{project_id}/health", response_model=HealthOut)
def project_health(project_id: int, session: SessionDep, user: CurrentUser):
    """Météo du projet : avancement réel vs théorique + équité de la répartition."""
    p = _get_project(session, project_id, user)
    tasks = session.exec(select(Task).where(Task.project_id == p.id)).all()
    members = group_members(session, p.group_id)
    now = datetime.now()
    total = sum(t.est_hours for t in tasks) or 1.0
    done_w = {"done": 1.0, "doing": 0.5, "todo": 0.0}
    progress = sum(t.est_hours * done_w.get(t.status, 0) for t in tasks) / total

    def frac(t: Task) -> float:
        span = (t.due - t.start).total_seconds()
        return 1.0 if span <= 0 else min(1.0, max(0.0, (now - t.start).total_seconds() / span))

    expected = sum(t.est_hours * frac(t) for t in tasks) / total
    gap = progress - expected
    weather = "soleil" if gap >= -0.05 else "nuageux" if gap >= -0.2 else "pluie"

    stats = []
    for m in members:
        mine = [t for t in tasks if t.assignee_id == m.id]
        stats.append(MemberHealth(
            user_id=m.id, display_name=m.display_name, color=m.color,
            hours_assigned=sum(t.est_hours for t in mine),
            hours_done=sum(t.est_hours for t in mine if t.status == "done"),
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
