"""Historique des versions d'un .docx édité en ligne (stockage objet, fichier annexe JSON).

Pour un fichier stocké sous ``KEY``, les versions sont ``KEY.versions/vN.docx`` et l'index
``KEY.versions/index.json``. La version 1 est l'original ; la version courante est le fichier ``KEY``.
Les versions ne sont jamais supprimées : restaurer crée une nouvelle version.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from tip_common.storage import ObjectStorage


def _index_key(key: str) -> str:
    return f"{key}.versions/index.json"


def _version_key(key: str, n: int) -> str:
    return f"{key}.versions/v{n}.docx"


def load_index(storage: ObjectStorage, key: str) -> dict[str, Any]:
    try:
        return json.loads(storage.download_bytes(_index_key(key)).decode("utf-8"))
    except Exception:  # noqa: BLE001
        return {"current": 1, "versions": []}


def _save_index(storage: ObjectStorage, key: str, index: dict[str, Any]) -> None:
    storage.upload_bytes(
        _index_key(key), json.dumps(index, ensure_ascii=False).encode("utf-8"), content_type="application/json"
    )


def current_version(index: dict[str, Any]) -> int:
    return int(index.get("current") or 1)


def list_versions(index: dict[str, Any]) -> list[dict[str, Any]]:
    versions = list(index.get("versions") or [])
    if not versions:
        versions = [{"version": 1, "label": "Original", "created_at": None, "author": None, "changed_blocks": 0}]
    cur = current_version(index)
    return [{**v, "is_current": v["version"] == cur} for v in versions]


def record_new_version(
    storage: ObjectStorage,
    key: str,
    *,
    original_bytes: bytes,
    new_bytes: bytes,
    author: str,
    changed_blocks: int,
    label: str | None = None,
    content_type: str,
) -> dict[str, Any]:
    """Archive l'original (v1) au premier enregistrement, archive la nouvelle version, met à jour l'index."""
    index = load_index(storage, key)
    versions = list(index.get("versions") or [])
    if not versions:
        storage.upload_bytes(_version_key(key, 1), original_bytes, content_type=content_type)
        versions.append({"version": 1, "label": "Original", "created_at": None, "author": None, "changed_blocks": 0})
    n = max(v["version"] for v in versions) + 1
    storage.upload_bytes(_version_key(key, n), new_bytes, content_type=content_type)
    versions.append(
        {
            "version": n,
            "label": label or f"Version {n}",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "author": author,
            "changed_blocks": changed_blocks,
        }
    )
    index = {"current": n, "versions": versions}
    _save_index(storage, key, index)
    return index


def read_version(storage: ObjectStorage, key: str, n: int) -> bytes | None:
    index = load_index(storage, key)
    if not any(v["version"] == n for v in index.get("versions") or []):
        return None
    return storage.download_bytes(_version_key(key, n))
