"""Clés d'API : permettent à un système externe (Moodle, SurveyMonkey, n8n, Zapier…) d'appeler la plateforme.

La clé complète n'est montrée qu'une fois (création ou régénération) ; seul son empreinte SHA-256 est conservée.
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from tip_common.audit import record_audit_event
from tip_common.security import AuthenticatedUser, require_admin

router = APIRouter()

SCOPES = {
    "participation:write": "Mettre à jour la participation en ligne (cours, enquête) d'un participant",
}
KEY_PREFIX = "tip_live_"


def hash_key(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def new_key() -> str:
    return KEY_PREFIX + secrets.token_urlsafe(30)


def _row(r: Any) -> dict[str, Any]:
    d = dict(r)
    d["id"] = str(d["id"])
    d["masked"] = f"{d.pop('key_prefix')}{'*' * 10}{d.pop('key_last4')}"
    for k in ("created_at", "last_used_at"):
        d[k] = d[k].isoformat() if isinstance(d[k], datetime) else None
    d["scopes"] = list(d["scopes"] or [])
    d.pop("key_hash", None)
    return d


class CreateKey(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    scopes: list[str] = Field(default_factory=lambda: ["participation:write"])


class PatchKey(BaseModel):
    enabled: bool


async def _audit(db: AsyncSession, user: AuthenticatedUser, action: str, key_id: str, **payload: Any) -> None:
    await record_audit_event(db, actor_id=user.id, action=action, entity_type="api_key", entity_id=key_id,
                             payload={**payload, "actor_name": f"{user.prenom} {user.nom}".strip()})


@router.get("")
async def list_keys(_: AuthenticatedUser = Depends(require_admin), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    rows = (await db.execute(text("SELECT id, name, key_prefix, key_last4, scopes, enabled, created_at, last_used_at FROM events.api_keys ORDER BY created_at DESC"))).mappings().all()
    return {"items": [_row(r) for r in rows], "scopes": SCOPES}


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_key(payload: CreateKey, user: AuthenticatedUser = Depends(require_admin), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    scopes = [s for s in dict.fromkeys(payload.scopes) if s in SCOPES]
    if not scopes:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Choisissez au moins une permission")
    key = new_key()
    row = (
        await db.execute(
            text("""INSERT INTO events.api_keys (name, key_prefix, key_last4, key_hash, scopes, created_by)
                    VALUES (:n, :p, :l, :h, :s, :u) RETURNING id, name, key_prefix, key_last4, scopes, enabled, created_at, last_used_at"""),
            {"n": payload.name.strip(), "p": KEY_PREFIX, "l": key[-4:], "h": hash_key(key), "s": scopes, "u": user.id},
        )
    ).mappings().one()
    await _audit(db, user, "api_key.create", str(row["id"]), name=payload.name.strip(), scopes=scopes)
    await db.commit()
    return {**_row(row), "key": key}  # seule occasion de voir la clé complète


@router.post("/{key_id}/regenerate")
async def regenerate_key(key_id: UUID, user: AuthenticatedUser = Depends(require_admin), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    key = new_key()
    row = (
        await db.execute(
            text("""UPDATE events.api_keys SET key_hash = :h, key_last4 = :l, last_used_at = NULL WHERE id = :i
                    RETURNING id, name, key_prefix, key_last4, scopes, enabled, created_at, last_used_at"""),
            {"h": hash_key(key), "l": key[-4:], "i": key_id},
        )
    ).mappings().one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Clé introuvable")
    await _audit(db, user, "api_key.regenerate", str(key_id), name=row["name"])
    await db.commit()
    return {**_row(row), "key": key}


@router.patch("/{key_id}")
async def toggle_key(key_id: UUID, payload: PatchKey, user: AuthenticatedUser = Depends(require_admin), db: AsyncSession = Depends(get_db)) -> dict[str, bool]:
    res = await db.execute(text("UPDATE events.api_keys SET enabled = :e WHERE id = :i"), {"e": payload.enabled, "i": key_id})
    if not res.rowcount:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Clé introuvable")
    await _audit(db, user, "api_key.enable" if payload.enabled else "api_key.disable", str(key_id))
    await db.commit()
    return {"enabled": payload.enabled}


@router.delete("/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_key(key_id: UUID, user: AuthenticatedUser = Depends(require_admin), db: AsyncSession = Depends(get_db)) -> None:
    res = await db.execute(text("DELETE FROM events.api_keys WHERE id = :i"), {"i": key_id})
    if not res.rowcount:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Clé introuvable")
    await _audit(db, user, "api_key.delete", str(key_id))
    await db.commit()


def require_api_key(scope: str):
    """Dépendance : authentifie un appel externe par l'en-tête X-API-Key (clé active, avec la permission demandée)."""

    async def _dep(x_api_key: str | None = Header(None), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
        if not x_api_key or not x_api_key.startswith(KEY_PREFIX):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Clé d'API manquante ou invalide")
        row = (
            await db.execute(text("SELECT id, name, scopes, enabled FROM events.api_keys WHERE key_hash = :h"), {"h": hash_key(x_api_key)})
        ).mappings().one_or_none()
        if row is None or not row["enabled"]:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Clé d'API manquante ou invalide")
        if scope not in (row["scopes"] or []):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cette clé n'a pas la permission requise")
        await db.execute(text("UPDATE events.api_keys SET last_used_at = now() WHERE id = :i"), {"i": row["id"]})
        return dict(row)

    return _dep
