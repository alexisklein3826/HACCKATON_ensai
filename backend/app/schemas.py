"""Schémas d'entrée/sortie de l'API (voir docs/API.md)."""
from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

EventKind = Literal["cours", "perso", "reunion", "tache"]
ProjectType = Literal["rapport", "oral", "code", "mixte"]
Skill = Literal["code", "stats", "redaction", "oral", "biblio", "forme", "orga"]
Period = Literal["matin", "aprem", "soir"]
SlotType = Literal["cm", "td", "tp", "perso", "sport", "groupe", "reunion", "autre", "revision"]
Color = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
TaskStatus = Literal["todo", "doing", "done"]


class _Interval(BaseModel):
    @model_validator(mode="after")
    def _check(self):
        s, e = getattr(self, "start", None), getattr(self, "end", None)
        if s is not None and e is not None and e <= s:
            raise ValueError("end doit être après start")
        return self


# --- Auth -------------------------------------------------------------------
class UserRead(BaseModel):
    id: int
    username: str
    display_name: str
    color: str
    avatar: Optional[str] = None


AVATAR_PATTERN = r"^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$"


EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class MeRead(UserRead):
    """Mon compte : comme UserRead + champs privés (jamais exposés aux autres membres)."""
    email: Optional[str] = None
    email_notifs: bool = True
    google: bool = False


class MeUpdate(BaseModel):
    """Pseudo, photo (null = retirer), e-mail (null = retirer) et préférence mails."""
    display_name: Optional[str] = Field(default=None, min_length=1, max_length=50)
    avatar: Optional[str] = Field(default=None, max_length=400_000, pattern=AVATAR_PATTERN)
    email: Optional[str] = Field(default=None, max_length=254, pattern=EMAIL_PATTERN)
    email_notifs: Optional[bool] = None


class GoogleIn(BaseModel):
    credential: str = Field(min_length=10)


class AuthConfig(BaseModel):
    google_client_id: Optional[str]
    push_key: Optional[str]
    email: bool
    demo: bool = True  # boutons « Comptes de démo » sur la page de connexion
    app_url: Optional[str] = None  # adresse publique (tunnel) : liens et QR codes d'invitation
    clock_offset_ms: int = 0  # horloge de démo (GP_DEMO_DATE) : décalage appliqué aussi par l'interface


class PushSubIn(BaseModel):
    endpoint: str = Field(min_length=10, max_length=2000)
    keys: dict[str, str]


class PushUnsubIn(BaseModel):
    endpoint: str


class RegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=30, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=6, max_length=128)
    display_name: str = Field(min_length=1, max_length=50)
    email: Optional[str] = Field(default=None, max_length=254, pattern=EMAIL_PATTERN)


class DeleteAccountIn(BaseModel):
    password: Optional[str] = None  # inutile pour un compte Google


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=6, max_length=128)


class LoginIn(BaseModel):
    username: str
    password: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: MeRead


# --- Agenda -----------------------------------------------------------------
class EventIn(_Interval):
    title: str = Field(min_length=1, max_length=200)
    start: datetime
    end: datetime
    kind: EventKind = "perso"
    location: Optional[str] = None
    subject: Optional[str] = Field(default=None, max_length=80)
    slot_type: Optional[SlotType] = None
    color: Optional[str] = Color


class EventUpdate(_Interval):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    start: Optional[datetime] = None
    end: Optional[datetime] = None
    kind: Optional[EventKind] = None
    location: Optional[str] = None
    subject: Optional[str] = Field(default=None, max_length=80)
    slot_type: Optional[SlotType] = None
    color: Optional[str] = Color


class EventRead(BaseModel):
    id: int
    title: str
    start: datetime
    end: datetime
    kind: str
    location: Optional[str]
    group_id: Optional[int]
    task_id: Optional[int]
    subject: Optional[str] = None
    slot_type: Optional[str] = None
    color: Optional[str] = None
    rsvp: Optional[str] = None


