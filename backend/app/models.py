"""Tables de la base (SQLModel + SQLite). Datetimes naïfs = heure locale (Europe/Paris)."""
from datetime import datetime

from app import clock as _clock
from typing import Optional

from sqlalchemy import JSON, Column, or_
from sqlmodel import Field, SQLModel


class User(SQLModel, table=True):
    __tablename__ = "users"
    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(index=True, unique=True)
    password_hash: str
    display_name: str
    color: str = "#6366f1"
    avatar: Optional[str] = None  # photo de profil : data URL image (≈ 256 px, redimensionnée côté front)
    email: Optional[str] = Field(default=None, index=True)  # pour les mails (unicité vérifiée dans le code)
    email_notifs: bool = True
    google_sub: Optional[str] = Field(default=None, index=True)  # identifiant Google (connexion Google)


class Group(SQLModel, table=True):
    __tablename__ = "groups"
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    invite_code: str = Field(index=True, unique=True)
    created_by: int = Field(foreign_key="users.id")
    created_at: datetime = Field(default_factory=_clock.now)


class Membership(SQLModel, table=True):
    __tablename__ = "memberships"
    user_id: int = Field(foreign_key="users.id", primary_key=True)
    group_id: int = Field(foreign_key="groups.id", primary_key=True)
    role: str = "member"  # "owner" | "member"


class Project(SQLModel, table=True):
    __tablename__ = "projects"
    id: Optional[int] = Field(default=None, primary_key=True)
    group_id: int = Field(foreign_key="groups.id", index=True)
    title: str
    deadline: datetime
    type: str  # rapport | oral | code | mixte
    created_at: datetime = Field(default_factory=_clock.now)
    status: str = "active"  # draft (questionnaire en cours) | active
    created_by: Optional[int] = Field(default=None, foreign_key="users.id")


class Task(SQLModel, table=True):
    __tablename__ = "tasks"
    id: Optional[int] = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="projects.id", index=True)
    title: str
    phase: str = ""
    est_hours: float = 1.0
    assignee_id: Optional[int] = Field(default=None, foreign_key="users.id")
    start: datetime
    due: datetime
    status: str = "todo"  # todo | doing | done
    order: int = 0
    skill: Optional[str] = None  # code | stats | redaction | oral | biblio | forme
    done_hours: float = 0.0  # heures déjà faites (avancement partiel)


class Event(SQLModel, table=True):
    __tablename__ = "events"
    id: Optional[int] = Field(default=None, primary_key=True)
    owner_id: int = Field(foreign_key="users.id", index=True)
    title: str
    start: datetime = Field(index=True)
    end: datetime
    kind: str = "perso"  # cours | perso | reunion | tache
    location: Optional[str] = None
    group_id: Optional[int] = Field(default=None, foreign_key="groups.id")
    task_id: Optional[int] = Field(default=None, foreign_key="tasks.id")
    uid: Optional[str] = Field(default=None, index=True)  # UID iCalendar (dédoublonnage import)
    subject: Optional[str] = None  # matière (extraite du .ics ou choisie)
    slot_type: Optional[str] = None  # cm | td | tp | perso | groupe | reunion | autre
    color: Optional[str] = None  # couleur de la matière (#rrggbb)
    rsvp: Optional[str] = None  # réunions : pending | accepted | declined


def not_declined():
    """Filtre SQL : exclut les réunions refusées (elles ne bloquent pas l'agenda)."""
    return or_(Event.rsvp.is_(None), Event.rsvp != "declined")


class GroupFile(SQLModel, table=True):
    __tablename__ = "files"
    id: Optional[int] = Field(default=None, primary_key=True)
    group_id: int = Field(foreign_key="groups.id", index=True)
    subject: str = "Général"
    filename: str
    stored_name: str
    content_type: str = "application/octet-stream"
    size: int = 0
    uploaded_by: int = Field(foreign_key="users.id")
    uploaded_at: datetime = Field(default_factory=_clock.now)


class PersonalTask(SQLModel, table=True):
    """Travail personnel (hors projets de groupe) : devoirs, révisions, démarches..."""
    __tablename__ = "personal_tasks"
    id: Optional[int] = Field(default=None, primary_key=True)
    owner_id: int = Field(foreign_key="users.id", index=True)
    title: str
    subject: str = "Général"
    due: datetime = Field(index=True)
    est_minutes: int = 60
    priority: str = "medium"  # low | medium | high
    done: bool = False
    done_at: Optional[datetime] = None
    focus_minutes: int = 0  # temps cumulé en sessions Pomodoro
    done_minutes: int = 0  # avancement déclaré (minutes déjà faites)
    created_at: datetime = Field(default_factory=_clock.now)


