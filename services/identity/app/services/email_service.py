import logging
from email.message import EmailMessage

import aiosmtplib

from app.core.config import Settings
from app.services.email_templates import render_invitation_email, render_password_reset_email

logger = logging.getLogger(__name__)


def _from_header(settings: Settings) -> str:
    return f"{settings.smtp_from_name} <{settings.smtp_from_email}>"


class EmailService:
    def __init__(self, settings: Settings):
        self._settings = settings

    async def send_invitation(
        self,
        *,
        to_email: str,
        prenom: str,
        nom: str,
        invitation_url: str,
    ) -> bool:
        subject = "Invitation — Processing Support Platform"
        html = render_invitation_email(
            settings=self._settings,
            prenom=prenom,
            nom=nom,
            invitation_url=invitation_url,
        )
        return await self._send(to_email=to_email, subject=subject, html=html)

    async def send_password_reset(self, *, to_email: str, prenom: str, reset_url: str) -> bool:
        subject = "Réinitialisation du mot de passe — Processing Support Platform"
        html = render_password_reset_email(settings=self._settings, prenom=prenom, reset_url=reset_url)
        return await self._send(to_email=to_email, subject=subject, html=html)

    async def _send(self, *, to_email: str, subject: str, html: str) -> bool:
        if not self._settings.smtp_enabled:
            logger.info("SMTP désactivé — email non envoyé à %s : %s", to_email, subject)
            return False

        message = EmailMessage()
        message["From"] = _from_header(self._settings)
        message["To"] = to_email
        message["Subject"] = subject
        message.set_content("Consultez la version HTML de cet email.")
        message.add_alternative(html, subtype="html")

        try:
            await aiosmtplib.send(
                message,
                hostname=self._settings.smtp_host,
                port=self._settings.smtp_port,
                start_tls=self._settings.smtp_use_tls,
                username=self._settings.smtp_username or None,
                password=self._settings.smtp_password or None,
            )
            logger.info("Email envoyé à %s : %s", to_email, subject)
            return True
        except Exception:
            logger.exception("Échec envoi email à %s", to_email)
            raise
