"""Journal d'activité d'un projet (fil « qui a fait quoi », base du bilan)."""
from typing import Optional

from sqlmodel import Session

from app.models import Activity


def log_activity(session: Session, project_id: int, actor_id: Optional[int], kind: str,
                 label: str = "", task_id: Optional[int] = None) -> None:
    """kind : task_status | task_people | comment | poll_created | poll_closed | plan | project_created."""
    session.add(Activity(project_id=project_id, actor_id=actor_id, kind=kind, label=label[:200], task_id=task_id))
