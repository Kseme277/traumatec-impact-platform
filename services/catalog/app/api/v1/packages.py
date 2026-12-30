import asyncio
import os
import re
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from tip_common.audit import record_audit_event
from app.core.config import get_settings
from app.core.database import get_db
from app.models.catalog import PackageActivityCategory, PackageBundle, PackageTypeDefinition
from app.core.database import AsyncSessionLocal
from app.schemas.catalog import (
    PackageActivityCategoryCreate,
    PackageActivityCategoryResponse,
    PackageBundleResponse,
    PackageCatalogResponse,
    PackageImportJobProgressResponse,
    PackageImportJobStartResponse,
    PackageTypeDefinitionCreate,
    PackageTypeDefinitionResponse,
    PackageTypeDefinitionUpdate,
)
from app.services.package_import import (
    activate_package_bundle,
    bootstrap_system_packages,
    delete_package_bundle,
    export_bundle_zip,
    export_package_type_zip,
)
from app.services.package_import_jobs import package_import_job_store, run_package_import_job
from app.services.package_type_catalog import (
    BUILTIN_ACTIVITY_KINDS,
    count_types_in_category,
    get_activity_category_label,
    get_package_catalog,
    get_valid_activity_kind_codes,
    list_custom_activity_categories,
    list_custom_package_types,
    normalize_category_code,
)
from tip_common.package_types import PACKAGE_TYPE_SPECS
from tip_common.security import AuthenticatedUser, get_current_user, require_admin
from tip_common.upload_validation import read_validated_zip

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


@router.get("/types", response_model=PackageCatalogResponse)
async def list_event_package_types(
    _: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PackageCatalogResponse:
    catalog = await get_package_catalog(db)
    return PackageCatalogResponse(**catalog)


@router.get("/categories", response_model=list[PackageActivityCategoryResponse])
async def list_package_activity_categories(
    _: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> list[PackageActivityCategory]:
    return await list_custom_activity_categories(db)


@router.post("/categories", response_model=PackageActivityCategoryResponse, status_code=status.HTTP_201_CREATED)
async def create_package_activity_category(
    payload: PackageActivityCategoryCreate,
    user: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> PackageActivityCategory:
    code = normalize_category_code(payload.code)
    if code in BUILTIN_ACTIVITY_KINDS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"La catégorie {code} existe déjà (système).",
        )
    if not re.match(r"^[a-z][a-z0-9_]{1,31}$", code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Code invalide (minuscules, chiffres et _ uniquement).",
        )

    existing = await db.execute(select(PackageActivityCategory).where(PackageActivityCategory.code == code))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"La catégorie {code} existe déjà.")

    row = PackageActivityCategory(
        code=code,
        label=payload.label.strip(),
        sort_order=payload.sort_order,
    )
    db.add(row)
    await _audit(db, user, "catalog.category_create", code)
    await db.commit()
    await db.refresh(row)
    return row


@router.delete("/categories/{code}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_package_activity_category(
    code: str,
    user: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    normalized = normalize_category_code(code)
    if normalized in BUILTIN_ACTIVITY_KINDS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Les catégories système ne peuvent pas être supprimées.",
        )

    result = await db.execute(select(PackageActivityCategory).where(PackageActivityCategory.code == normalized))
    row = result.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Catégorie introuvable.")

    type_count = await count_types_in_category(db, normalized)
    if type_count > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Impossible : {type_count} type(s) utilisent encore cette catégorie.",
        )

    await db.delete(row)
    await _audit(db, user, "catalog.category_delete", code)
    await db.commit()


