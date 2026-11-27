import re
import uuid
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlmodel import Session, select

from app.db import UPLOAD_DIR
from app.deps import CurrentUser, SessionDep, is_owner, require_member, user_read
from app.models import GroupFile, User
from app.schemas import FileRead

router = APIRouter(tags=["fichiers"])

MAX_BYTES = 25 * 1024 * 1024


def file_read(session: Session, f: GroupFile) -> FileRead:
    return FileRead(
        id=f.id, group_id=f.group_id, subject=f.subject, filename=f.filename, content_type=f.content_type,
        size=f.size, uploaded_by=user_read(session.get(User, f.uploaded_by)), uploaded_at=f.uploaded_at,
    )


def save_group_file(session: Session, group_id: int, user_id: int, filename: str, data: bytes,
                    subject: str = "Général", content_type: str = "application/octet-stream") -> GroupFile:
    """Enregistre un fichier sur disque + en base (réutilisé par seed.py)."""
    safe = re.sub(r"[^\w.\-]+", "_", filename)[-100:] or "fichier"
    stored = f"{group_id}/{uuid.uuid4().hex}_{safe}"
    path = UPLOAD_DIR / stored
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    f = GroupFile(group_id=group_id, subject=subject.strip() or "Général", filename=filename,
                  stored_name=stored, content_type=content_type, size=len(data), uploaded_by=user_id)
    session.add(f)
    session.commit()
    session.refresh(f)
    return f


def _get_file(session: Session, file_id: int, user) -> GroupFile:
    f = session.get(GroupFile, file_id)
    if f is None:
        raise HTTPException(404, "Fichier introuvable")
    require_member(session, f.group_id, user)
    return f


@router.get("/groups/{group_id}/files", response_model=list[FileRead])
def list_files(group_id: int, session: SessionDep, user: CurrentUser,
               subject: Optional[str] = None, q: Optional[str] = None):
    require_member(session, group_id, user)
    query = select(GroupFile).where(GroupFile.group_id == group_id)
    if subject:
        query = query.where(GroupFile.subject == subject)
    if q:
        query = query.where(GroupFile.filename.ilike(f"%{q}%"))
    return [file_read(session, f) for f in session.exec(query.order_by(GroupFile.uploaded_at.desc()))]


@router.post("/groups/{group_id}/files", response_model=FileRead, status_code=201)
async def upload_file(group_id: int, session: SessionDep, user: CurrentUser,
                      file: UploadFile = File(...), subject: str = Form("Général")):
    require_member(session, group_id, user)
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Fichier trop volumineux (25 Mo max)")
    f = save_group_file(session, group_id, user.id, file.filename or "fichier", data, subject,
                        file.content_type or "application/octet-stream")
    return file_read(session, f)


@router.get("/files/{file_id}/download")
def download_file(file_id: int, session: SessionDep, user: CurrentUser):
    f = _get_file(session, file_id, user)
    path = UPLOAD_DIR / f.stored_name
    if not path.exists():
        raise HTTPException(410, "Fichier absent du serveur")
    return FileResponse(path, media_type=f.content_type, filename=f.filename)


@router.delete("/files/{file_id}", status_code=204)
def delete_file(file_id: int, session: SessionDep, user: CurrentUser):
    f = _get_file(session, file_id, user)
    if f.uploaded_by != user.id and not is_owner(session, f.group_id, user.id):
        raise HTTPException(403, "Seuls l'auteur du fichier et le propriétaire du groupe peuvent le supprimer")
    (UPLOAD_DIR / f.stored_name).unlink(missing_ok=True)
    session.delete(f)
    session.commit()
