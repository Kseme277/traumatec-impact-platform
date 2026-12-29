"""Conversion docx -> PDF via LibreOffice headless (aperçu fidèle), avec cache LRU disque."""

from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import shutil
import tempfile
import time
from pathlib import Path

logger = logging.getLogger(__name__)

CONVERT_TIMEOUT_S = 60
MAX_CONCURRENT = 2
CACHE_DIR = Path(os.environ.get("PREVIEW_CACHE_DIR", "/tmp/tip_pdf_preview_cache"))
CACHE_MAX_ENTRIES = 64
CACHE_MAX_BYTES = 256 * 1024 * 1024

_semaphore: asyncio.Semaphore | None = None


class SofficeUnavailable(Exception):
    pass


class ConversionTimeout(Exception):
    pass


class ConversionFailed(Exception):
    pass


def _sem() -> asyncio.Semaphore:
    global _semaphore
    if _semaphore is None:
        _semaphore = asyncio.Semaphore(MAX_CONCURRENT)
    return _semaphore


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _cache_get(key: str) -> bytes | None:
    path = CACHE_DIR / f"{key}.pdf"
    try:
        data = path.read_bytes()
        os.utime(path)  # LRU : on marque l'usage
        return data
    except OSError:
        return None


def _cache_put(key: str, pdf: bytes) -> None:
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        tmp = CACHE_DIR / f".{key}.{os.getpid()}.tmp"
        tmp.write_bytes(pdf)
        tmp.replace(CACHE_DIR / f"{key}.pdf")
        files = sorted(CACHE_DIR.glob("*.pdf"), key=lambda p: p.stat().st_mtime)
        total = sum(p.stat().st_size for p in files)
        while files and (len(files) > CACHE_MAX_ENTRIES or total > CACHE_MAX_BYTES):
            victim = files.pop(0)
            total -= victim.stat().st_size
            victim.unlink(missing_ok=True)
    except OSError:
        logger.warning("preview_pdf cache write failed", exc_info=True)


async def docx_to_pdf(data: bytes) -> tuple[bytes, bool]:
    """Retourne (pdf, depuis_cache). Lève SofficeUnavailable / ConversionTimeout / ConversionFailed."""
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        raise SofficeUnavailable()
    key = sha256_hex(data)
    cached = _cache_get(key)
    if cached:
        return cached, True

    async with _sem():
        cached = _cache_get(key)  # un appel concurrent a pu le produire
        if cached:
            return cached, True
        started = time.monotonic()
        workdir = tempfile.mkdtemp(prefix="tip_pdf_")
        try:
            src = Path(workdir) / "input.docx"
            src.write_bytes(data)
            profile = Path(workdir) / "lo_profile"  # profil isolé par conversion (pas de verrou partagé)
            env = {**os.environ, "HOME": workdir}
            proc = await asyncio.create_subprocess_exec(
                soffice, "--headless", "--norestore", "--nolockcheck", "--nodefault",
                f"-env:UserInstallation=file://{profile}",
                "--convert-to", "pdf:writer_pdf_Export", "--outdir", workdir, str(src),
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, env=env,
            )
            try:
                await asyncio.wait_for(proc.wait(), timeout=CONVERT_TIMEOUT_S)
            except asyncio.TimeoutError:
                proc.kill()
                await proc.wait()
                logger.warning("preview_pdf timeout after %ss (%d bytes)", CONVERT_TIMEOUT_S, len(data))
                raise ConversionTimeout()
            out = Path(workdir) / "input.pdf"
            if proc.returncode != 0 or not out.exists():
                logger.warning("preview_pdf failed rc=%s (%d bytes)", proc.returncode, len(data))
                raise ConversionFailed()
            pdf = out.read_bytes()
        finally:
            shutil.rmtree(workdir, ignore_errors=True)
        _cache_put(key, pdf)
        logger.info("preview_pdf ok sha=%s in=%d out=%d ms=%d", key[:12], len(data), len(pdf), (time.monotonic() - started) * 1000)
        return pdf, False