class RsvpIn(BaseModel):
    status: Literal["accepted", "declined"]


class Attendee(BaseModel):
    user_id: int
    display_name: str
    color: str
    rsvp: Optional[str]


class ImportResult(BaseModel):
    imported: int
    skipped: int


# --- Groupes ----------------------------------------------------------------
class GroupIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class JoinIn(BaseModel):
    invite_code: str


class GroupRead(BaseModel):
    id: int
    name: str
    invite_code: str
    created_by: int
    members: list[UserRead]


class GroupPreview(BaseModel):
    """Aperçu d'un groupe à partir de son lien d'invitation (visible sans être membre)."""
    id: int
    name: str
    members: list[UserRead]


class SlotQuery(_Interval):
    start: datetime
    end: datetime
    duration_minutes: int = Field(default=60, ge=15, le=600)
    day_start_hour: int = Field(default=8, ge=0, le=23)
    day_end_hour: int = Field(default=22, ge=1, le=24)
    member_ids: Optional[list[int]] = None  # None = tout le groupe


class SlotOut(BaseModel):
    start: datetime
    end: datetime
    ideal: bool = False  # dans les créneaux préférés de tous


class MeetingIn(_Interval):
    title: str = Field(min_length=1, max_length=200)
    start: datetime
    end: datetime
    location: Optional[str] = None
    member_ids: Optional[list[int]] = None  # participants (None = tout le groupe) ; l'organisateur est toujours inclus


# --- Projets / rétroplanning -----------------------------------------------


class MemberLoad(BaseModel):
    user_id: int
    display_name: str
    hours: float


class TaskDraft(BaseModel):
    """Tâche saisie à la main (responsable et dates facultatifs : complétés par la répartition)."""
    title: str = Field(min_length=1, max_length=200)
    phase: str = ""
    skill: Optional[Skill] = None
    est_hours: float = Field(gt=0, le=200)
    assignee_id: Optional[int] = None
    members: list[int] = []  # co-équipiers dès la création (tâche à plusieurs)
    start: Optional[datetime] = None
    due: Optional[datetime] = None
    order: int = 0


class ProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    deadline: datetime
    type: ProjectType = "rapport"
    tasks: list[TaskDraft] = []  # vide pour un brouillon : le rétroplanning vient après le questionnaire
    status: Literal["draft", "active"] = "active"  # draft : questionnaire d'équipe avant le rétroplanning


class TaskRead(BaseModel):
    id: int
    project_id: int
    title: str
    phase: str
    est_hours: float
    assignee_id: Optional[int]
    start: datetime
    due: datetime
    status: str
    order: int
    skill: Optional[str] = None
    members: list[int] = []  # co-équipiers en plus du responsable
    comments_count: int = 0
    done_hours: float = 0.0


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    status: Optional[TaskStatus] = None
    assignee_id: Optional[int] = None
    done_hours: Optional[float] = Field(default=None, ge=0, le=500)


class ProjectRead(BaseModel):
    id: int
    group_id: int
    title: str
    deadline: datetime
    type: str
    created_at: datetime
    status: str = "active"
    created_by: Optional[int] = None
    tasks: list[TaskRead]


class MemberHealth(BaseModel):
    user_id: int
    display_name: str
    color: str
    hours_assigned: float
    hours_done: float


class AlertOut(BaseModel):
    code: Literal["late", "unassigned", "overloaded", "underloaded", "behind"]
    params: dict[str, str | float | int] = {}


class HealthOut(BaseModel):
    progress: float  # 0..1, heures faites / heures totales
    expected_progress: float  # 0..1, où on devrait en être aujourd'hui
    weather: Literal["soleil", "nuageux", "pluie"]
    days_left: float
    members: list[MemberHealth]
    alerts: list[AlertOut]


# --- Fichiers ---------------------------------------------------------------
class FileRead(BaseModel):
    id: int
    group_id: int
    subject: str
    filename: str
    content_type: str
    size: int
    uploaded_by: UserRead
    uploaded_at: datetime