@router.get("/types/custom", response_model=list[PackageTypeDefinitionResponse])
async def list_custom_package_type_definitions(
    _: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> list[PackageTypeDefinition]:
    return await list_custom_package_types(db)


@router.post("/types", response_model=PackageTypeDefinitionResponse, status_code=status.HTTP_201_CREATED)
async def create_package_type_definition(
    payload: PackageTypeDefinitionCreate,
    user: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> PackageTypeDefinition:
    code = payload.code.strip().upper().replace("-", "_").replace(" ", "_")
    if code in PACKAGE_TYPE_SPECS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Le type {code} existe déjà dans le catalogue système.",
        )

    existing = await db.execute(select(PackageTypeDefinition).where(PackageTypeDefinition.code == code))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Le type {code} existe déjà.")

    activity_kind = payload.activity_kind.strip().lower()
    valid_kinds = await get_valid_activity_kind_codes(db)
    if activity_kind not in valid_kinds:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Catégorie invalide.")

    defn = PackageTypeDefinition(
        code=code,
        label=payload.label.strip(),
        activity_kind=activity_kind,
        activity_label=payload.activity_label.strip()
        or await get_activity_category_label(db, activity_kind),
        title=payload.title.strip(),
        description=(payload.description or "").strip() or None,
        preparation_theme=payload.preparation_theme.strip().lower(),
        duration_days=payload.duration_days,
        sort_order=payload.sort_order,
    )
    db.add(defn)
    await _audit(db, user, "catalog.package_type_create", code)
    await db.commit()
    await db.refresh(defn)
    return defn


@router.put("/types/{code}", response_model=PackageTypeDefinitionResponse)
async def update_package_type_definition(
    code: str,
    payload: PackageTypeDefinitionUpdate,
    user: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> PackageTypeDefinition:
    normalized = code.strip().upper().replace("-", "_")
    if normalized in PACKAGE_TYPE_SPECS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Les types système ne peuvent pas être modifiés ici.",
        )

    result = await db.execute(select(PackageTypeDefinition).where(PackageTypeDefinition.code == normalized))
    defn = result.scalar_one_or_none()
    if not defn:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Type introuvable.")

    data = payload.model_dump(exclude_unset=True)
    if "activity_kind" in data:
        kind = data["activity_kind"].strip().lower()
        valid_kinds = await get_valid_activity_kind_codes(db)
        if kind not in valid_kinds:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Catégorie invalide.")
        data["activity_kind"] = kind
    for key, value in data.items():
        if isinstance(value, str):
            value = value.strip()
        setattr(defn, key, value)
    await _audit(db, user, "catalog.package_type_update", code)
    await db.commit()
    await db.refresh(defn)
    return defn


@router.delete("/types/{code}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_package_type_definition(
    code: str,
    user: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    normalized = code.strip().upper().replace("-", "_")
    if normalized in PACKAGE_TYPE_SPECS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Les types système ne peuvent pas être supprimés.",
        )

    result = await db.execute(select(PackageTypeDefinition).where(PackageTypeDefinition.code == normalized))
    defn = result.scalar_one_or_none()
    if not defn:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Type introuvable.")

    await db.delete(defn)
    await _audit(db, user, "catalog.package_type_delete", code)
    await db.commit()


@router.get("/bundles", response_model=list[PackageBundleResponse])
async def list_package_bundles(
    package_type: str | None = Query(default=None),
    _: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PackageBundle]:
    query = select(PackageBundle).order_by(
        PackageBundle.package_type,
        PackageBundle.version.desc(),
    )
    if package_type:
        query = query.where(PackageBundle.package_type == package_type.upper())
    result = await db.execute(query)
    return list(result.scalars().all())


def _upload_scan_use_ai() -> bool:
    return os.getenv("CATALOG_IMPORT_SCAN_USE_AI", "").strip().lower() in ("1", "true", "yes")


@router.post(
    "/upload",
    response_model=PackageImportJobStartResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def upload_package_zip(
    file: UploadFile = File(...),
    package_type: str | None = Form(default=None),
    notes: str | None = Form(default=None),
    activate: bool = Form(default=True),
    use_ai: bool = Form(default=False),
    user: AuthenticatedUser = Depends(require_admin),
) -> PackageImportJobStartResponse:
    if not file.filename or not file.filename.lower().endswith(".zip"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Fichier ZIP requis (.zip).",
        )

    raw = await read_validated_zip(file)

    use_ai = use_ai or _upload_scan_use_ai()
    job = await package_import_job_store.create(
        filename=file.filename,
        uploaded_by_id=user.id,
        use_ai=use_ai,
    )
    hint = package_type.upper().replace("-", "_") if package_type else None

    asyncio.create_task(
        run_package_import_job(
            AsyncSessionLocal,
            job_id=job.id,
            zip_bytes=raw,
            filename=file.filename,
            package_type_hint=hint,
            notes=notes,
            activate=activate,
            uploaded_by_id=user.id,
            use_ai=use_ai,
        )
    )

    return PackageImportJobStartResponse(job_id=job.id, filename=file.filename)


@router.get("/import-jobs/{job_id}", response_model=PackageImportJobProgressResponse)
async def get_package_import_job(job_id: UUID, _: AuthenticatedUser = Depends(require_admin)) -> PackageImportJobProgressResponse:
    """Suivi d'import paquet (administrateur)."""
    job = await package_import_job_store.get(job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import introuvable")

    progress = package_import_job_store.to_progress(job)
    return PackageImportJobProgressResponse(**progress)


@router.post("/bootstrap")
async def bootstrap_packages(
    force: bool = Form(default=False),
    user: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Importe les paquets depuis package-zips/ (système) s'ils ne sont pas déjà en base."""
    settings = get_settings()
    try:
        summaries = await bootstrap_system_packages(
            db,
            settings,
            uploaded_by_id=user.id,
            force=force,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Import système impossible : {exc}",
        ) from exc

    if not summaries:
        return {
            "imported": 0,
            "message": "Tous les paquets système sont déjà importés.",
        }
    types = ", ".join(s["package_type"] for s in summaries)
    return {
        "imported": len(summaries),
        "message": f"{len(summaries)} paquet(s) importé(s) : {types}.",
        "packages": summaries,
    }


@router.get("/types/{package_type}/download")
async def download_package_type_zip(
    package_type: str,
    _: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    settings = get_settings()
    try:
        data, filename = await export_package_type_zip(db, settings, package_type)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Export ZIP impossible : {exc}",
        ) from exc

    return Response(
        content=data,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/bundles/{bundle_id}/download")
async def download_bundle_zip(
    bundle_id: UUID,
    _: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    settings = get_settings()
    try:
        data, filename = await export_bundle_zip(db, settings, bundle_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Export ZIP impossible : {exc}",
        ) from exc

    return Response(
        content=data,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/bundles/{bundle_id}/activate", response_model=PackageBundleResponse)
async def activate_bundle(
    bundle_id: UUID,
    user: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> PackageBundle:
    settings = get_settings()
    try:
        bundle = await activate_package_bundle(db, settings, bundle_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    await _audit(db, user, "catalog.bundle_activate", str(bundle_id))
    await db.commit()
    return bundle


@router.delete("/bundles/{bundle_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_bundle(
    bundle_id: UUID,
    user: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    settings = get_settings()
    try:
        await delete_package_bundle(db, settings, bundle_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    await _audit(db, user, "catalog.bundle_delete", str(bundle_id))
    await db.commit()
