"""E-mail « Votre badge » envoyé à l'inscription (smtplib dans un thread, sans dépendance).

Sans mention de prix. Si SMTP est désactivé ou en échec, on journalise sans jamais faire échouer l'inscription.
"""

from __future__ import annotations

import asyncio
import logging
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from html import escape

from app.core.config import Settings, get_settings
from app.models.event import Event
from app.models.participant import Participant
from app.services.badge_image import NAVY, GREEN, badge_title, event_venue, format_dates, png_to_pdf, render_badge_png

logger = logging.getLogger(__name__)

_NAVY = "#%02x%02x%02x" % NAVY
_GREEN = "#%02x%02x%02x" % GREEN


def badge_url(settings: Settings, badge_code: str) -> str:
    return f"{settings.app_public_url.rstrip('/')}/mon-badge/{badge_code}"


def build_badge_message(settings: Settings, event: Event, participant: Participant, png: bytes) -> EmailMessage:
    link = badge_url(settings, participant.badge_code or "")
    name = escape(participant.first_name or participant.full_name)
    title = escape(badge_title(event.title, event.city, event.country))
    when = escape(format_dates(event.start_date, event.end_date))
    where = escape(", ".join(p for p in [event.city, event.country] if p))
    details = " · ".join(x for x in [when, where] if x)

    message = EmailMessage()
    message["From"] = formataddr((settings.smtp_from_name, settings.smtp_from_email))
    message["To"] = participant.email or ""
    message["Subject"] = f"Votre badge — {badge_title(event.title, event.city, event.country)}"
    message.set_content(
        f"Bonjour {participant.first_name or participant.full_name},\n\n"
        f"Votre inscription à « {badge_title(event.title, event.city, event.country)} » est enregistrée. "
        "Votre badge numérique est en pièce jointe.\n"
        f"Voir mon badge et le programme : {link}\n\n"
        f"Numéro de badge (QR code scanné à l'accueil, ou à indiquer si besoin) : {participant.badge_code}\n"
    )
    cid = make_msgid(domain="tip.badge")
    html = f"""<!DOCTYPE html>
<html lang="fr"><body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#1e293b;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0;"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;">
<tr><td style="background:{_NAVY};padding:22px 28px;border-bottom:6px solid {_GREEN};">
<div style="color:{_GREEN};font-size:12px;font-weight:bold;letter-spacing:1px;">BADGE NUMÉRIQUE DE PARTICIPATION</div>
<div style="color:#ffffff;font-size:20px;font-weight:bold;margin-top:6px;">{title}</div>
<div style="color:#cbd5e1;font-size:13px;margin-top:4px;">{details}</div></td></tr>
<tr><td style="padding:28px;">
<p style="margin:0 0 12px;font-size:16px;">Bonjour {name},</p>
<p style="margin:0 0 20px;font-size:14px;line-height:1.5;">Votre inscription est enregistrée. Voici votre badge : présentez-le (sur votre téléphone ou imprimé) à l'accueil de l'événement ; votre présence sera enregistrée à partir de votre nom ou du numéro inscrit sur le badge. Il est aussi joint à ce message au format PDF (à imprimer ou à conserver sur votre téléphone).</p>
<div style="text-align:center;margin:0 0 20px;"><img src="cid:{cid[1:-1]}" alt="Badge {escape(participant.badge_code or '')}" width="300" style="max-width:100%;height:auto;border:1px solid #e2e8f0;border-radius:12px;"></div>
<div style="text-align:center;margin:0 0 20px;"><a href="{escape(link)}" style="display:inline-block;background:{_NAVY};color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:14px 26px;border-radius:8px;border-bottom:3px solid {_GREEN};">Voir mon badge et le programme</a></div>
<p style="margin:0;font-size:12px;color:#64748b;text-align:center;">Numéro de badge : <b>{escape(participant.badge_code or '')}</b></p>
</td></tr>
<tr><td style="background:#f8fafc;padding:14px 28px;font-size:11px;color:#94a3b8;text-align:center;">AO Alliance — Processing Support Platform</td></tr>
</table></td></tr></table></body></html>"""
    message.add_alternative(html, subtype="html")
    message.get_payload()[1].add_related(png, "image", "png", cid=cid)
    message.add_attachment(png_to_pdf(png), maintype="application", subtype="pdf", filename=f"badge-{participant.badge_code}.pdf")
    return message


def _send_sync(settings: Settings, message: EmailMessage) -> None:
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=30) as smtp:
        if settings.smtp_use_tls:
            smtp.starttls()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password)
        smtp.send_message(message)


def render_participant_png(event: Event, participant: Participant) -> bytes:
    return render_badge_png(
        badge_code=participant.badge_code or "",
        full_name=participant.full_name,
        role=participant.certificate_role,
        institution=participant.hospital,
        event_title=event.title,
        start_date=event.start_date,
        end_date=event.end_date,
        city=event.city,
        country=event.country,
        first_name=participant.first_name,
        last_name=participant.last_name,
        venue=event_venue(event),
    )


async def deliver_badge(settings: Settings, event: Event, participant: Participant) -> None:
    """Génère le badge PNG et l'envoie par SMTP. Lève une exception en cas d'échec (l'appelant décide)."""
    png = await asyncio.to_thread(render_participant_png, event, participant)
    message = build_badge_message(settings, event, participant, png)
    await asyncio.to_thread(_send_sync, settings, message)


async def send_badge_email(event_id, participant_id) -> bool:
    """Tâche de fond (inscription) : envoie le badge et marque ``badge_sent_at``. Ne lève jamais."""
    from app.core.database import AsyncSessionLocal  # import tardif : évite les cycles

    settings = get_settings()
    try:
        async with AsyncSessionLocal() as db:
            event = await db.get(Event, event_id)
            participant = await db.get(Participant, participant_id)
            if event is None or participant is None or not participant.email or not participant.badge_code:
                return False
            if not settings.smtp_enabled:
                logger.info("SMTP désactivé — badge non envoyé (participant=%s)", participant_id)
                return False
            await deliver_badge(settings, event, participant)
            participant.badge_sent_at = datetime.now(timezone.utc)
            await db.commit()
        logger.info("Badge envoyé par e-mail (participant=%s)", participant_id)
        return True
    except Exception:
        logger.exception("Échec de l'envoi du badge (participant=%s)", participant_id)
        return False
