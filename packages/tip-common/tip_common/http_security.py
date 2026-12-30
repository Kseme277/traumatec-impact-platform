"""Sécurité HTTP partagée : adresse IP client fiable, limitation de débit et en-têtes de réponse."""

from __future__ import annotations

import time
from collections import defaultdict, deque
from collections.abc import Callable

from fastapi import HTTPException, Request, status
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response


def client_ip(request: Request) -> str:
    """IP du client derrière nginx.

    On lit X-Real-IP (posé par nginx à partir de $remote_addr, donc non falsifiable) et jamais le premier
    élément de X-Forwarded-For, que le client peut fournir lui-même pour contourner les limites.
    """
    real = request.headers.get("x-real-ip", "").strip()
    if real:
        return real[:64]
    return request.client.host if request.client else "unknown"


class SlidingWindowLimiter:
    """Max `limit` appels par clé sur `window` secondes (mémoire du processus, mémoire bornée)."""

    def __init__(self, limit: int, window: int, max_keys: int = 10_000) -> None:
        self.limit = limit
        self.window = window
        self._max_keys = max_keys
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def hit(self, key: str) -> bool:
        """Enregistre un appel ; False si la limite est dépassée."""
        now = time.monotonic()
        bucket = self._hits[key]
        while bucket and now - bucket[0] > self.window:
            bucket.popleft()
        if len(bucket) >= self.limit:
            return False
        bucket.append(now)
        if len(self._hits) > self._max_keys:
            for k in [k for k, v in self._hits.items() if not v or now - v[-1] > self.window]:
                self._hits.pop(k, None)
        return True


def rate_limit(limit: int, window: int = 60, *, detail: str = "Trop de requêtes, réessayez dans un instant.") -> Callable:
    """Dépendance FastAPI : `Depends(rate_limit(30, 60))` — limite par IP client et par route."""
    limiter = SlidingWindowLimiter(limit, window)

    async def _dependency(request: Request) -> None:
        route = request.scope.get("route")
        key = f"{client_ip(request)}:{route.path if route else request.url.path}"
        if not limiter.hit(key):
            raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=detail, headers={"Retry-After": str(window)})

    return _dependency


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """En-têtes défensifs sur toutes les réponses API."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Cross-Origin-Resource-Policy", "same-site")
        return response
