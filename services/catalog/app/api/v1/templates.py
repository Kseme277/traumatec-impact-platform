from typing import Literal
from uuid import UUID

from botocore.exceptions import ClientError
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import JSONResponse, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.models.catalog import EventProfile, PackageTemplate
from app.schemas.catalog import (
    PackageTemplateResponse,
    TemplateEditorConfigResponse,
    TemplateUploadResponse,
    TemplateVariablesGuideResponse,
)
from app.services.onlyoffice import (
    build_editor_config,
    handle_onlyoffice_callback,
    is_onlyoffice_supported,
    onlyoffice_file_response,
    verify_access_token,
)
from app.services.template_field_analysis import analyze_template_in_db
from app.services.template_files import (
    download_template_bytes,
    get_template_or_404,
    replace_template_file,
)
from pydantic import BaseModel, Field
from tip_common import docx_versions as ver
from tip_common.audit import record_audit_event
from tip_common.docx_text_blocks import DocxFormatError, apply_text_changes, extract_text_blocks
from tip_common.redis_cache import cached_call
from tip_common.roles import can_submit_packages
from tip_common.storage import get_object_storage
from tip_common.security import AuthenticatedUser, get_current_user, require_admin

router = APIRouter()


async def _audit(db, user, action: str, entity_id: str, **payload) -> None:
    await record_audit_event(
        db,
        actor_id=user.id,
        action=action,
        entity_type="catalog",
        entity_id=entity_id,
        payload={**payload, "actor_name": f"{user.prenom} {user.nom}".strip()},
    )


@router.get("/variables-guide", response_model=TemplateVariablesGuideResponse)
async def template_variables_guide(
    locale: str = Query(default="fr", description="fr | en"),
    _: AuthenticatedUser = Depends(get_current_user),
) -> TemplateVariablesGuideResponse:
    """Registre des variables reconnues à la génération (placeholders + champs événement)."""
    from tip_common.variable_registry import build_variables_guide

    payload = build_variables_guide(locale=locale)
    return TemplateVariablesGuideResponse.model_validate(payload)


async def _list_templates_impl(
    db: AsyncSession,
    *,
    theme: str | None,
    package_type: str | None,
    bundle_id: UUID | None,
) -> list[PackageTemplate]:
    query = select(PackageTemplate).where(PackageTemplate.is_active.is_(True))
    result = await db.execute(query)
    items = list(result.scalars().all())
    if theme:
        items = [t for t in items if theme in (t.preparation_themes or [])]
    if package_type:
        code = package_type.upper().replace("-", "_")
        by_meta = [
            t
            for t in items
            if (t.placeholders or {}).get("package_type") == code
        ]
        if by_meta:
            items = by_meta
        else:
            profile_result = await db.execute(
                select(EventProfile).where(
                    EventProfile.package_type == code,
                    EventProfile.is_active.is_(True),
                )
            )
            profile = profile_result.scalar_one_or_none()
            if profile and profile.package_template_ids:
                allowed = {str(tid) for tid in profile.package_template_ids}
                items = [t for t in items if str(t.id) in allowed]
    if bundle_id:
        bid = str(bundle_id)
        items = [t for t in items if (t.placeholders or {}).get("bundle_id") == bid]
    items.sort(
        key=lambda t: (t.placeholders or {}).get("package_file_order", 0),
    )
    return items


@router.get("/", response_model=list[PackageTemplateResponse])
async def list_templates(
    theme: str | None = Query(default=None, description="pbo | operatory | iec"),
    package_type: str | None = Query(default=None, description="OP_S, PBO_S, IEC_S, OP_C, …"),
    bundle_id: UUID | None = Query(default=None),
    _: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PackageTemplateResponse]:
    settings = get_settings()
    key_parts = {
        "theme": theme,
        "package_type": package_type,
        "bundle_id": str(bundle_id) if bundle_id else None,
    }
    async def _load() -> list[PackageTemplateResponse]:
        items = await _list_templates_impl(db, theme=theme, package_type=package_type, bundle_id=bundle_id)
        return [PackageTemplateResponse.model_validate(item) for item in items]

    return await cached_call(
        redis_url=settings.redis_url,
        namespace="catalog:templates",
        key_parts=key_parts,
        ttl_seconds=settings.cache_ttl_seconds,
        enabled=settings.cache_enabled,
        factory=_load,
        serialize=lambda items: [item.model_dump(mode="json") for item in items],
        deserialize=lambda data: [PackageTemplateResponse.model_validate(item) for item in data],
    )


