"""Édition en ligne légère des .docx générés (paquets et certificats) : blocs de texte + versions."""

from __future__ import annotations

import io
import logging
import zipfile
from dataclasses import dataclass
from uuid import UUID

from botocore.exceptions import ClientError
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from tip_common import docx_versions as ver
from app.services import package_workflow as wf
from app.services.certificate_files import DOCX_CONTENT_TYPE
from tip_common.docx_text_blocks import DocxFormatError, apply_text_changes, extract_text_blocks
from app.services.package_file_storage import replace_package_file_bytes
from app.services.package_file_utils import resolve_package_file
from tip_common.audit import record_audit_event
from tip_common.event_scope import assert_event_access
from tip_common.roles import can_review_procedure, can_submit_packages, can_validate_final
from tip_common.security import AuthenticatedUser, get_current_user
from tip_common.storage import get_object_storage

logger = logging.getLogger(__name__)

packages_router = APIRouter()
certificates_router = APIRouter()


class BlockChange(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    text: str = Field(max_length=20000)


class SaveBlocksPayload(BaseModel):
    blocks: list[BlockChange] = Field(max_length=5000)
    base_version: int | None = None


class RestorePayload(BaseModel):
    version: int = 1


@dataclass
class _Target:
    kind: str
    entity_id: str
    event_id: str
    storage_key: str
    filename: str
    lock_reason: str | None
    job: dict | None = None
    template_code: str | None = None
    member: str | None = None  # .docx dans un ZIP de certificats

    @property
    def ver_key(self) -> str:
        return f"{self.storage_key}#{self.member}" if self.member else self.storage_key


def _can_edit_role(user: AuthenticatedUser) -> bool:
    roles = list(user.roles)
    return bool(
        getattr(user, "is_admin", False)
        or can_submit_packages(roles)
        or can_review_procedure(roles)
        or can_validate_final(roles)
    )


def _assert_docx(filename: str) -> None:
    if not filename.lower().endswith(".docx"):
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "?"
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=(
                f"L'édition en ligne ne prend en charge que les fichiers .docx (ce fichier est en .{ext}). "
                "Téléchargez-le pour le modifier dans Word."
            ),
        )


async def _package_target(db: AsyncSession, job_id: UUID, file_id: str, user: AuthenticatedUser) -> _Target:
    job = await wf._get_job_row(db, job_id)
    if job["status"] != "completed":
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Paquet non généré")
    assert_event_access(user, job.get("organizer_responsible_user_id"))
    code = await wf.resolve_template_code(db, job_id, file_id)
    key, filename = resolve_package_file(job, code)
    lock = None
    if (job.get("workflow_status") or "generated") == "approved":
        lock = "Paquet approuvé : l'édition est verrouillée."
    return _Target("generation_job", str(job_id), str(job["event_id"]), key, filename.rsplit("/", 1)[-1], lock, job, code)


async def _certificate_target(
    db: AsyncSession, generation_id: UUID, user: AuthenticatedUser, member: str | None = None
) -> _Target:
    row = (
        await db.execute(
            text(
                """
                SELECT g.id, g.event_id, g.storage_key, g.filename, e.organizer_responsible_user_id
                FROM docgen.certificate_generations g
                JOIN events.events e ON e.id = g.event_id
                WHERE g.id = :id
                """
            ),
            {"id": str(generation_id)},
        )
    ).mappings().one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Génération introuvable")
    assert_event_access(user, row["organizer_responsible_user_id"])
    if member and (not row["filename"].lower().endswith(".zip") or "/" in member or ".." in member):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Fichier du ZIP invalide")
    return _Target(
        "certificate_generation", str(generation_id), str(row["event_id"]), row["storage_key"],
        member or row["filename"], None, member=member,
    )


def _download(target: _Target) -> bytes:
    try:
        data = get_object_storage(get_settings()).download_bytes(target.storage_key)
    except ClientError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fichier absent du stockage.") from exc
    if target.member:
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                return zf.read(target.member)
        except KeyError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fichier absent du ZIP.") from exc
    return data


def _store(target: _Target, data: bytes) -> None:
    """Écrit le .docx courant (remplace le membre du ZIP pour les certificats)."""
    storage = get_object_storage(get_settings())
    if not target.member:
        storage.upload_bytes(target.storage_key, data, content_type=DOCX_CONTENT_TYPE)
        return
    src = zipfile.ZipFile(io.BytesIO(storage.download_bytes(target.storage_key)))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as out:
        for info in src.infolist():
            out.writestr(info.filename, data if info.filename == target.member else src.read(info.filename))
    storage.upload_bytes(target.storage_key, buf.getvalue(), content_type="application/zip")


def _versions_payload(target: _Target) -> dict:
    index = ver.load_index(get_object_storage(get_settings()), target.ver_key)
    return {"version": ver.current_version(index), "versions": ver.list_versions(index)}


async def _get_blocks(target: _Target, user: AuthenticatedUser) -> dict:
    if not target.member and target.filename.lower().endswith(".zip"):
        data = _download(target)
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            members = sorted(n for n in zf.namelist() if n.lower().endswith(".docx") and "/" not in n)
        return {
            "filename": target.filename, "editable": _can_edit_role(user), "lock_reason": None,
            "blocks": [], "members": members, "version": 1, "versions": [],
        }
    _assert_docx(target.filename)
    data = _download(target)
    try:
        blocks = extract_text_blocks(data)
    except DocxFormatError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    reason = target.lock_reason
    if reason is None and not _can_edit_role(user):
        reason = "Votre rôle ne permet pas de modifier ce document."
    return {
        "filename": target.filename,
        "editable": reason is None,
        "lock_reason": reason,
        "blocks": blocks,
        **_versions_payload(target),
    }


