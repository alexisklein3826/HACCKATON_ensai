"""Questionnaires : profil de compte (stable) et réponses par projet (contextuelles)."""
from collections import Counter
from datetime import date, datetime, timedelta

from fastapi import APIRouter, HTTPException
from sqlmodel import Session, select

from app.deps import CurrentUser, SessionDep, group_members, require_member, user_read
from app.models import Group, Membership, Project, ProjectAnswer, User, UserProfile
from app.schemas import (AnswerIn, AnswerOut, AnswersOverview, Charter, MemberAnswerStatus, PendingSurvey, ProfileIn,
                         ProfileOut, TeamMember, TeamOut)
from app.services.planner import MemberCtx
from app.services.prefs import SKILLS, prefs_of

router = APIRouter(tags=["questionnaires"])

PROFILE_FIELDS = list(ProfileIn.model_fields)
ANSWER_FIELDS = list(AnswerIn.model_fields)


# --- Helpers réutilisés par projects.py / groups.py ---------------------------
def suggested_role(profile: UserProfile | None) -> str | None:
    """Compétence la plus forte (les goûts départagent, les « j'évite » pénalisent)."""
    if profile is None or not profile.skills:
        return None
    score = {k: v + (0.5 if k in (profile.likes or []) else 0) - (1 if k in (profile.avoids or []) else 0)
             for k, v in profile.skills.items() if k in SKILLS}
    return max(score, key=score.get) if score else None


def member_contexts(session: Session, project: Project | None, members: list[User]) -> list[MemberCtx]:
    out = []
    for m in members:
        ans = session.get(ProjectAnswer, (project.id, m.id)) if project and project.id else None
        out.append(MemberCtx(
            id=m.id, prefs=prefs_of(session.get(UserProfile, m.id)),
            capacity=ans.max_hours_week if ans else 6.0,
            wanted=set(ans.wanted_tasks or []) if ans else set(),
            avoided=set(ans.avoided_tasks or []) if ans else set(),
            role=ans.role if ans else None,
            roles=set(ans.wanted_skills or []) if ans else set(),
            avoid_skills=set(ans.avoid_skills or []) if ans else set(),
        ))
    return out