# --- Travail personnel -------------------------------------------------------
Priority = Literal["low", "medium", "high"]


class PersonalTaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    subject: str = Field(default="Général", min_length=1, max_length=60)
    due: datetime
    est_minutes: int = Field(default=60, ge=5, le=1440)
    priority: Priority = "medium"


class PersonalTaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    subject: Optional[str] = Field(default=None, min_length=1, max_length=60)
    due: Optional[datetime] = None
    est_minutes: Optional[int] = Field(default=None, ge=5, le=1440)
    priority: Optional[Priority] = None
    done: Optional[bool] = None
    done_minutes: Optional[int] = Field(default=None, ge=0, le=1440)


class PersonalTaskRead(BaseModel):
    id: int
    title: str
    subject: str
    due: datetime
    est_minutes: int
    priority: str
    done: bool
    done_at: Optional[datetime]
    focus_minutes: int
    created_at: datetime
    done_minutes: int = 0
    planned_minutes: int = 0  # séances à venir déjà posées dans l'agenda
    next_session: Optional[datetime] = None


class PersonalScheduleIn(BaseModel):
    start: Optional[datetime] = None  # None = planification automatique du reste
    minutes: Optional[int] = Field(default=None, ge=15, le=600)


# --- Tâches à la main, suggestions, répartition -------------------------------
class SuggestedTask(BaseModel):
    title: str
    phase: str
    skill: Optional[str]
    est_hours: float


class AssignIn(BaseModel):
    deadline: datetime
    tasks: list[TaskDraft] = Field(min_length=1)
    project_id: Optional[int] = None  # pour tenir compte des réponses au questionnaire du projet


class ProjectPlanIn(BaseModel):
    tasks: list[TaskDraft] = Field(min_length=1)


class AssignedTask(TaskDraft):
    start: datetime
    due: datetime
    reasons: list[dict] = []


class AssignOut(BaseModel):
    tasks: list[AssignedTask]
    load: list[MemberLoad]
    buffer_days: int


# --- Questionnaires -----------------------------------------------------------
_HHMM = r"^([01]\d|2[0-3]):[0-5]\d$"


class ProfileIn(BaseModel):
    skills: dict[Skill, int] = {}
    likes: list[Skill] = []
    avoids: list[Skill] = []
    availability: list[list[Period]] = Field(default_factory=lambda: [[] for _ in range(7)], min_length=7, max_length=7)
    wake_week: str = Field(default="07:30", pattern=_HHMM)
    sleep_week: str = Field(default="23:30", pattern=_HHMM)
    wake_weekend: str = Field(default="09:30", pattern=_HHMM)
    sleep_weekend: str = Field(default="00:30", pattern=_HHMM)
    chronotype: Literal["matin", "soir", "neutre"] = "neutre"
    meeting_mode: Literal["presentiel", "visio", "indifferent"] = "indifferent"
    meeting_freq: Literal["2/sem", "1/sem", "1/2sem", "demande"] = "1/sem"
    contact: str = Field(default="", max_length=80)

    @model_validator(mode="after")
    def _stars(self):
        if any(not 1 <= v <= 5 for v in self.skills.values()):
            raise ValueError("les compétences sont notées de 1 à 5")
        return self


class ProfileOut(ProfileIn):
    exists: bool


class AnswerIn(BaseModel):
    role: Optional[Skill] = None
    max_hours_week: float = Field(default=6, gt=0, le=60)
    target: Literal["valider", "bien", "max"] = "bien"
    unavailable: list[date] = []
    buffer_days: int = Field(default=2, ge=0, le=30)
    wanted_skills: list[Skill] = Field(default=[], max_length=3)
    avoid_skills: list[Skill] = []
    familiarity: Literal["decouverte", "aise", "expert"] = "aise"
    work_mode: Literal["seul", "binome", "ensemble"] = "binome"
    note: str = Field(default="", max_length=300)


class AnswerOut(AnswerIn):
    exists: bool


