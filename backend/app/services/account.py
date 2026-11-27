"""Suppression définitive d'un compte et de tout ce qui lui appartient.

- Groupes : on les quitte proprement (tâches reprises par un co-équipier, propriété transmise) ;
  un groupe dont on est le dernier membre est supprimé avec ses projets et ses fichiers.
- Contenus partagés écrits par la personne (messages, commentaires, sondages, votes) : supprimés.
  Les fichiers partagés restent au groupe (rattachés à son propriétaire).
- Données personnelles : agenda, travail personnel, examens, profil, réponses, notifications, abonnements push.
"""
from sqlmodel import Session, select

from app.db import UPLOAD_DIR
from app.models import (Activity, Channel, ChannelRead, Event, Exam, Group, GroupFile, Membership, Message, Notification,
                        PersonalTask, Poll, PollVote, Project, ProjectAnswer, PushSubscription, Task, TaskComment,
                        TaskMember, User, UserProfile)


def _rows(session: Session, model, col, value):
    return session.exec(select(model).where(col == value)).all()


def delete_group(session: Session, group: Group) -> None:
    """Supprime un groupe et tout son contenu (sans commit)."""
    from app.routers.projects import purge_project

    for p in _rows(session, Project, Project.group_id, group.id):
        purge_project(session, p)
    for f in _rows(session, GroupFile, GroupFile.group_id, group.id):
        (UPLOAD_DIR / f.stored_name).unlink(missing_ok=True)
        session.delete(f)
    for e in _rows(session, Event, Event.group_id, group.id):
        session.delete(e)
    for m in _rows(session, Membership, Membership.group_id, group.id):
        session.delete(m)
    session.flush()
    session.delete(group)


def delete_account(session: Session, user: User) -> None:
    from app.routers.collab import _purge_poll
    from app.routers.groups import _remove_member as remove_member

    uid = user.id
    # 1. groupes
    for m in _rows(session, Membership, Membership.user_id, uid):
        group = session.get(Group, m.group_id)
        others = session.exec(select(Membership).where(Membership.group_id == m.group_id, Membership.user_id != uid)).first()
        if others:
            remove_member(session, group, user)
        else:
            delete_group(session, group)
        session.flush()

    # 2. contenus partagés écrits par la personne
    mine = [m.id for m in _rows(session, Message, Message.author_id, uid)]
    if mine:
        for m in session.exec(select(Message).where(Message.reply_to_id.in_(mine))).all():
            m.reply_to_id = None
            session.add(m)
        for n in session.exec(select(Notification).where(Notification.message_id.in_(mine))).all():
            session.delete(n)
        session.flush()
        for m in session.exec(select(Message).where(Message.id.in_(mine))).all():
            session.delete(m)
    for m in _rows(session, Message, Message.pinned_by, uid):
        m.pinned_by = None
        session.add(m)
    for c in _rows(session, TaskComment, TaskComment.author_id, uid):
        session.delete(c)
    for p in _rows(session, Poll, Poll.author_id, uid):
        _purge_poll(session, p)
    for v in _rows(session, PollVote, PollVote.user_id, uid):
        session.delete(v)
    for f in _rows(session, GroupFile, GroupFile.uploaded_by, uid):
        f.uploaded_by = session.get(Group, f.group_id).created_by
        session.add(f)
    for model, col in ((Channel, Channel.created_by), (Project, Project.created_by), (Task, Task.assignee_id),
                       (Activity, Activity.actor_id)):
        for row in _rows(session, model, col, uid):
            setattr(row, col.key, None)
            session.add(row)

    # 3. données personnelles
    for model, col in ((Notification, Notification.actor_id), (Notification, Notification.user_id), (Event, Event.owner_id),
                       (PersonalTask, PersonalTask.owner_id), (Exam, Exam.owner_id), (PushSubscription, PushSubscription.user_id),
                       (ChannelRead, ChannelRead.user_id), (TaskMember, TaskMember.user_id), (ProjectAnswer, ProjectAnswer.user_id),
                       (UserProfile, UserProfile.user_id)):
        for row in _rows(session, model, col, uid):
            session.delete(row)
    session.flush()
    session.delete(user)
    session.commit()
