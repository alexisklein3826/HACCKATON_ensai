"""Collaboration sur un projet : commentaires de tâche (avec @mentions), tâches à plusieurs, sondages."""
from fastapi import APIRouter, HTTPException
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep, group_members, require_member, user_read
from app.models import (Event, Notification, Poll, PollOption, PollVote, Project, Task, TaskComment, TaskMember,
                        User)
from app.routers.chat import _excerpt, _mentioned_ids
from app.routers.projects import schedule_task, task_people, task_read
from app.services.activity import log_activity
from app.services.notify import dispatch
from datetime import date

from app import clock as _clock

from app.schemas import ActivityOut, BadgeOut, ChallengesOut, CommentIn, CommentOut, PeopleIn, ReportOut, ReportMember, ReportPoll, ReportTask, PollIn, PollOptionOut, PollOut, TaskRead, VoteIn

router = APIRouter(tags=["collaboration"])


def _task(session: Session, task_id: int, user: User) -> tuple[Task, Project]:
    t = session.get(Task, task_id)
    if t is None:
        raise HTTPException(404, "Tâche introuvable")
    p = session.get(Project, t.project_id)
    require_member(session, p.group_id, user)
    return t, p


PUSH_TITLE = {
    "task_mention": "{name} vous a mentionné sur une tâche", "task_comment": "{name} a commenté une de vos tâches",
    "task_join": "{name} vous rejoint sur une tâche", "poll": "{name} a lancé un sondage",
    "task_added": "{name} vous a mis sur une tâche",
}


def _notify(session: Session, user_ids: set[int], kind: str, actor: User, project: Project, excerpt: str,
            task_id: int | None = None, poll_id: int | None = None) -> None:
    targets = {uid for uid in user_ids if uid != actor.id}
    for uid in targets:
        session.add(Notification(user_id=uid, kind=kind, actor_id=actor.id, project_id=project.id,
                                 task_id=task_id, poll_id=poll_id, excerpt=_excerpt(excerpt)))
    # push (même appli fermée) + mail pour les mentions : le clic ouvre directement la tâche / le sondage
    path = f"/projets/{project.id}?tache={task_id}" if task_id else f"/projets/{project.id}?sondage={poll_id}"
    dispatch(targets, PUSH_TITLE[kind].format(name=actor.display_name),
             f"{project.title}\n« {_excerpt(excerpt, 300)} »", path, mail=kind == "task_mention")


# --- Commentaires de tâche ------------------------------------------------------------
@router.get("/tasks/{task_id}/comments", response_model=list[CommentOut])
def list_comments(task_id: int, session: SessionDep, user: CurrentUser):
    t, _ = _task(session, task_id, user)
    out = []
    for c in session.exec(select(TaskComment).where(TaskComment.task_id == t.id).order_by(TaskComment.id)).all():
        out.append(CommentOut(id=c.id, task_id=c.task_id, author=user_read(session.get(User, c.author_id)),
                              body=c.body, created_at=c.created_at))
    return out


@router.post("/tasks/{task_id}/comments", response_model=CommentOut, status_code=201)
def add_comment(task_id: int, data: CommentIn, session: SessionDep, user: CurrentUser):
    """Commentaire sur une tâche. @pseudo (ou @tous) notifie la personne ; les personnes de la tâche
    sont aussi prévenues qu'il y a du nouveau."""
    t, p = _task(session, task_id, user)
    body = data.body.strip()
    c = TaskComment(task_id=t.id, author_id=user.id, body=body)
    session.add(c)
    session.flush()
    members = group_members(session, p.group_id)
    mentioned = _mentioned_ids(body, members, user.id)
    _notify(session, mentioned, "task_mention", user, p, f"{t.title} — {body}", task_id=t.id)
    _notify(session, set(task_people(session, t)) - mentioned, "task_comment", user, p, f"{t.title} — {body}", task_id=t.id)
    log_activity(session, p.id, user.id, "comment", t.title, t.id)
    session.commit()
    session.refresh(c)
    return CommentOut(id=c.id, task_id=t.id, author=user_read(user), body=c.body, created_at=c.created_at)