class MemberAnswerStatus(BaseModel):
    user: UserRead
    answered: bool
    has_profile: bool


class Charter(BaseModel):
    meeting_freq: str
    meeting_mode: str
    targets: dict[str, int]  # {"valider": 1, "bien": 1, "max": 1}
    divergent: bool
    buffer_days: int
    internal_deadline: datetime
    capacity_week: float  # somme des heures max / semaine
    work_modes: dict[str, int] = {}
    notes: list[dict] = []  # [{"name": ..., "note": ...}]


class AnswersOverview(BaseModel):
    members: list[MemberAnswerStatus]
    charter: Charter
    ready: bool  # tout le groupe a rempli profil + questionnaire du projet


class TeamMember(BaseModel):
    user: UserRead
    profile: Optional[ProfileIn]
    role: Optional[str]  # compétence suggérée


class TeamOut(BaseModel):
    members: list[TeamMember]
    heat: list[list[int]]  # 7 x 3 : nb de membres qui aiment travailler sur ce créneau
    meeting_mode: str
    meeting_freq: str


class PendingSurvey(BaseModel):
    project_id: int
    project_title: str
    group_id: int
    group_name: str
    status: str


# ---------- Discussion & notifications ----------
class ChannelIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    member_ids: Optional[list[int]] = None  # sous-groupe (None = tout le groupe) ; le créateur est toujours inclus


class ChannelOut(BaseModel):
    id: int
    project_id: int
    name: str
    is_default: bool
    created_by: Optional[int]
    member_ids: Optional[list[int]] = None
    unread: int = 0
    mentions: int = 0
    muted: bool = False
    last_message_at: Optional[datetime] = None


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    reply_to_id: Optional[int] = None


