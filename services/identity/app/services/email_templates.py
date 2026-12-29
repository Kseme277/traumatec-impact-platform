from html import escape

from app.core.config import Settings
from app.services.brand_tokens import TIP_COLORS as C


def _layout(
    *,
    settings: Settings,
    title: str,
    main_html: str,
    cta_html: str = "",
    secondary_html: str = "",
) -> str:
    app_url = escape(settings.app_public_url.rstrip("/"))
    app_name = escape(settings.app_name)
    page_title = escape(title)

    return f"""\
<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>{page_title}</title>
  <!--[if mso]>
  <style>
    table {{border-collapse:collapse;border-spacing:0;border:none;margin:0;}}
    div, td {{padding:0;}}
    div {{margin:0 !important;}}
  </style>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>
    table, td, div, h1, p {{
      font-family: Arial, sans-serif;
    }}
    @media screen and (max-width: 530px) {{
      .col-lge {{
        max-width: 100% !important;
      }}
      .col-sml {{
        max-width: 100% !important;
      }}
    }}
    @media screen and (min-width: 531px) {{
      .col-sml {{
        max-width: 27% !important;
      }}
      .col-lge {{
        max-width: 73% !important;
      }}
    }}
  </style>
</head>
<body style="margin:0;padding:0;word-spacing:normal;background-color:{C.gray_100};">
  <div role="article" aria-roledescription="email" lang="fr" style="text-size-adjust:100%;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;background-color:{C.gray_100};">
    <table role="presentation" style="width:100%;border:none;border-spacing:0;">
      <tr>
        <td align="center" style="padding:0;">
          <!--[if mso]>
          <table role="presentation" align="center" style="width:600px;">
          <tr>
          <td>
          <![endif]-->
          <table role="presentation" style="width:94%;max-width:600px;border:none;border-spacing:0;text-align:left;font-family:Arial,sans-serif;font-size:16px;line-height:22px;color:{C.gray_900};">
            <tr>
              <td style="padding:40px 30px 24px 30px;text-align:center;background-color:{C.white};">
                <a href="{app_url}/signin" style="text-decoration:none;display:inline-block;">
                  <span style="display:block;font-size:13px;font-weight:bold;letter-spacing:0.14em;text-transform:uppercase;color:{C.brand_500};">Traumatec</span>
                  <span style="display:block;margin-top:6px;font-size:22px;line-height:28px;font-weight:bold;color:{C.gray_900};">Impact Platform</span>
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding:0 30px 30px 30px;background-color:{C.white};">
                <h1 style="margin:0 0 16px;font-size:26px;line-height:32px;font-weight:bold;letter-spacing:-0.02em;color:{C.gray_900};">{page_title}</h1>
                {main_html}
              </td>
            </tr>
            <tr>
              <td style="padding:0;font-size:24px;line-height:28px;font-weight:bold;">
                <table role="presentation" style="width:100%;border:none;border-spacing:0;">
                  <tr>
                    <td style="padding:28px 30px;background-color:{C.brand_950};text-align:center;">
                      <p style="margin:0;font-size:18px;line-height:26px;font-weight:bold;color:{C.white};">{app_name}</p>
                      <p style="margin:8px 0 0;font-size:14px;line-height:20px;color:{C.footer_text};">Plateforme de préparation des dossiers AO Alliance</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            {cta_html}
            {secondary_html}
            <tr>
              <td style="padding:30px;text-align:center;font-size:12px;background-color:{C.brand_950};color:{C.footer_text};">
                <p style="margin:0 0 8px 0;font-size:14px;line-height:20px;color:{C.footer_text};">
                  &reg; Traumatec {app_name}
                </p>
                <p style="margin:0;font-size:12px;line-height:18px;color:{C.footer_muted};">
                  Message automatique — ne pas répondre.<br>
                  <a href="{app_url}/signin" style="color:{C.footer_text};text-decoration:underline;">Accéder à la plateforme</a>
                </p>
              </td>
            </tr>
          </table>
          <!--[if mso]>
          </td>
          </tr>
          </table>
          <![endif]-->
        </td>
      </tr>
    </table>
  </div>
</body>
</html>"""