async def _write_new_bytes(
    db: AsyncSession, target: _Target, user: AuthenticatedUser, new_bytes: bytes, original: bytes,
    changed: int, label: str | None, action: str, extra: dict,
) -> dict:
    settings = get_settings()
    storage = get_object_storage(settings)
    actor = f"{user.prenom} {user.nom}".strip()
    index = ver.record_new_version(
        storage, target.ver_key, original_bytes=original, new_bytes=new_bytes,
        author=actor, changed_blocks=changed, label=label, content_type=DOCX_CONTENT_TYPE,
    )
    if target.job is not None:
        # écrase le fichier courant, incrémente la révision, reconstruit le ZIP du paquet
        await replace_package_file_bytes(db, settings, target.job, target.template_code, new_bytes, rebuild_zip=True)
    else:
        _store(target, new_bytes)
    await record_audit_event(
        db, actor_id=user.id, action=action, entity_type=target.kind, entity_id=target.entity_id,
        payload={
            "event_id": target.event_id, "filename": target.filename, "version": ver.current_version(index),
            "changed_blocks": changed, "actor_name": actor, **extra,
        },
    )
    await db.commit()
    return {"version": ver.current_version(index), "changed": changed, "versions": ver.list_versions(index)}


async def _save(db, target: _Target, user, payload: SaveBlocksPayload) -> dict:
    _assert_docx(target.filename)
    if not _can_edit_role(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Modification non autorisée")
    if target.lock_reason:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=target.lock_reason)
    index = ver.load_index(get_object_storage(get_settings()), target.ver_key)
    if payload.base_version is not None and payload.base_version != ver.current_version(index):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Le document a été modifié entre-temps. Rechargez-le avant d'enregistrer.",
        )
    original = _download(target)
    try:
        new_bytes, changed, unknown = apply_text_changes(original, {b.id: b.text for b in payload.blocks})
    except DocxFormatError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    if unknown:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Blocs inconnus : {', '.join(unknown[:5])}")
    if changed == 0:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Aucune modification à enregistrer.")
    return await _write_new_bytes(db, target, user, new_bytes, original, changed, None, f"{_prefix(target)}.text_edit", {})


async def _restore(db, target: _Target, user, payload: RestorePayload) -> dict:
    if not _can_edit_role(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Modification non autorisée")
    if target.lock_reason:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=target.lock_reason)
    storage = get_object_storage(get_settings())
    index = ver.load_index(storage, target.ver_key)
    if payload.version == ver.current_version(index):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Cette version est déjà la version courante.")
    old = ver.read_version(storage, target.ver_key, payload.version)
    if old is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version introuvable")
    label = "Original restauré" if payload.version == 1 else f"Restauration de la version {payload.version}"
    return await _write_new_bytes(
        db, target, user, old, _download(target), 0, label, f"{_prefix(target)}.text_restore",
        {"restored_from": payload.version},
    )


def _prefix(target: _Target) -> str:
    return "workflow_file" if target.kind == "generation_job" else "certificate"


# ---- paquets : /generations/{job_id}/files/{file_id}/... ----

@packages_router.get("/{job_id}/files/{file_id:path}/text-blocks")
async def package_text_blocks(job_id: UUID, file_id: str, user: AuthenticatedUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
    return await _get_blocks(await _package_target(db, job_id, file_id, user), user)


@packages_router.put("/{job_id}/files/{file_id:path}/text-blocks")
async def package_save_text_blocks(job_id: UUID, file_id: str, payload: SaveBlocksPayload, user: AuthenticatedUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
    return await _save(db, await _package_target(db, job_id, file_id, user), user, payload)


@packages_router.get("/{job_id}/files/{file_id:path}/versions")
async def package_versions(job_id: UUID, file_id: str, user: AuthenticatedUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
    return _versions_payload(await _package_target(db, job_id, file_id, user))


@packages_router.post("/{job_id}/files/{file_id:path}/restore-version")
async def package_restore(job_id: UUID, file_id: str, payload: RestorePayload, user: AuthenticatedUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
    return await _restore(db, await _package_target(db, job_id, file_id, user), user, payload)


# ---- certificats : /certificates/generations/{generation_id}/... ----

@certificates_router.get("/generations/{generation_id}/text-blocks")
async def certificate_text_blocks(generation_id: UUID, member: str | None = Query(None), user: AuthenticatedUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
    return await _get_blocks(await _certificate_target(db, generation_id, user, member), user)


@certificates_router.put("/generations/{generation_id}/text-blocks")
async def certificate_save_text_blocks(generation_id: UUID, payload: SaveBlocksPayload, member: str | None = Query(None), user: AuthenticatedUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
    return await _save(db, await _certificate_target(db, generation_id, user, member), user, payload)


@certificates_router.get("/generations/{generation_id}/versions")
async def certificate_versions(generation_id: UUID, member: str | None = Query(None), user: AuthenticatedUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
    return _versions_payload(await _certificate_target(db, generation_id, user, member))


@certificates_router.post("/generations/{generation_id}/restore-version")
async def certificate_restore(generation_id: UUID, payload: RestorePayload, member: str | None = Query(None), user: AuthenticatedUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
    return await _restore(db, await _certificate_target(db, generation_id, user, member), user, payload)


@certificates_router.get("/generations/{generation_id}/docx-file")
async def certificate_docx_file(generation_id: UUID, member: str | None = Query(None), user: AuthenticatedUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> Response:
    """.docx courant (fichier seul ou membre d'un ZIP) pour la visionneuse."""
    target = await _certificate_target(db, generation_id, user, member)
    _assert_docx(target.filename)
    return Response(content=_download(target), media_type=DOCX_CONTENT_TYPE, headers={"Cache-Control": "no-store"})
