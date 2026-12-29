"""Aperçu fidèle : conversion d'un .docx en PDF (LibreOffice headless)."""

from __future__ import annotations

import logging
import zipfile
import io

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import Response

from app.services.docx_pdf_preview import (
    ConversionFailed,
    ConversionTimeout,
    SofficeUnavailable,
    docx_to_pdf,
)
from tip_common.security import AuthenticatedUser, get_current_user

logger = logging.getLogger(__name__)

router = APIRouter()

MAX_BYTES = 15 * 1024 * 1024
ALLOWED_ROLES = ("administrateur", "support_administratif", "controle_procedure", "validateur")


async def _require_preview_role(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
    if not user.has_any_role(*ALLOWED_ROLES):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Aperçu non autorisé pour ce rôle")
    return user


@router.post("/pdf")
async def preview_pdf(
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(_require_preview_role),
) -> Response:
    name = (file.filename or "").lower()
    if not name.endswith(".docx"):
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Seuls les fichiers .docx sont acceptés")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Fichier trop volumineux (15 Mo max)")
    if not data.startswith(b"PK\x03\x04") or not zipfile.is_zipfile(io.BytesIO(data)):
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Le fichier n'est pas un .docx valide")
    try:
        pdf, cached = await docx_to_pdf(data)
    except SofficeUnavailable:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Service d'aperçu indisponible (LibreOffice absent)")
    except ConversionTimeout:
        raise HTTPException(status.HTTP_504_GATEWAY_TIMEOUT, "Conversion trop longue")
    except ConversionFailed:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Conversion impossible pour ce document")
    logger.info("preview_pdf user=%s cached=%s", user.id, cached)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": 'inline; filename="apercu.pdf"', "Cache-Control": "private, no-store", "X-Preview-Cache": "hit" if cached else "miss"},
    )