@router.delete("/comments/{comment_id}", status_code=204)
def delete_comment(comment_id: int, session: SessionDep, user: CurrentUser):
    c = session.get(TaskComment, comment_id)
    if c is None or c.author_id != user.id:
        raise HTTPException(404, "Commentaire introuvable")
    session.delete(c)
    session.commit()


# --- Tâches à plusieurs ---------------------------------------------------------------
@router.post("/tasks/{task_id}/join", response_model=TaskRead)
def join_task(task_id: int, session: SessionDep, user: CurrentUser):
    """Se mettre sur une tâche : devient responsable si personne ne l'est, sinon co-équipier.
    Les heures de la tâche sont alors partagées et replanifiées dans les agendas."""
    t, p = _task(session, task_id, user)
    if t.assignee_id is None:
        t.assignee_id = user.id
        session.add(t)
    elif user.id not in task_people(session, t):
        session.add(TaskMember(task_id=t.id, user_id=user.id))
        _notify(session, {t.assignee_id}, "task_join", user, p, t.title, task_id=t.id)
    session.flush()
    schedule_task(session, t, p)
    log_activity(session, p.id, user.id, "task_people", f"join|{t.title}", t.id)
    session.commit()
    return task_read(session, t)


@router.delete("/tasks/{task_id}/join", response_model=TaskRead)
def leave_task(task_id: int, session: SessionDep, user: CurrentUser):
    """Se retirer d'une tâche : si c'était le responsable, le premier co-équipier prend le relais."""
    t, p = _task(session, task_id, user)
    tm = session.get(TaskMember, (t.id, user.id))
    if tm:
        session.delete(tm)
    if t.assignee_id == user.id:
        nxt = session.exec(select(TaskMember).where(TaskMember.task_id == t.id, TaskMember.user_id != user.id)).first()
        t.assignee_id = nxt.user_id if nxt else None
        if nxt:
            session.delete(nxt)
        session.add(t)
    session.flush()
    schedule_task(session, t, p)
    log_activity(session, p.id, user.id, "task_people", f"leave|{t.title}", t.id)
    session.commit()
    return task_read(session, t)


@router.put("/tasks/{task_id}/people", response_model=TaskRead)
def set_people(task_id: int, data: PeopleIn, session: SessionDep, user: CurrentUser):
    """Choisir directement les personnes d'une tâche (1er = responsable). Les heures sont partagées
    et replanifiées ; les nouvelles personnes sont prévenues."""
    t, p = _task(session, task_id, user)
    ids = list(dict.fromkeys(data.user_ids))
    if any(uid not in {m.id for m in group_members(session, p.group_id)} for uid in ids):
        raise HTTPException(422, "Assigné hors du groupe")
    before = set(task_people(session, t))
    for tm in session.exec(select(TaskMember).where(TaskMember.task_id == t.id)).all():
        session.delete(tm)
    session.flush()
    t.assignee_id = ids[0] if ids else None
    session.add(t)
    for uid in ids[1:]:
        session.add(TaskMember(task_id=t.id, user_id=uid))
    session.flush()
    _notify(session, set(ids) - before, "task_added", user, p, t.title, task_id=t.id)
    schedule_task(session, t, p)
    log_activity(session, p.id, user.id, "task_people", f"set|{t.title}", t.id)
    session.commit()
    return task_read(session, t)


# --- Sondages -----------------------------------------------------------------------------
def _project(session: Session, project_id: int, user: User) -> Project:
    p = session.get(Project, project_id)
    if p is None:
        raise HTTPException(404, "Projet introuvable")
    require_member(session, p.group_id, user)
    return p


