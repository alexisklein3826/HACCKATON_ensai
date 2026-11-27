"""Tables de la base (SQLModel + SQLite). Datetimes naïfs = heure locale (Europe/Paris)."""
from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class User(SQLModel, table=True):
    __tablename__ = "users"
    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(index=True, unique=True)
    password_hash: str
    display_name: str
    color: str = "#6366f1"


class Group(SQLModel, table=True):
    __tablename__ = "groups"
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    invite_code: str = Field(index=True, unique=True)
    created_by: int = Field(foreign_key="users.id")
    created_at: datetime = Field(default_factory=datetime.now)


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
    created_at: datetime = Field(default_factory=datetime.now)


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
    uploaded_at: datetime = Field(default_factory=datetime.now)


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
    created_at: datetime = Field(default_factory=datetime.now)
