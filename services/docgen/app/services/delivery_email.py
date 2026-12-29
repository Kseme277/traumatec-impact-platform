"""Envoi SMTP du paquet approuvé au responsable national (smtplib en thread, sans dépendance)."""

from __future__ import annotations

import asyncio
import logging
import re
import smtplib
from email.message import EmailMessage
from email.utils import formataddr, getaddresses

from app.core.config import Settings

logger = logging.getLogger(__name__)

_EMAIL_RE = re.compile(r"^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$")


def parse_addresses(raw: str | None) -> list[str]:
    """Découpe 'a@x.org, b@y.org' (séparateurs , ou ;) et valide chaque adresse."""
    if not raw:
        return []
    out: list[str] = []
    for _, addr in getaddresses([raw.replace(";", ",")]):
        addr = addr.strip()
        if addr:
            if not _EMAIL_RE.match(addr):
                raise ValueError(addr)
            out.append(addr)
    return out


def _send_sync(settings: Settings, message: EmailMessage, recipients: list[str]) -> None:
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=30) as smtp:
        if settings.smtp_use_tls:
            smtp.starttls()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password)
        smtp.send_message(message, to_addrs=recipients)


async def send_delivery_email(
    settings: Settings,
    *,
    to: list[str],
    cc: list[str],
    subject: str,
    body: str,
    attachment: tuple[str, bytes] | None,
) -> None:
    message = EmailMessage()
    message["From"] = formataddr((settings.smtp_from_name, settings.smtp_from_email))
    message["To"] = ", ".join(to)
    if cc:
        message["Cc"] = ", ".join(cc)
    message["Subject"] = subject
    message.set_content(body)
    if attachment:
        filename, data = attachment
        message.add_attachment(data, maintype="application", subtype="zip", filename=filename)
    await asyncio.to_thread(_send_sync, settings, message, [*to, *cc])
    logger.info("Paquet envoyé à %s (%s)", ", ".join(to), subject)
