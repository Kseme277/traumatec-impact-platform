"""Fichiers des certificats générés : types MIME et téléchargement depuis le stockage."""

from __future__ import annotations

from app.core.config import Settings
from tip_common.storage import get_object_storage

DOCX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
ZIP_CONTENT_TYPE = "application/zip"


def download_certificate_bytes(settings: Settings, storage_key: str) -> bytes:
    storage = get_object_storage(settings)
    return storage.download_bytes(storage_key)