class UserProfile(SQLModel, table=True):
    """Questionnaire de compte : ce qui ne change pas d'un projet à l'autre."""
    __tablename__ = "user_profiles"
    user_id: int = Field(foreign_key="users.id", primary_key=True)
    skills: dict = Field(default_factory=dict, sa_column=Column(JSON))  # {"code": 1..5, ...}
    likes: list = Field(default_factory=list, sa_column=Column(JSON))  # compétences appréciées
    avoids: list = Field(default_factory=list, sa_column=Column(JSON))  # compétences à éviter
    availability: list = Field(default_factory=list, sa_column=Column(JSON))  # 7 listes de "matin"|"aprem"|"soir"
    wake_week: str = "07:30"
    sleep_week: str = "23:30"
    wake_weekend: str = "09:30"
    sleep_weekend: str = "00:30"
    chronotype: str = "neutre"  # matin | soir | neutre
    meeting_mode: str = "indifferent"  # presentiel | visio | indifferent
    meeting_freq: str = "1/sem"  # 2/sem | 1/sem | 1/2sem | demande
    contact: str = ""
    lunch_time: str = "12:15"  # repas (le moteur garde ce temps libre)
    dinner_time: str = "19:30"
    class_break: int = 0  # minutes de pause après chaque cours
    heavy_day: float = 0  # heures de cours à partir desquelles la soirée reste libre (0 = non)
    updated_at: datetime = Field(default_factory=_clock.now)


class ProjectAnswer(SQLModel, table=True):
    """Questionnaire de projet : ce qui dépend du projet (une réponse par membre)."""
    __tablename__ = "project_answers"
    project_id: int = Field(foreign_key="projects.id", primary_key=True)
    user_id: int = Field(foreign_key="users.id", primary_key=True)
    wanted_tasks: list = Field(default_factory=list, sa_column=Column(JSON))  # ids de tâches
    avoided_tasks: list = Field(default_factory=list, sa_column=Column(JSON))
    role: Optional[str] = None  # compétence que je veux porter
    max_hours_week: float = 6.0
    target: str = "bien"  # valider | bien | max
    unavailable: list = Field(default_factory=list, sa_column=Column(JSON))  # dates "AAAA-MM-JJ"
    buffer_days: int = 2
    wanted_skills: list = Field(default_factory=list, sa_column=Column(JSON))  # ce que j'aimerais faire
    avoid_skills: list = Field(default_factory=list, sa_column=Column(JSON))  # ce que je préfère éviter ici
    familiarity: str = "aise"  # decouverte | aise | expert (niveau sur le sujet)
    work_mode: str = "binome"  # seul | binome | ensemble
    note: str = ""  # contraintes / remarques libres
    updated_at: datetime = Field(default_factory=_clock.now)


# ---------- Discussion de projet ----------
class Channel(SQLModel, table=True):
    """Salon de discussion d'un projet (« Général » par défaut + sous-salons créés par les membres)."""
    __tablename__ = "channels"
    id: Optional[int] = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="projects.id", index=True)
    name: str
    is_default: bool = False
    created_by: Optional[int] = Field(default=None, foreign_key="users.id")
    created_at: datetime = Field(default_factory=_clock.now)
    member_ids: Optional[list] = Field(default=None, sa_column=Column(JSON))  # None = tout le groupe ; sinon sous-groupe


class Message(SQLModel, table=True):
    __tablename__ = "messages"
    id: Optional[int] = Field(default=None, primary_key=True)
    channel_id: int = Field(foreign_key="channels.id", index=True)
    author_id: int = Field(foreign_key="users.id")
    body: str
    reply_to_id: Optional[int] = Field(default=None, foreign_key="messages.id")
    created_at: datetime = Field(default_factory=_clock.now, index=True)
    edited_at: Optional[datetime] = None
    deleted: bool = False
    pinned: bool = False
    pinned_by: Optional[int] = Field(default=None, foreign_key="users.id")
    pinned_at: Optional[datetime] = None


class ChannelRead(SQLModel, table=True):
    """Dernier message lu par un membre dans un salon (pour les non-lus)."""
    __tablename__ = "channel_reads"
    user_id: int = Field(foreign_key="users.id", primary_key=True)
    channel_id: int = Field(foreign_key="channels.id", primary_key=True)
    last_read_id: int = 0
    muted: bool = False


