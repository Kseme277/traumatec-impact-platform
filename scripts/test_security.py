#!/usr/bin/env python3
"""Tests de sécurité : IP client non falsifiable, limitation de débit, secret de session, codes aléatoires."""

from __future__ import annotations

import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "packages" / "tip-common"), str(ROOT / "services" / "events"), str(ROOT / "services" / "docgen")]

from fastapi import Depends, FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from tip_common.config import BaseServiceSettings  # noqa: E402
from tip_common.http_security import SecurityHeadersMiddleware, rate_limit  # noqa: E402


def _app() -> TestClient:
    app = FastAPI()
    app.add_middleware(SecurityHeadersMiddleware)

    @app.get("/ping", dependencies=[Depends(rate_limit(3, 60))])
    async def ping() -> dict:
        return {"ok": True}

    return TestClient(app)


def test_rate_limit_and_spoofing() -> None:
    c = _app()
    # X-Forwarded-For falsifié : ne doit PAS donner un nouveau quota
    codes = [c.get("/ping", headers={"x-real-ip": "10.0.0.1", "x-forwarded-for": f"9.9.9.{i}"}).status_code for i in range(5)]
    assert codes == [200, 200, 200, 429, 429], codes
    # Une autre IP réelle a son propre quota
    assert c.get("/ping", headers={"x-real-ip": "10.0.0.2"}).status_code == 200
    r = c.get("/ping", headers={"x-real-ip": "10.0.0.1"})
    assert r.status_code == 429 and r.headers.get("retry-after") == "60"


def test_security_headers() -> None:
    r = _app().get("/ping", headers={"x-real-ip": "10.0.0.3"})
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "SAMEORIGIN"


def test_weak_secret_rejected() -> None:
    for bad in ("court", "REMPLACEZ_MOI_openssl_rand_hex_48" + "x" * 20):
        try:
            BaseServiceSettings(session_jwt_secret=bad, debug=False, _env_file=None)
        except ValueError:
            continue
        raise AssertionError(f"secret faible accepté : {bad!r}")
    BaseServiceSettings(session_jwt_secret="a" * 64, debug=False, _env_file=None)


def test_codes_are_random_and_long_enough() -> None:
    from app.services.registration_utils import BADGE_ALPHABET, BADGE_LENGTH, generate_badge_code

    codes = {generate_badge_code() for _ in range(2000)}
    assert len(codes) == 2000
    assert all(len(c) == BADGE_LENGTH and set(c) <= set(BADGE_ALPHABET) for c in codes)
    assert len(BADGE_ALPHABET) ** BADGE_LENGTH >= 2**50


def test_session_revocation_rule() -> None:
    from datetime import datetime, timezone

    from tip_common.security import session_revoked

    now = int(time.time())
    cut = datetime.fromtimestamp(now, tz=timezone.utc)
    assert session_revoked({"iat": now - 5}, cut)  # émis avant la révocation
    assert session_revoked({"iat": now}, cut)  # émis dans la même seconde : refusé
    assert not session_revoked({"iat": now + 2}, cut)  # nouvelle session
    assert not session_revoked({"iat": 1}, None)  # jamais révoqué
    assert session_revoked({}, cut)  # jeton sans iat : refusé dès qu'une révocation existe


def test_badge_qr_is_standard_not_micro() -> None:
    """Un Micro QR (segno le choisit pour un texte court) n'est lu par presque aucun scanner."""
    import segno
    from app.services import badge_image

    seen: dict = {}
    real = segno.make

    def spy(*a, **kw):
        seen.update(kw)
        return real(*a, **kw)

    segno.make = spy
    try:
        badge_image.qr_png("UL9RV2YRVL")
    finally:
        segno.make = real
    assert seen.get("micro") is False, seen
    assert not real("UL9RV2YRVL", error="q", micro=False).is_micro


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("OK  ", name)