class MessageEdit(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class ReplyPreview(BaseModel):
    id: int
    author: str
    excerpt: str


class MessageOut(BaseModel):
    id: int
    channel_id: int
    author: UserRead
    body: str
    created_at: datetime
    edited_at: Optional[datetime]
    deleted: bool
    pinned: bool
    pinned_by: Optional[str] = None
    reply_to: Optional[ReplyPreview] = None
    mentions_me: bool = False


class ReadIn(BaseModel):
    message_id: int


class MuteIn(BaseModel):
    muted: bool


class NotificationOut(BaseModel):
    id: int
    kind: str
    actor: Optional[UserRead]
    project_id: Optional[int]
    project_title: Optional[str]
    group_id: Optional[int] = None
    channel_id: Optional[int]
    channel_name: Optional[str]
    message_id: Optional[int]
    task_id: Optional[int] = None
    poll_id: Optional[int] = None
    excerpt: str
    created_at: datetime
    read: bool


class UnreadProject(BaseModel):
    project_id: int
    group_id: int
    project_title: str
    unread: int
    mentions: int


class NotificationsOut(BaseModel):
    items: list[NotificationOut]
    unread_notifications: int
    unread_messages: int
    projects: list[UnreadProject]


class NotifReadIn(BaseModel):
    ids: Optional[list[int]] = None  # None = tout marquer comme lu


# --- Commentaires de tâche, sondages ----------------------------------------------
class PeopleIn(BaseModel):
    user_ids: list[int] = []  # 1er = responsable, les suivants = co-équipiers


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class CommentOut(BaseModel):
    id: int
    task_id: int
    author: UserRead
    body: str
    created_at: datetime


class PollIn(BaseModel):
    question: str = Field(min_length=1, max_length=200)
    options: list[str] = Field(min_length=2, max_length=8)
    multiple: bool = False

    @model_validator(mode="after")
    def _clean(self):
        self.options = [o.strip() for o in self.options if o.strip()]
        if len(self.options) < 2:
            raise ValueError("au moins 2 réponses")
        return self


class VoteIn(BaseModel):
    option_ids: list[int] = []


class PollOptionOut(BaseModel):
    id: int
    label: str
    voters: list[UserRead]


class PollOut(BaseModel):
    id: int
    project_id: int
    author: UserRead
    question: str
    multiple: bool
    closed: bool
    created_at: datetime
    options: list[PollOptionOut]
    my_votes: list[int]
    voters_count: int
    members_count: int


# --- Révisions -------------------------------------------------------------------------------
class ExamIn(BaseModel):
    subject: str = Field(min_length=1, max_length=80)
    title: Optional[str] = Field(default=None, max_length=120)
    date: datetime
    difficulty: int = Field(default=2, ge=1, le=3)
    prep_hours: Optional[float] = Field(default=None, gt=0, le=100)


class ExamPatch(BaseModel):
    prep_hours: Optional[float] = Field(default=None, gt=0, le=100)
    date: Optional[datetime] = None
    difficulty: Optional[int] = Field(default=None, ge=1, le=3)


class ExamOut(BaseModel):
    id: int
    subject: str
    title: str
    date: datetime
    difficulty: int
    prep_hours: float
    planned_hours: float
    done_hours: float
    days_left: int
    sessions: int
    next_session: Optional[datetime]


# --- Activité & bilan ---------------------------------------------------------------------------
class ActivityOut(BaseModel):
    id: int
    kind: str
    actor: Optional[UserRead]
    label: str
    task_id: Optional[int]
    created_at: datetime


class ReportTask(BaseModel):
    title: str
    status: str
    hours: float
    hours_done: float = 0.0  # part de cette personne (tâche partagée = au prorata)
    shared: bool


class ReportMember(BaseModel):
    user: UserRead
    hours_planned: float
    hours_done: float
    share_done: float  # part du travail terminé de l'équipe (0..1)
    comments: int
    tasks: list[ReportTask]


class ReportPoll(BaseModel):
    question: str
    winner: Optional[str]
    votes: int


class ReportOut(BaseModel):
    title: str
    type: str
    created_at: datetime
    deadline: datetime
    progress: float
    total_hours: float
    done_hours: float
    tasks_total: int = 0
    tasks_done: int = 0
    members: list[ReportMember]
    polls: list[ReportPoll]
    generated_at: datetime


# --- Coup dur ----------------------------------------------------------------------------------
class SetbackIn(BaseModel):
    start: date
    end: date


class SetbackAction(BaseModel):
    task_id: int
    title: str
    kind: Literal["help", "transfer"]
    to: UserRead
    hours: float


class SetbackMember(BaseModel):
    user: UserRead
    before: float
    after: float


class SetbackOut(BaseModel):
    lost_hours: float
    unplaced_hours: float
    feasible: bool
    actions: list[SetbackAction]
    members: list[SetbackMember]


# --- Défis d'équipe ------------------------------------------------------------------------------------
class BadgeOut(BaseModel):
    code: Literal["reliable", "backup", "engine"]
    user: UserRead


class ChallengesOut(BaseModel):
    streak: int
    best_streak: int
    badges: list[BadgeOut]


# --- Rythme de vie -------------------------------------------------------------------------------
HHMM = r"^([01]\d|2[0-3]):[0-5]\d$"


class RoutineIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    kind: Literal["sport", "job", "asso", "trajet", "autre"] = "autre"
    days: list[int] = Field(min_length=1, max_length=7)
    start: str = Field(pattern=HHMM)
    end: str = Field(pattern=HHMM)


class RoutineOut(RoutineIn):
    id: int


class LifeSettings(BaseModel):
    lunch_time: str = Field(default="12:15", pattern=HHMM)
    dinner_time: str = Field(default="19:30", pattern=HHMM)
    class_break: int = Field(default=0, ge=0, le=120)
    heavy_day: float = Field(default=0, ge=0, le=12)


class WeekDay(BaseModel):
    date: date
    classes: float
    work: float
    activities: float
    free: float
    sleep: float
    late: int


class WeekOut(BaseModel):
    days: list[WeekDay]
    classes: float
    work: float
    activities: float
    free: float
    sleep_avg: float
    alerts: list[AlertOut]