def compute_charter(session: Session, project: Project, members: list[User]) -> Charter:
    profiles = [p for p in (session.get(UserProfile, m.id) for m in members) if p]
    answers = [a for a in (session.get(ProjectAnswer, (project.id, m.id)) for m in members) if a]
    freq = Counter(p.meeting_freq for p in profiles).most_common(1)
    modes = Counter(p.meeting_mode for p in profiles if p.meeting_mode != "indifferent").most_common(1)
    targets = Counter(a.target for a in answers)
    buffers = sorted(a.buffer_days for a in answers)
    buffer = buffers[len(buffers) // 2] if buffers else 2
    capacity = sum((next((a.max_hours_week for a in answers if a.user_id == m.id), 6.0)) for m in members)
    return Charter(
        meeting_freq=freq[0][0] if freq else "1/sem",
        meeting_mode=modes[0][0] if modes else "indifferent",
        targets=dict(targets), divergent="valider" in targets and "max" in targets,
        buffer_days=buffer, internal_deadline=project.deadline - timedelta(days=buffer),
        capacity_week=capacity,
        work_modes=dict(Counter(a.work_mode for a in answers if a.work_mode)),
        notes=[{"name": m.display_name, "note": a.note} for m in members
               for a in answers if a.user_id == m.id and (a.note or "").strip()],
    )


def missing_members(session: Session, project: Project, members: list[User]) -> list[User]:
    """Membres qui n'ont pas encore rempli leur profil de compte ou le questionnaire du projet."""
    return [m for m in members if session.get(UserProfile, m.id) is None
            or session.get(ProjectAnswer, (project.id, m.id)) is None]


def require_ready(session: Session, project: Project, members: list[User]) -> None:
    if missing_members(session, project, members):
        raise HTTPException(409, "Tout le groupe doit d'abord répondre aux questionnaires")


def _project_for(session: Session, project_id: int, user: User) -> Project:
    p = session.get(Project, project_id)
    if p is None:
        raise HTTPException(404, "Projet introuvable")
    require_member(session, p.group_id, user)
    return p


# --- Profil de compte -----------------------------------------------------------
@router.get("/me/profile", response_model=ProfileOut)
def get_profile(session: SessionDep, user: CurrentUser):
    p = session.get(UserProfile, user.id)
    if p is None:
        return ProfileOut(exists=False)
    return ProfileOut(exists=True, **{k: getattr(p, k) for k in PROFILE_FIELDS})


@router.put("/me/profile", response_model=ProfileOut)
def put_profile(data: ProfileIn, session: SessionDep, user: CurrentUser):
    p = session.get(UserProfile, user.id) or UserProfile(user_id=user.id)
    for k, v in data.model_dump().items():
        setattr(p, k, v)
    p.updated_at = datetime.now()
    session.add(p)
    session.commit()
    return ProfileOut(exists=True, **data.model_dump())


# --- Questionnaire de projet -------------------------------------------------------
@router.get("/projects/{project_id}/answer", response_model=AnswerOut)
def get_answer(project_id: int, session: SessionDep, user: CurrentUser):
    _project_for(session, project_id, user)
    a = session.get(ProjectAnswer, (project_id, user.id))
    if a is None:  # pré-rempli à partir du profil de compte
        return AnswerOut(exists=False, role=suggested_role(session.get(UserProfile, user.id)))
    return AnswerOut(exists=True, **{k: getattr(a, k) for k in ANSWER_FIELDS})


@router.put("/projects/{project_id}/answer", response_model=AnswerOut)
def put_answer(project_id: int, data: AnswerIn, session: SessionDep, user: CurrentUser):
    _project_for(session, project_id, user)
    a = session.get(ProjectAnswer, (project_id, user.id)) or ProjectAnswer(project_id=project_id, user_id=user.id)
    values = data.model_dump()
    values["unavailable"] = [d.isoformat() for d in data.unavailable]
    for k, v in values.items():
        setattr(a, k, v)
    a.updated_at = datetime.now()
    session.add(a)
    session.commit()
    return AnswerOut(exists=True, **data.model_dump())


@router.get("/projects/{project_id}/answers", response_model=AnswersOverview)
def answers_overview(project_id: int, session: SessionDep, user: CurrentUser):
    p = _project_for(session, project_id, user)
    members = group_members(session, p.group_id)
    return AnswersOverview(
        members=[MemberAnswerStatus(user=user_read(m), answered=session.get(ProjectAnswer, (p.id, m.id)) is not None,
                                    has_profile=session.get(UserProfile, m.id) is not None) for m in members],
        charter=compute_charter(session, p, members),
        ready=not missing_members(session, p, members),
    )


@router.get("/me/pending-surveys", response_model=list[PendingSurvey])
def pending_surveys(session: SessionDep, user: CurrentUser):
    rows = session.exec(
        select(Project, Group).join(Group, Group.id == Project.group_id)
        .join(Membership, Membership.group_id == Group.id)
        .where(Membership.user_id == user.id, Project.deadline > datetime.now())
    ).all()
    return [PendingSurvey(project_id=p.id, project_title=p.title, group_id=g.id, group_name=g.name, status=p.status)
            for p, g in rows if session.get(ProjectAnswer, (p.id, user.id)) is None]


# --- Profil d'équipe ----------------------------------------------------------------
@router.get("/groups/{group_id}/team", response_model=TeamOut)
def team(group_id: int, session: SessionDep, user: CurrentUser):
    require_member(session, group_id, user)
    members = group_members(session, group_id)
    heat = [[0, 0, 0] for _ in range(7)]
    out, modes, freqs = [], Counter(), Counter()
    for m in members:
        prof = session.get(UserProfile, m.id)
        if prof:
            for day, periods in enumerate((prof.availability or [])[:7]):
                for i, per in enumerate(("matin", "aprem", "soir")):
                    heat[day][i] += per in periods
            freqs[prof.meeting_freq] += 1
            if prof.meeting_mode != "indifferent":
                modes[prof.meeting_mode] += 1
        out.append(TeamMember(user=user_read(m), role=suggested_role(prof),
                              profile=ProfileIn(**{k: getattr(prof, k) for k in PROFILE_FIELDS}) if prof else None))
    return TeamOut(members=out, heat=heat,
                   meeting_mode=modes.most_common(1)[0][0] if modes else "indifferent",
                   meeting_freq=freqs.most_common(1)[0][0] if freqs else "1/sem")


def blocked_days(answer: ProjectAnswer | None) -> set[date]:
    out = set()
    for x in (answer.unavailable if answer else []) or []:
        try:
            out.add(date.fromisoformat(x))
        except ValueError:
            pass
    return out