def render_invitation_email(
    *,
    settings: Settings,
    prenom: str,
    nom: str,
    invitation_url: str,
) -> str:
    safe_prenom = escape(prenom.strip() or "collègue")
    safe_nom = escape(nom.strip())
    safe_url = escape(invitation_url)
    full_name = escape(f"{prenom} {nom}".strip() or "Utilisateur")

    main_html = f"""\
<p style="margin:0 0 12px;color:{C.gray_900};">Bonjour {safe_prenom},</p>
<p style="margin:0 0 12px;color:{C.gray_600};">
  Vous avez été invité(e) à rejoindre <strong>{escape(settings.app_name)}</strong>
  en tant que <strong>{full_name}</strong>.
</p>
<p style="margin:0;color:{C.gray_600};">
  Cliquez sur le bouton ci-dessous pour activer votre compte : choisissez un mot de passe ou connectez-vous avec Google (avec l'adresse e-mail qui a reçu cette invitation).
</p>"""

    cta_html = f"""\
<tr>
  <td style="padding:35px 30px 11px 30px;font-size:0;background-color:{C.white};border-bottom:1px solid {C.gray_200};">
    <div style="font-family:Arial,sans-serif;font-size:16px;line-height:22px;color:{C.gray_900};">
      <p style="margin:0 0 18px;">
        <a href="{safe_url}" style="background:{C.brand_500};text-decoration:none;padding:14px 32px;color:{C.white};border-radius:8px;display:inline-block;font-weight:bold;">
          Activer mon compte
        </a>
      </p>
      <p style="margin:0;font-size:13px;line-height:20px;color:{C.gray_500};">
        Lien direct : <a href="{safe_url}" style="color:{C.brand_500};word-break:break-all;">{safe_url}</a>
      </p>
    </div>
  </td>
</tr>"""

    secondary_html = f"""\
<tr>
  <td style="padding:24px 30px 30px 30px;background-color:{C.white};">
    <p style="margin:0 0 10px;font-size:14px;line-height:20px;color:{C.gray_500};">
      Ce lien est personnel, à usage unique et expire automatiquement.
    </p>
    <p style="margin:0;font-size:14px;line-height:20px;color:{C.gray_500};">
      Si vous n&apos;attendiez pas cette invitation, ignorez cet email.
    </p>
  </td>
</tr>"""

    return _layout(
        settings=settings,
        title="Invitation Processing Support Platform",
        main_html=main_html,
        cta_html=cta_html,
        secondary_html=secondary_html,
    )


def render_password_reset_email(*, settings: Settings, prenom: str, reset_url: str) -> str:
    safe_prenom = escape(prenom.strip() or "collègue")
    safe_url = escape(reset_url)

    main_html = f"""\
<p style="margin:0 0 12px;color:{C.gray_900};">Bonjour {safe_prenom},</p>
<p style="margin:0;color:{C.gray_600};">
  Vous avez demandé à réinitialiser votre mot de passe sur <strong>{escape(settings.app_name)}</strong>.
  Le lien ci-dessous est valable 1 heure et ne peut être utilisé qu'une fois.
</p>"""

    cta_html = f"""\
<tr>
  <td style="padding:35px 30px 11px 30px;font-size:0;background-color:{C.white};border-bottom:1px solid {C.gray_200};">
    <div style="font-family:Arial,sans-serif;font-size:16px;line-height:22px;color:{C.gray_900};">
      <p style="margin:0 0 18px;">
        <a href="{safe_url}" style="background:{C.brand_500};text-decoration:none;padding:14px 32px;color:{C.white};border-radius:8px;display:inline-block;font-weight:bold;">
          Choisir un nouveau mot de passe
        </a>
      </p>
      <p style="margin:0;font-size:13px;line-height:20px;color:{C.gray_500};">
        Lien direct : <a href="{safe_url}" style="color:{C.brand_500};word-break:break-all;">{safe_url}</a>
      </p>
    </div>
  </td>
</tr>"""

    secondary_html = f"""\
<tr>
  <td style="padding:24px 30px 30px 30px;background-color:{C.white};">
    <p style="margin:0;font-size:14px;line-height:20px;color:{C.gray_500};">
      Si vous n&apos;êtes pas à l&apos;origine de cette demande, ignorez cet e-mail : votre mot de passe reste inchangé.
    </p>
  </td>
</tr>"""

    return _layout(
        settings=settings,
        title="Réinitialisation du mot de passe",
        main_html=main_html,
        cta_html=cta_html,
        secondary_html=secondary_html,
    )