def _poll_out(session: Session, poll: Poll, me: User) -> PollOut:
    options = session.exec(select(PollOption).where(PollOption.poll_id == poll.id).order_by(PollOption.order)).all()
    votes = session.exec(select(PollVote).where(PollVote.poll_id == poll.id)).all()
    users: dict[int, User] = {}

    def u(uid: int) -> User:
        if uid not in users:
            users[uid] = session.get(User, uid)
        return users[uid]

    p = session.get(Project, poll.project_id)
    return PollOut(
        id=poll.id, project_id=poll.project_id, author=user_read(u(poll.author_id)), question=poll.question,
        multiple=poll.multiple, closed=poll.closed, created_at=poll.created_at,
        options=[PollOptionOut(id=o.id, label=o.label, voters=[user_read(u(v.user_id)) for v in votes if v.option_id == o.id])
                 for o in options],
        my_votes=[v.option_id for v in votes if v.user_id == me.id],
        voters_count=len({v.user_id for v in votes}),
        members_count=len(group_members(session, p.group_id)),
    )


@router.get("/projects/{project_id}/polls", response_model=list[PollOut])
def list_polls(project_id: int, session: SessionDep, user: CurrentUser):
    p = _project(session, project_id, user)
    polls = session.exec(select(Poll).where(Poll.project_id == p.id).order_by(Poll.closed, Poll.id.desc())).all()
    return [_poll_out(session, x, user) for x in polls]


@router.post("/projects/{project_id}/polls", response_model=PollOut, status_code=201)
def create_poll(project_id: int, data: PollIn, session: SessionDep, user: CurrentUser):
    p = _project(session, project_id, user)
    poll = Poll(project_id=p.id, author_id=user.id, question=data.question.strip(), multiple=data.multiple)
    session.add(poll)
    session.flush()
    for i, label in enumerate(data.options):
        session.add(PollOption(poll_id=poll.id, label=label[:120], order=i))
    _notify(session, {m.id for m in group_members(session, p.group_id)}, "poll", user, p, poll.question, poll_id=poll.id)
    log_activity(session, p.id, user.id, "poll_created", poll.question)
    session.commit()
    return _poll_out(session, poll, user)


def _poll(session: Session, poll_id: int, user: User) -> Poll:
    poll = session.get(Poll, poll_id)
    if poll is None:
        raise HTTPException(404, "Sondage introuvable")
    _project(session, poll.project_id, user)
    return poll


@router.post("/polls/{poll_id}/vote", response_model=PollOut)
def vote(poll_id: int, data: VoteIn, session: SessionDep, user: CurrentUser):
    """Remplace mes votes (liste vide = retirer mon vote)."""
    poll = _poll(session, poll_id, user)
    if poll.closed:
        raise HTTPException(409, "Sondage clos")
    valid = {o.id for o in session.exec(select(PollOption).where(PollOption.poll_id == poll.id)).all()}
    chosen = list(dict.fromkeys(data.option_ids))
    if any(o not in valid for o in chosen) or (not poll.multiple and len(chosen) > 1):
        raise HTTPException(422, "Choix invalide")
    for v in session.exec(select(PollVote).where(PollVote.poll_id == poll.id, PollVote.user_id == user.id)).all():
        session.delete(v)
    session.flush()
    for o in chosen:
        session.add(PollVote(option_id=o, user_id=user.id, poll_id=poll.id))
    session.commit()
    return _poll_out(session, poll, user)


@router.post("/polls/{poll_id}/close", response_model=PollOut)
def close_poll(poll_id: int, session: SessionDep, user: CurrentUser):
    poll = _poll(session, poll_id, user)
    if poll.author_id != user.id:
        raise HTTPException(403, "Seul l'auteur peut clore le sondage")
    poll.closed = True
    session.add(poll)
    log_activity(session, poll.project_id, user.id, "poll_closed", poll.question)
    session.commit()
    return _poll_out(session, poll, user)


