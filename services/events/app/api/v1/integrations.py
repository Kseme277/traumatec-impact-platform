"""Interconnexions (Moodle, SurveyMonkey) : configuration, liens par événement, suivi de participation et métriques.

Sans clé d'API configurée, le fournisseur est « non configuré » et le suivi se fait à la main (statut par participant) : les interfaces et
les métriques fonctionnent déjà. Les clés viennent uniquement de l'environnement (MOODLE_URL, MOODLE_TOKEN, SURVEYMONKEY_TOKEN), jamais de la base.
"""

from __future__ import annotations

from typing import Any, Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.scope_guard import event_scope_guard
from app.api.v1.api_keys import require_api_key
from app.core.config import get_settings
from app.core.database import get_db
from tip_common.audit import record_audit_event
from tip_common.http_security import rate_limit
from tip_common.secret_store import decrypt_secret, encrypt_secret
from tip_common.security import AuthenticatedUser, require_admin, require_support_or_admin

Provider = Literal["moodle", "surveymonkey"]

PROVIDERS: dict[str, dict[str, Any]] = {
    "moodle": {
        "name": "Moodle",
        "icon": "fas fa-graduation-cap",
        "description": "Formation en ligne : inscrire les participants à un cours et suivre l'achèvement et les notes.",
        "capabilities": ["enrol", "completion", "grades"],
    },
    "surveymonkey": {
        "name": "SurveyMonkey",
        "icon": "fas fa-poll",
        "description": "Évaluation de l'événement : envoyer l'enquête, suivre les réponses et la satisfaction.",
        "capabilities": ["invite", "responses", "satisfaction"],
    },
}

providers_router = APIRouter()
event_router = APIRouter(dependencies=[Depends(event_scope_guard)])


# Variables acceptées par fournisseur : nom → (secret ?, libellé court)
CREDENTIALS: dict[str, dict[str, bool]] = {
    "moodle": {"MOODLE_URL": False, "MOODLE_TOKEN": True},
    "surveymonkey": {"SURVEYMONKEY_TOKEN": True},
}


def _env_value(name: str) -> str:
    s = get_settings()
    return {"MOODLE_URL": s.moodle_url, "MOODLE_TOKEN": s.moodle_token, "SURVEYMONKEY_TOKEN": s.surveymonkey_token}.get(name, "") or ""


def _enc_secret() -> str:
    s = get_settings()
    return s.integrations_encryption_key or s.session_jwt_secret


async def _load_credentials(db: AsyncSession, provider: str) -> dict[str, dict[str, Any]]:
    """Valeurs effectives : saisie dans l'interface (chiffrée en base) sinon variable d'environnement."""
    rows = (await db.execute(text("SELECT name, value_enc FROM events.integration_credentials WHERE provider = :p"), {"p": provider})).all()
    stored = {r[0]: r[1] for r in rows}
    out: dict[str, dict[str, Any]] = {}
    for name, secret in CREDENTIALS[provider].items():
        value, source = "", None
        if name in stored:
            value = decrypt_secret(_enc_secret(), stored[name]) or ""
            source = "ui" if value else "ui_unreadable"
        if not value and _env_value(name):
            value, source = _env_value(name), "env"
        out[name] = {"value": value, "source": source if value or source == "ui_unreadable" else None, "secret": secret}
    return out


def _is_set(creds: dict[str, dict[str, Any]]) -> bool:
    return all(c["value"] for c in creds.values())


def _mask(c: dict[str, Any]) -> str:
    if not c["value"]:
        return ""
    return ("*" * 12 + c["value"][-4:]) if c["secret"] else c["value"]


def _check(provider: str) -> None:
    if provider not in PROVIDERS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fournisseur inconnu")


async def _enabled_map(db: AsyncSession) -> dict[str, bool]:
    rows = (await db.execute(text("SELECT provider, enabled FROM events.integration_settings"))).all()
    saved = {r[0]: r[1] for r in rows}
    return {pid: saved.get(pid, True) for pid in PROVIDERS}


@providers_router.get("/providers")
async def list_providers(_: AuthenticatedUser = Depends(require_support_or_admin), db: AsyncSession = Depends(get_db)) -> list[dict[str, Any]]:
    enabled = await _enabled_map(db)
    out = []
    for pid, meta in PROVIDERS.items():
        creds = await _load_credentials(db, pid)
        out.append(
            {
                "id": pid,
                **meta,
                "enabled": enabled[pid],
                "configured": _is_set(creds),
                "base_url": creds.get("MOODLE_URL", {}).get("value", "") if pid == "moodle" else "https://api.surveymonkey.com",
                "env": list(CREDENTIALS[pid]),
                "vars": [{"name": n, "set": bool(c["value"]), "secret": c["secret"], "masked": _mask(c), "source": c["source"]} for n, c in creds.items()],
            }
        )
    return out