@router.post("/{template_id}/analyze-fields")
async def analyze_template_fields_endpoint(
    template_id: UUID,
    _: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Relance l'analyse IA (NVIDIA ou règles) des champs à remplacer pour un template."""
    settings = get_settings()
    try:
        return await analyze_template_in_db(db, settings, template_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Analyse impossible : {exc}",
        ) from exc


@router.delete("/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deactivate_template(
    template_id: UUID,
    user: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    template = await db.get(PackageTemplate, template_id)
    if template is None or not template.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fichier introuvable")
    template.is_active = False
    await _audit(db, user, "catalog.template_deactivate", str(template_id))
    await db.commit()


@router.get("/{template_id}/editor-config", response_model=TemplateEditorConfigResponse)
async def template_editor_config(
    template_id: UUID,
    mode: Literal["view", "edit"] = "view",
    user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TemplateEditorConfigResponse:
    settings = get_settings()
    try:
        template = await get_template_or_404(db, template_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    if not is_onlyoffice_supported(template):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Format non supporté. Utilisez Word (.doc, .docx, .odt) ou Excel (.xlsx, .xls).",
        )
    if mode == "edit" and not user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Édition réservée aux administrateurs.",
        )
    try:
        payload = build_editor_config(
            settings,
            template,
            mode=mode,
            user_id=str(user.id),
            user_name=f"{user.prenom} {user.nom}".strip(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return TemplateEditorConfigResponse(
        document_server_url=payload["documentServerUrl"],
        config=payload["config"],
    )


@router.get("/{template_id}/onlyoffice-file")
async def onlyoffice_template_file(
    template_id: UUID,
    token: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> Response:
    settings = get_settings()
    if not verify_access_token(settings, template_id, "file", token):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Jeton ONLYOFFICE invalide")

    try:
        template = await get_template_or_404(db, template_id)
        data, filename, content_type = await onlyoffice_file_response(settings, template)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ClientError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Fichier absent du stockage.",
        ) from exc

    return Response(
        content=data,
        media_type=content_type,
        headers={"Content-Disposition": f'inline; filename="{filename}"'},
    )


@router.post("/{template_id}/onlyoffice-callback")
async def onlyoffice_template_callback(
    template_id: UUID,
    request: Request,
    token: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> JSONResponse:
    settings = get_settings()
    if not verify_access_token(settings, template_id, "callback", token):
        return JSONResponse({"error": 1}, status_code=status.HTTP_403_FORBIDDEN)

    template = await get_template_or_404(db, template_id)
    try:
        body = await request.json()
    except Exception:
        return JSONResponse({"error": 1})

    try:
        result = await handle_onlyoffice_callback(db, settings, template, body)
        return JSONResponse(result)
    except Exception as exc:
        logger = __import__("logging").getLogger(__name__)
        logger.exception("ONLYOFFICE callback échec template=%s: %s", template_id, exc)
        return JSONResponse({"error": 1})


@router.get("/{template_id}/download")
async def download_template(
    template_id: UUID,
    _: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    settings = get_settings()
    template: PackageTemplate | None = None
    try:
        template = await get_template_or_404(db, template_id)
        data, filename, content_type = await download_template_bytes(settings, template)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in {"NoSuchKey", "404", "NotFound"}:
            storage_path = template.file_path if template else str(template_id)
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=(
                    f"Fichier absent du stockage ({storage_path}). "
                    "Réimportez le paquet ZIP ou remplacez le fichier."
                ),
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Téléchargement impossible depuis le stockage.",
        ) from exc

    return Response(
        content=data,
        media_type=content_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.put("/{template_id}/file", response_model=TemplateUploadResponse)
async def replace_template(
    template_id: UUID,
    file: UploadFile = File(...),
    _: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> TemplateUploadResponse:
    settings = get_settings()
    try:
        template = await replace_template_file(
            db, settings, template_id=template_id, file=file
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Remplacement impossible : {exc}",
        ) from exc

    return TemplateUploadResponse(
        template=template,
        message=f"Fichier du template {template.code} mis à jour.",
    )


# ---- édition en ligne (blocs de texte) ----

_DOCX_CT = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


class _BlockChange(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    text: str = Field(max_length=20000)


class _SaveBlocks(BaseModel):
    blocks: list[_BlockChange] = Field(max_length=5000)
    base_version: int | None = None


class _Restore(BaseModel):
    version: int = 1


def _can_edit(user: AuthenticatedUser) -> bool:
    return bool(getattr(user, "is_admin", False) or can_submit_packages(list(user.roles)))


async def _docx_template(db: AsyncSession, template_id: UUID) -> tuple[PackageTemplate, str]:
    template = await db.get(PackageTemplate, template_id)
    if template is None or not template.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fichier introuvable")
    meta = template.placeholders or {}
    filename = meta.get("source_file") or template.file_path.rsplit("/", 1)[-1]
    if not template.file_path.lower().endswith(".docx") or not str(filename).lower().endswith(".docx"):
        ext = str(filename).rsplit(".", 1)[-1].lower() if "." in str(filename) else "?"
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=(
                f"L'édition en ligne ne prend en charge que les fichiers .docx (ce fichier est en .{ext}). "
                "Téléchargez-le pour le modifier dans Word."
            ),
        )
    return template, str(filename)


def _tpl_download(template: PackageTemplate) -> bytes:
    try:
        return get_object_storage(get_settings()).download_bytes(template.file_path)
    except ClientError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fichier absent du stockage.") from exc


def _tpl_versions(template: PackageTemplate) -> dict:
    index = ver.load_index(get_object_storage(get_settings()), template.file_path)
    return {"version": ver.current_version(index), "versions": ver.list_versions(index)}


@router.get("/{template_id}/text-blocks")
async def template_text_blocks(
    template_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    template, filename = await _docx_template(db, template_id)
    try:
        blocks = extract_text_blocks(_tpl_download(template))
    except DocxFormatError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    editable = _can_edit(user)
    return {
        "filename": filename,
        "editable": editable,
        "lock_reason": None if editable else "Réservé aux administrateurs et au support.",
        "blocks": blocks,
        **_tpl_versions(template),
    }


@router.get("/{template_id}/versions")
async def template_versions(
    template_id: UUID,
    _: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    template, _f = await _docx_template(db, template_id)
    return _tpl_versions(template)


async def _commit_version(
    db: AsyncSession, user: AuthenticatedUser, template: PackageTemplate, filename: str,
    new_bytes: bytes, original: bytes, changed: int, label: str | None, action: str, extra: dict,
) -> dict:
    storage = get_object_storage(get_settings())
    actor = f"{user.prenom} {user.nom}".strip()
    index = ver.record_new_version(
        storage, template.file_path, original_bytes=original, new_bytes=new_bytes,
        author=actor, changed_blocks=changed, label=label, content_type=_DOCX_CT,
    )
    storage.upload_bytes(template.file_path, new_bytes, content_type=_DOCX_CT)
    template.version += 1
    await record_audit_event(
        db, actor_id=user.id, action=action, entity_type="package_template", entity_id=str(template.id),
        payload={"code": template.code, "filename": filename, "file_version": ver.current_version(index),
                 "changed_blocks": changed, "actor_name": actor, **extra},
    )
    await db.commit()
    return {"version": ver.current_version(index), "changed": changed, "versions": ver.list_versions(index)}


@router.put("/{template_id}/text-blocks")
async def template_save_text_blocks(
    template_id: UUID,
    payload: _SaveBlocks,
    user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if not _can_edit(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Réservé aux administrateurs et au support.")
    template, filename = await _docx_template(db, template_id)
    storage = get_object_storage(get_settings())
    index = ver.load_index(storage, template.file_path)
    if payload.base_version is not None and payload.base_version != ver.current_version(index):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Le document a été modifié entre-temps. Rechargez-le avant d'enregistrer.",
        )
    original = _tpl_download(template)
    try:
        new_bytes, changed, unknown = apply_text_changes(original, {b.id: b.text for b in payload.blocks})
    except DocxFormatError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    if unknown:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Blocs inconnus : {', '.join(unknown[:5])}")
    if changed == 0:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Aucune modification à enregistrer.")
    return await _commit_version(db, user, template, filename, new_bytes, original, changed, None, "template.text_edit", {})


@router.post("/{template_id}/restore-version")
async def template_restore_version(
    template_id: UUID,
    payload: _Restore,
    user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if not _can_edit(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Réservé aux administrateurs et au support.")
    template, filename = await _docx_template(db, template_id)
    storage = get_object_storage(get_settings())
    index = ver.load_index(storage, template.file_path)
    if payload.version == ver.current_version(index):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Cette version est déjà la version courante.")
    old = ver.read_version(storage, template.file_path, payload.version)
    if old is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version introuvable")
    label = "Original restauré" if payload.version == 1 else f"Restauration de la version {payload.version}"
    return await _commit_version(
        db, user, template, filename, old, _tpl_download(template), 0, label,
        "template.text_restore", {"restored_from": payload.version},
    )