@router.delete("/polls/{poll_id}", status_code=204)
def delete_poll(poll_id: int, session: SessionDep, user: CurrentUser):
    poll = _poll(session, poll_id, user)
    if poll.author_id != user.id:
        raise HTTPException(403, "Seul l'auteur peut supprimer le sondage")
    _purge_poll(session, poll)
    session.commit()


def _purge_poll(session: Session, poll: Poll) -> None:
    for model in (PollVote, PollOption):
        for row in session.exec(select(model).where(model.poll_id == poll.id)).all():
            session.delete(row)
    for n in session.exec(select(Notification).where(Notification.poll_id == poll.id)).all():
        session.delete(n)
    session.flush()
    session.delete(poll)


def purge_tasks(session: Session, task_ids: list[int]) -> None:
    """Commentaires, co-équipiers et notifications rattachés à des tâches (avant de les supprimer)."""
    if not task_ids:
        return
    for model in (TaskComment, TaskMember):
        for row in session.exec(select(model).where(model.task_id.in_(task_ids))).all():
            session.delete(row)
    for n in session.exec(select(Notification).where(Notification.task_id.in_(task_ids))).all():
        session.delete(n)
    session.flush()


def purge_project_collab(session: Session, project_id: int) -> None:
    """Suppression d'un projet : commentaires, co-équipiers, sondages et leurs notifications."""
    purge_tasks(session, [t.id for t in session.exec(select(Task).where(Task.project_id == project_id)).all()])
    for poll in session.exec(select(Poll).where(Poll.project_id == project_id)).all():
        _purge_poll(session, poll)
    from app.models import Activity
    for a in session.exec(select(Activity).where(Activity.project_id == project_id)).all():
        session.delete(a)
    session.flush()


# --- Activité & bilan -------------------------------------------------------------------------
@router.get("/projects/{project_id}/activity", response_model=list[ActivityOut])
def project_activity(project_id: int, session: SessionDep, user: CurrentUser, limit: int = 30):
    from app.models import Activity

    p = _project(session, project_id, user)
    rows = session.exec(select(Activity).where(Activity.project_id == p.id)
                        .order_by(Activity.id.desc()).limit(min(limit, 200))).all()
    users: dict[int, User] = {}
    return [ActivityOut(id=a.id, kind=a.kind, label=a.label, task_id=a.task_id, created_at=a.created_at,
                        actor=user_read(users.setdefault(a.actor_id, session.get(User, a.actor_id))) if a.actor_id else None)
            for a in rows]


@router.get("/projects/{project_id}/report", response_model=ReportOut)
def project_report(project_id: int, session: SessionDep, user: CurrentUser):
    """Bilan : qui a fait quoi (heures prévues / faites au prorata des tâches partagées), décisions des sondages."""
    from datetime import datetime

    p = _project(session, project_id, user)
    members = group_members(session, p.group_id)
    tasks = session.exec(select(Task).where(Task.project_id == p.id).order_by(Task.order)).all()
    people = {t.id: task_people(session, t) for t in tasks}
    from app.routers.projects import hours_done

    total = sum(t.est_hours for t in tasks)
    done_total = sum(hours_done(t) for t in tasks)
    comments: dict[int, int] = {}
    if tasks:
        for c in session.exec(select(TaskComment).where(TaskComment.task_id.in_([t.id for t in tasks]))).all():
            comments[c.author_id] = comments.get(c.author_id, 0) + 1
    out_members = []
    for m in members:
        mine = [t for t in tasks if m.id in people[t.id]]
        share = lambda t: t.est_hours / len(people[t.id])  # noqa: E731
        done = sum(hours_done(t) / len(people[t.id]) for t in mine)
        out_members.append(ReportMember(
            user=user_read(m), hours_planned=round(sum(share(t) for t in mine), 2), hours_done=round(done, 2),
            share_done=round(done / done_total, 3) if done_total else 0.0, comments=comments.get(m.id, 0),
            tasks=[ReportTask(title=t.title, status=t.status, hours=round(share(t), 2), shared=len(people[t.id]) > 1,
                              hours_done=round(hours_done(t) / len(people[t.id]), 2))
                   for t in mine]))
    polls = []
    for poll in session.exec(select(Poll).where(Poll.project_id == p.id, Poll.closed == True)).all():  # noqa: E712
        opts = session.exec(select(PollOption).where(PollOption.poll_id == poll.id)).all()
        counts = {o.id: len(session.exec(select(PollVote).where(PollVote.option_id == o.id)).all()) for o in opts}
        best = max(opts, key=lambda o: counts[o.id], default=None)
        polls.append(ReportPoll(question=poll.question, winner=best.label if best and counts[best.id] else None,
                                votes=sum(counts.values())))
    return ReportOut(title=p.title, type=p.type, created_at=p.created_at, deadline=p.deadline,
                     progress=round(done_total / total, 3) if total else 0.0, total_hours=total, done_hours=done_total,
                     tasks_total=len(tasks), tasks_done=sum(1 for t in tasks if t.status == "done"),
                     members=out_members, polls=polls, generated_at=_clock.now())