class CredentialsPayload(BaseModel):
    values: dict[str, str] = Field(default_factory=dict)


def _validate_credential(name: str, value: str) -> str:
    value = value.strip()
    if len(value) > 2048 or "\n" in value or "\r" in value:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"{name} : valeur invalide")
    if name == "MOODLE_URL":
        from urllib.parse import urlparse

        u = urlparse(value)
        host = (u.hostname or "").lower()
        if u.scheme not in ("http", "https") or not host:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="MOODLE_URL doit commencer par http:// ou https://")
        if host.startswith("169.254.") or host in {"metadata.google.internal"}:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Adresse non autorisée")
        value = value.rstrip("/")
    return value


@providers_router.put("/providers/{provider}/credentials")
async def save_credentials(provider: str, payload: CredentialsPayload, user: AuthenticatedUser = Depends(require_admin), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    """Enregistre (chiffrés) les identifiants saisis dans l'interface. Les valeurs ne sont jamais renvoyées."""
    _check(provider)
    allowed = CREDENTIALS[provider]
    saved: list[str] = []
    for name, raw in payload.values.items():
        if name not in allowed:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Variable inconnue : {name}")
        if not raw.strip():
            continue  # champ laissé vide = inchangé
        try:
            token = encrypt_secret(_enc_secret(), _validate_credential(name, raw))
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        await db.execute(
            text("""INSERT INTO events.integration_credentials (provider, name, value_enc, updated_by) VALUES (:p, :n, :v, :u)
                    ON CONFLICT (provider, name) DO UPDATE SET value_enc = :v, updated_at = now(), updated_by = :u"""),
            {"p": provider, "n": name, "v": token, "u": user.id},
        )
        saved.append(name)
    if saved:
        await record_audit_event(db, actor_id=user.id, action="integration.credentials", entity_type="integration", entity_id=provider, payload={"provider": provider, "names": saved})
    await db.commit()
    return {"saved": saved}


@providers_router.delete("/providers/{provider}/credentials/{name}")
async def clear_credential(provider: str, name: str, user: AuthenticatedUser = Depends(require_admin), db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    _check(provider)
    if name not in CREDENTIALS[provider]:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Variable inconnue")
    await db.execute(text("DELETE FROM events.integration_credentials WHERE provider = :p AND name = :n"), {"p": provider, "n": name})
    await record_audit_event(db, actor_id=user.id, action="integration.credentials_clear", entity_type="integration", entity_id=provider, payload={"provider": provider, "name": name})
    await db.commit()
    return {"status": "ok"}


class TogglePayload(BaseModel):
    enabled: bool


@providers_router.put("/providers/{provider}")
async def toggle_provider(provider: str, payload: TogglePayload, user: AuthenticatedUser = Depends(require_admin), db: AsyncSession = Depends(get_db)) -> dict[str, bool]:
    _check(provider)
    await db.execute(
        text("""INSERT INTO events.integration_settings (provider, enabled, updated_by) VALUES (:p, :e, :u)
                ON CONFLICT (provider) DO UPDATE SET enabled = :e, updated_at = now(), updated_by = :u"""),
        {"p": provider, "e": payload.enabled, "u": user.id},
    )
    await record_audit_event(db, actor_id=user.id, action="integration.toggle", entity_type="integration", entity_id=provider, payload={"enabled": payload.enabled})
    await db.commit()
    return {"enabled": payload.enabled}


@providers_router.get("/providers/{provider}/overview")
async def provider_overview(provider: str, _: AuthenticatedUser = Depends(require_admin), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    """Page de détails : usage de l'intégration sur tous les événements et dernières actions."""
    _check(provider)
    rows = (
        await db.execute(
            text("""SELECT e.id, e.title, e.project_number, ei.title AS link_title, ei.url,
                           COUNT(ap.id) AS invited,
                           COUNT(ap.id) FILTER (WHERE ap.status IN ('started', 'completed')) AS started,
                           COUNT(ap.id) FILTER (WHERE ap.status = 'completed') AS completed,
                           ROUND(AVG(ap.score)::numeric, 1) AS avg_score
                    FROM events.event_integrations ei
                    JOIN events.events e ON e.id = ei.event_id
                    LEFT JOIN events.activity_participation ap ON ap.event_id = ei.event_id AND ap.provider = ei.provider
                    WHERE ei.provider = :p GROUP BY e.id, e.title, e.project_number, ei.title, ei.url
                    ORDER BY e.start_date DESC NULLS LAST LIMIT 100"""),
            {"p": provider},
        )
    ).mappings().all()
    events = [{**dict(r), "id": str(r["id"]), "avg_score": float(r["avg_score"]) if r["avg_score"] is not None else None} for r in rows]
    inv = sum(int(e["invited"]) for e in events)
    comp = sum(int(e["completed"]) for e in events)
    scores = [e["avg_score"] for e in events if e["avg_score"] is not None]
    activity = (
        await db.execute(
            text("""SELECT a.created_at, a.action, a.payload, COALESCE(NULLIF(TRIM(CONCAT(u.prenom, ' ', u.nom)), ''), 'Système') AS actor
                    FROM identity.audit_logs a LEFT JOIN identity.utilisateurs u ON u.id = a.actor_id
                    WHERE a.action LIKE 'integration.%' AND (a.payload->>'provider' = :p OR a.entity_id = :p)
                    ORDER BY a.created_at DESC LIMIT 20"""),
            {"p": provider},
        )
    ).mappings().all()
    return {
        "events": events,
        "totals": {"events": len(events), "invited": inv, "completed": comp, "completion_rate": round(100 * comp / inv, 1) if inv else 0.0,
                   "avg_score": round(sum(scores) / len(scores), 1) if scores else None},
        "activity": [{"at": r["created_at"].isoformat(), "action": r["action"], "actor": r["actor"], "payload": r["payload"]} for r in activity],
    }


@providers_router.post("/providers/{provider}/test")
async def test_provider(provider: str, user: AuthenticatedUser = Depends(require_admin), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    _check(provider)
    creds = await _load_credentials(db, provider)
    if not _is_set(creds):
        return {"ok": False, "detail": "Non configuré : renseignez les identifiants du fournisseur."}
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=False) as client:
            if provider == "moodle":
                r = await client.get(
                    f"{creds['MOODLE_URL']['value'].rstrip('/')}/webservice/rest/server.php",
                    params={"wstoken": creds["MOODLE_TOKEN"]["value"], "wsfunction": "core_webservice_get_site_info", "moodlewsrestformat": "json"},
                )
                data = r.json()
                ok = r.status_code == 200 and "sitename" in data
                info = data.get("sitename") if ok else data.get("message", f"HTTP {r.status_code}")
            else:
                r = await client.get("https://api.surveymonkey.com/v3/users/me", headers={"Authorization": f"Bearer {creds['SURVEYMONKEY_TOKEN']['value']}"})
                data = r.json()
                ok = r.status_code == 200
                info = data.get("username") if ok else (data.get("error", {}) or {}).get("message", f"HTTP {r.status_code}")
    except Exception as exc:  # réseau, JSON invalide…
        ok, info = False, f"Connexion impossible ({type(exc).__name__})"
    await record_audit_event(db, actor_id=user.id, action="integration.test", entity_type="integration", entity_id=provider, payload={"ok": ok, "provider": provider})
    await db.commit()
    return {"ok": ok, "detail": str(info)}


class LinkPayload(BaseModel):
    external_id: str | None = Field(None, max_length=128)
    url: str | None = Field(None, max_length=512)
    title: str | None = Field(None, max_length=255)


class StatusPayload(BaseModel):
    status: Literal["invited", "started", "completed"]
    score: float | None = Field(None, ge=0, le=100)


class InvitePayload(BaseModel):
    participant_ids: list[UUID] | None = None


def _safe_url(url: str | None) -> str | None:
    value = (url or "").strip()
    if value and not value.lower().startswith(("http://", "https://")):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Le lien doit commencer par http:// ou https://")
    return value or None


async def _audit(db: AsyncSession, user: AuthenticatedUser, action: str, event_id: UUID, **payload: Any) -> None:
    await record_audit_event(
        db, actor_id=user.id, action=action, entity_type="event", entity_id=str(event_id),
        payload={**payload, "actor_name": f"{user.prenom} {user.nom}".strip()},
    )


@event_router.get("/{event_id}/integrations")
async def event_integrations(event_id: UUID, _: AuthenticatedUser = Depends(require_support_or_admin), db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    params = {"e": event_id}
    links = {r["provider"]: dict(r) for r in (await db.execute(text("SELECT provider, external_id, url, title FROM events.event_integrations WHERE event_id = :e"), params)).mappings().all()}
    total = (await db.execute(text("SELECT COUNT(*) FROM events.participants WHERE event_id = :e"), params)).scalar_one()
    metrics_rows = (
        await db.execute(
            text(
                """SELECT provider, COUNT(*) AS invited,
                          COUNT(*) FILTER (WHERE status IN ('started', 'completed')) AS started,
                          COUNT(*) FILTER (WHERE status = 'completed') AS completed,
                          ROUND(AVG(score)::numeric, 1) AS avg_score
                   FROM events.activity_participation WHERE event_id = :e GROUP BY provider"""
            ),
            params,
        )
    ).mappings().all()
    metrics = {r["provider"]: dict(r) for r in metrics_rows}
    people = (
        await db.execute(
            text(
                """SELECT p.id, p.full_name, p.certificate_role AS role, p.hospital AS institution,
                          ap.provider, ap.status, ap.score, ap.completed_at
                   FROM events.participants p
                   LEFT JOIN events.activity_participation ap ON ap.participant_id = p.id
                   WHERE p.event_id = :e ORDER BY p.full_name"""
            ),
            params,
        )
    ).mappings().all()
    by_person: dict[str, dict[str, Any]] = {}
    for r in people:
        item = by_person.setdefault(str(r["id"]), {"participant_id": str(r["id"]), "full_name": r["full_name"], "role": r["role"], "institution": r["institution"], "activities": {}})
        if r["provider"]:
            item["activities"][r["provider"]] = {
                "status": r["status"],
                "score": float(r["score"]) if r["score"] is not None else None,
                "completed_at": r["completed_at"].isoformat() if r["completed_at"] else None,
            }
    out = []
    enabled = await _enabled_map(db)
    for pid, meta in PROVIDERS.items():
        m = metrics.get(pid, {})
        invited = int(m.get("invited", 0))
        completed = int(m.get("completed", 0))
        out.append(
            {
                "provider": pid,
                "name": meta["name"],
                "icon": meta["icon"],
                "configured": _is_set(await _load_credentials(db, pid)),
                "enabled": enabled[pid],
                "link": links.get(pid),
                "metrics": {
                    "participants": int(total),
                    "invited": invited,
                    "started": int(m.get("started", 0)),
                    "completed": completed,
                    "completion_rate": round(100 * completed / invited, 1) if invited else 0.0,
                    "coverage": round(100 * invited / total, 1) if total else 0.0,
                    "avg_score": float(m["avg_score"]) if m.get("avg_score") is not None else None,
                },
            }
        )
    return {"providers": out, "participants": list(by_person.values())}


@event_router.put("/{event_id}/integrations/{provider}")
async def set_integration_link(event_id: UUID, provider: str, payload: LinkPayload, user: AuthenticatedUser = Depends(require_support_or_admin), db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    _check(provider)
    await db.execute(
        text(
            """INSERT INTO events.event_integrations (event_id, provider, external_id, url, title)
               VALUES (:e, :p, :x, :u, :t)
               ON CONFLICT (event_id, provider) DO UPDATE SET external_id = :x, url = :u, title = :t, updated_at = now()"""
        ),
        {"e": event_id, "p": provider, "x": (payload.external_id or "").strip() or None, "u": _safe_url(payload.url), "t": (payload.title or "").strip() or None},
    )
    await _audit(db, user, "integration.link", event_id, provider=provider, external_id=payload.external_id)
    await db.commit()
    return {"status": "ok"}


@event_router.delete("/{event_id}/integrations/{provider}")
async def remove_integration_link(event_id: UUID, provider: str, user: AuthenticatedUser = Depends(require_support_or_admin), db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    _check(provider)
    await db.execute(text("DELETE FROM events.event_integrations WHERE event_id = :e AND provider = :p"), {"e": event_id, "p": provider})
    await _audit(db, user, "integration.unlink", event_id, provider=provider)
    await db.commit()
    return {"status": "ok"}


@event_router.post("/{event_id}/integrations/{provider}/invite")
async def invite_participants(event_id: UUID, provider: str, payload: InvitePayload, user: AuthenticatedUser = Depends(require_support_or_admin), db: AsyncSession = Depends(get_db)) -> dict[str, int]:
    """Marque comme invités tous les participants (ou la liste donnée) : base du suivi et des relances."""
    _check(provider)
    ids = payload.participant_ids
    res = await db.execute(
        text(
            """INSERT INTO events.activity_participation (event_id, participant_id, provider)
               SELECT p.event_id, p.id, :p FROM events.participants p
               WHERE p.event_id = :e AND (CAST(:ids AS uuid[]) IS NULL OR p.id = ANY(CAST(:ids AS uuid[])))
               ON CONFLICT (participant_id, provider) DO NOTHING"""
        ),
        {"e": event_id, "p": provider, "ids": [str(i) for i in ids] if ids else None},
    )
    await _audit(db, user, "integration.invite", event_id, provider=provider, count=res.rowcount or 0)
    await db.commit()
    return {"invited": res.rowcount or 0}


@event_router.put("/{event_id}/integrations/{provider}/participants/{participant_id}")
async def set_participation(event_id: UUID, provider: str, participant_id: UUID, payload: StatusPayload, user: AuthenticatedUser = Depends(require_support_or_admin), db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    _check(provider)
    exists = (await db.execute(text("SELECT 1 FROM events.participants WHERE id = :p AND event_id = :e"), {"p": participant_id, "e": event_id})).first()
    if not exists:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participant introuvable")
    await db.execute(
        text(
            """INSERT INTO events.activity_participation AS ap (event_id, participant_id, provider, status, score, started_at, completed_at)
               VALUES (:e, :p, :v, CAST(:s AS varchar), CAST(:sc AS numeric),
                       CASE WHEN CAST(:s AS varchar) IN ('started', 'completed') THEN now() END,
                       CASE WHEN CAST(:s AS varchar) = 'completed' THEN now() END)
               ON CONFLICT (participant_id, provider) DO UPDATE SET
                   status = EXCLUDED.status, score = EXCLUDED.score, updated_at = now(),
                   started_at = COALESCE(ap.started_at, EXCLUDED.started_at),
                   completed_at = CASE WHEN EXCLUDED.status = 'completed' THEN COALESCE(ap.completed_at, EXCLUDED.completed_at) ELSE NULL END"""
        ),
        {"e": event_id, "p": participant_id, "v": provider, "s": payload.status, "sc": payload.score},
    )
    await _audit(db, user, "integration.participation", event_id, provider=provider, participant_id=str(participant_id), status=payload.status)
    await db.commit()
    return {"status": "ok"}


class InboundParticipation(BaseModel):
    event_id: UUID
    provider: Provider
    email: str = Field(max_length=255)
    status: Literal["invited", "started", "completed"]
    score: float | None = Field(None, ge=0, le=100)


@providers_router.post("/inbound/participation", dependencies=[Depends(rate_limit(120, 60))])
async def inbound_participation(
    payload: InboundParticipation,
    key: dict[str, Any] = Depends(require_api_key("participation:write")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Appel d'un système externe (clé d'API) : met à jour la participation d'un participant, retrouvé par son e-mail."""
    email = payload.email.strip().lower()
    row = (
        await db.execute(
            text("SELECT id FROM events.participants WHERE event_id = :e AND email_normalized = :m LIMIT 1"),
            {"e": payload.event_id, "m": email},
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aucun participant avec cet e-mail pour cet événement")
    await db.execute(
        text(
            """INSERT INTO events.activity_participation AS ap (event_id, participant_id, provider, status, score, started_at, completed_at)
               VALUES (:e, :p, :v, CAST(:s AS varchar), CAST(:sc AS numeric),
                       CASE WHEN CAST(:s AS varchar) IN ('started', 'completed') THEN now() END,
                       CASE WHEN CAST(:s AS varchar) = 'completed' THEN now() END)
               ON CONFLICT (participant_id, provider) DO UPDATE SET
                   status = EXCLUDED.status, score = EXCLUDED.score, updated_at = now(),
                   started_at = COALESCE(ap.started_at, EXCLUDED.started_at),
                   completed_at = CASE WHEN EXCLUDED.status = 'completed' THEN COALESCE(ap.completed_at, EXCLUDED.completed_at) ELSE NULL END"""
        ),
        {"e": payload.event_id, "p": row[0], "v": payload.provider, "s": payload.status, "sc": payload.score},
    )
    await record_audit_event(
        db, actor_id=None, action="integration.participation", entity_type="event", entity_id=str(payload.event_id),
        payload={"provider": payload.provider, "participant_id": str(row[0]), "status": payload.status, "via_api_key": key["name"]},
    )
    await db.commit()
    return {"updated": True, "participant_id": str(row[0])}