class Notification(SQLModel, table=True):
    """Notification personnelle : mention, réponse, message épinglé, nouveau salon."""
    __tablename__ = "notifications"
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    kind: str  # mention | reply | pin | channel
    actor_id: Optional[int] = Field(default=None, foreign_key="users.id")
    project_id: Optional[int] = Field(default=None, foreign_key="projects.id")
    channel_id: Optional[int] = Field(default=None, foreign_key="channels.id")
    message_id: Optional[int] = Field(default=None, foreign_key="messages.id")
    task_id: Optional[int] = Field(default=None, foreign_key="tasks.id")  # commentaire de tâche
    poll_id: Optional[int] = Field(default=None, foreign_key="polls.id")  # sondage
    excerpt: str = ""
    created_at: datetime = Field(default_factory=_clock.now, index=True)
    read: bool = False


class PushSubscription(SQLModel, table=True):
    """Abonnement Web Push d'un appareil (notifications même appli fermée)."""
    __tablename__ = "push_subscriptions"
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    endpoint: str = Field(index=True, unique=True)
    p256dh: str
    auth: str
    created_at: datetime = Field(default_factory=_clock.now)


class TaskMember(SQLModel, table=True):
    """Personnes en plus du responsable qui travaillent sur une tâche."""
    __tablename__ = "task_members"
    task_id: int = Field(foreign_key="tasks.id", primary_key=True)
    user_id: int = Field(foreign_key="users.id", primary_key=True)


class TaskComment(SQLModel, table=True):
    __tablename__ = "task_comments"
    id: Optional[int] = Field(default=None, primary_key=True)
    task_id: int = Field(foreign_key="tasks.id", index=True)
    author_id: int = Field(foreign_key="users.id")
    body: str
    created_at: datetime = Field(default_factory=_clock.now)


class Poll(SQLModel, table=True):
    """Sondage d'un projet de groupe."""
    __tablename__ = "polls"
    id: Optional[int] = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="projects.id", index=True)
    author_id: int = Field(foreign_key="users.id")
    question: str
    multiple: bool = False
    closed: bool = False
    created_at: datetime = Field(default_factory=_clock.now)


class PollOption(SQLModel, table=True):
    __tablename__ = "poll_options"
    id: Optional[int] = Field(default=None, primary_key=True)
    poll_id: int = Field(foreign_key="polls.id", index=True)
    label: str
    order: int = 0


class PollVote(SQLModel, table=True):
    __tablename__ = "poll_votes"
    option_id: int = Field(foreign_key="poll_options.id", primary_key=True)
    user_id: int = Field(foreign_key="users.id", primary_key=True)
    poll_id: int = Field(foreign_key="polls.id", index=True)


class Exam(SQLModel, table=True):
    """Examen à réviser : des sessions « révision » sont posées dans l'agenda (uid = exam-<id>)."""
    __tablename__ = "exams"
    id: Optional[int] = Field(default=None, primary_key=True)
    owner_id: int = Field(foreign_key="users.id", index=True)
    subject: str
    title: str = ""
    date: datetime
    difficulty: int = 2  # 1 facile | 2 moyen | 3 difficile
    prep_hours: float = 8.0
    created_at: datetime = Field(default_factory=_clock.now)


class Activity(SQLModel, table=True):
    """Fil d'activité d'un projet (qui a fait quoi)."""
    __tablename__ = "activities"
    id: Optional[int] = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="projects.id", index=True)
    actor_id: Optional[int] = Field(default=None, foreign_key="users.id")
    kind: str
    label: str = ""
    task_id: Optional[int] = None  # pas de clé étrangère : l'historique survit à la suppression de la tâche
    created_at: datetime = Field(default_factory=_clock.now, index=True)


class ReminderSent(SQLModel, table=True):
    """Rappels déjà envoyés (clé unique : jamais de doublon)."""
    __tablename__ = "reminders_sent"
    key: str = Field(primary_key=True)
    sent_at: datetime = Field(default_factory=_clock.now)


class Routine(SQLModel, table=True):
    """Activité récurrente (sport, job, asso, trajet…) : posée chaque semaine dans l'agenda (uid routine-<id>)."""
    __tablename__ = "routines"
    id: Optional[int] = Field(default=None, primary_key=True)
    owner_id: int = Field(foreign_key="users.id", index=True)
    title: str
    kind: str = "autre"  # sport | job | asso | trajet | autre
    days: list = Field(default_factory=list, sa_column=Column(JSON))  # 0 = lundi … 6 = dimanche
    start: str = "18:00"
    end: str = "19:00"