@router.get("/projects/{project_id}/challenges", response_model=ChallengesOut)
def project_challenges(project_id: int, session: SessionDep, user: CurrentUser):
    """Série de jours « dans les temps » et badges (Fiable, Renfort, Moteur), rien n'est stocké."""
    from datetime import datetime, time

    from app.models import Activity
    from app.routers.projects import hours_done

    p = _project(session, project_id, user)
    members = {m.id: m for m in group_members(session, p.group_id)}
    tasks = session.exec(select(Task).where(Task.project_id == p.id)).all()
    acts = session.exec(select(Activity).where(Activity.project_id == p.id).order_by(Activity.created_at, Activity.id)).all()
    done_at: dict[int, datetime] = {}
    for a in acts:
        if a.kind == "task_status" and a.task_id:
            if a.label.startswith("done|"):
                done_at[a.task_id] = a.created_at
            else:
                done_at.pop(a.task_id, None)  # rouverte
    for t in tasks:
        if t.status == "done":
            done_at.setdefault(t.id, t.due)  # terminée sans trace : supposée à temps
        else:
            done_at.pop(t.id, None)
    now = _clock.now()

    # Série : jours consécutifs (jusqu'à aujourd'hui) sans aucune tâche en retard
    streak = best = run = 0
    if p.status != "draft":
        d = p.created_at.date()
        while d <= now.date():
            start, end = datetime.combine(d, time(0)), min(datetime.combine(d, time.max), now)
            late = any(t.due < end and (t.id not in done_at or done_at[t.id] > max(t.due, start)) for t in tasks)
            run = 0 if late else run + 1
            best = max(best, run)
            d = date.fromordinal(d.toordinal() + 1)
        streak = run

    people = {t.id: task_people(session, t) for t in tasks}
    badges = []
    for uid, m in members.items():
        mine_done = [t for t in tasks if uid in people[t.id] and t.status == "done"]
        mine_late = [t for t in tasks if uid in people[t.id] and t.status != "done" and t.due < now]
        if mine_done and not mine_late and all(done_at[t.id] <= t.due for t in mine_done):
            badges.append(BadgeOut(code="reliable", user=user_read(m)))
    backups = {a.actor_id for a in acts if a.kind == "task_people" and a.label.startswith(("join|", "backup|"))}
    badges += [BadgeOut(code="backup", user=user_read(members[uid])) for uid in sorted(backups) if uid in members]
    done_by = {uid: sum(hours_done(t) / len(people[t.id]) for t in tasks if uid in people[t.id]) for uid in members}
    top = max(done_by, key=lambda u: done_by[u], default=None)
    if top is not None and done_by[top] >= 1:
        badges.append(BadgeOut(code="engine", user=user_read(members[top])))
    return ChallengesOut(streak=streak, best_streak=best, badges=badges)
