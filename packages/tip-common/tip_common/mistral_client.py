"""Client Mistral AI — assistant TIP (API OpenAI-compatible)."""

from __future__ import annotations

import asyncio
import json
import logging
import os

import httpx

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "mistral-small-2506"
DEFAULT_BASE_URL = "https://api.mistral.ai/v1"


def mistral_api_key() -> str:
    return (os.getenv("MISTRAL_API_KEY") or "").strip()


def mistral_model() -> str:
    return (os.getenv("MISTRAL_MODEL") or DEFAULT_MODEL).strip()


def mistral_timeout() -> float:
    raw = os.getenv("LLM_TIMEOUT") or os.getenv("MISTRAL_TIMEOUT") or "30"
    try:
        return float(raw)
    except ValueError:
        return 30.0


def mistral_chat_completions_url() -> str:
    base = (os.getenv("MISTRAL_API_BASE_URL") or DEFAULT_BASE_URL).strip().rstrip("/")
    return f"{base}/chat/completions"


def mistral_fallback_models() -> list[str]:
    """Modèles de repli (quotas séparés côté Mistral) essayés quand le modèle principal répond 429/5xx."""
    raw = os.getenv("MISTRAL_FALLBACK_MODELS", "open-mistral-nemo,mistral-small-latest")
    return [m.strip() for m in raw.split(",") if m.strip()]


async def _post_once(client: httpx.AsyncClient, key: str, payload: dict) -> httpx.Response:
    return await client.post(
        mistral_chat_completions_url(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        json=payload,
    )


async def mistral_chat_completion(
    *,
    messages: list[dict[str, str]],
    temperature: float = 0.35,
    max_tokens: int = 900,
    timeout: float | None = None,
    api_key: str | None = None,
    model: str | None = None,
) -> tuple[str | None, str | None]:
    """Retourne (contenu, modèle) ou (None, message_erreur).

    Sur HTTP 429 / 5xx : une courte attente (en-tête Retry-After, 4 s max) puis les modèles de repli.
    """
    key = (api_key or mistral_api_key()).strip()
    if not key:
        return None, "MISTRAL_API_KEY non configurée."

    primary = (model or mistral_model()).strip()
    models = [primary] + [m for m in mistral_fallback_models() if m != primary]
    wait = timeout if timeout is not None else mistral_timeout()
    last_error = "Erreur Mistral inconnue."

    async with httpx.AsyncClient(timeout=wait) as client:
        for index, chosen_model in enumerate(models):
            payload = {"model": chosen_model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}
            try:
                response = await _post_once(client, key, payload)
                if response.status_code in (429, 500, 502, 503, 504) and index == 0:
                    try:
                        delay = min(float(response.headers.get("retry-after", "1")), 4.0)
                    except ValueError:
                        delay = 1.0
                    await asyncio.sleep(max(delay, 0.5))
                    response = await _post_once(client, key, payload)
            except httpx.TimeoutException:
                last_error = f"Timeout Mistral ({chosen_model}) après {wait}s."
                continue
            except httpx.RequestError as exc:
                last_error = f"Erreur réseau Mistral : {exc}"
                continue

            if response.status_code in (429, 500, 502, 503, 504):
                snippet = response.text.strip().replace("\n", " ")[:120]
                last_error = f"Erreur Mistral HTTP {response.status_code} ({chosen_model})" + (f" : {snippet}" if snippet else ".")
                logger.warning("%s — essai du modèle suivant", last_error)
                continue
            if response.status_code == 401:
                return None, "Clé Mistral invalide (HTTP 401)."
            if response.status_code >= 400:
                snippet = response.text.strip().replace("\n", " ")[:200]
                return None, f"Erreur Mistral HTTP {response.status_code}" + (f" : {snippet}" if snippet else ".")

            try:
                data = response.json()
            except json.JSONDecodeError:
                last_error = "Réponse Mistral invalide (JSON attendu)."
                continue
            content = ((data.get("choices") or [{}])[0].get("message", {}).get("content", "") or "").strip()
            if content:
                return content, chosen_model
            last_error = "Réponse Mistral vide."

    return None, last_error
