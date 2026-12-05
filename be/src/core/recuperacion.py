from urllib.parse import quote

import requests

from src.core.config import settings

BREVO_URL = "https://api.brevo.com/v3/smtp/email"


def enviar_correo_recuperacion(destinatario: str, token: str) -> None:
    """Envía por la API de Brevo (HTTPS) el correo para restablecer la contraseña."""
    if not (settings.BREVO_API_KEY and settings.SMTP_FROM):
        raise RuntimeError(
            "Falta configurar BREVO_API_KEY o SMTP_FROM en el archivo .env"
        )

    enlace = (
        f"{settings.FRONTEND_URL.rstrip('/')}"
        f"/restablecer-contrasena?token={quote(token)}"
    )
    minutos = settings.TOKEN_EXPIRACION_MINUTOS

    texto = (
        "Hola,\n\n"
        "Recibimos una solicitud para restablecer la contraseña de tu cuenta "
        "de ThermalCheck.\n\n"
        f"Abre este enlace para crear una nueva contraseña "
        f"(vence en {minutos} minutos):\n{enlace}\n\n"
        "Si no fuiste tú, ignora este mensaje: tu contraseña no cambiará.\n\n"
        "Equipo ThermalCheck"
    )

    html = f"""\
<div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto;">
    <h2 style="color:#1a1a2e;">ThermalCheck</h2>
    <p>Recibimos una solicitud para restablecer tu contraseña.</p>
    <p>Haz clic en el siguiente enlace para continuar. Vence en {minutos} minutos:</p>
    <a href="{enlace}" style="display:inline-block;padding:10px 20px;background:#1a1a2e;color:#fff;text-decoration:none;border-radius:6px;">
        Restablecer contraseña
    </a>
    <p style="margin-top:20px;font-size:12px;color:#666;">
        Si el botón no funciona, copia este enlace en tu navegador:<br>{enlace}
    </p>
    <p style="font-size:12px;color:#666;">
        Si no solicitaste esto, puedes ignorar este correo.
    </p>
</div>
"""

    respuesta = requests.post(
        BREVO_URL,
        headers={
            "api-key": settings.BREVO_API_KEY,
            "accept": "application/json",
            "content-type": "application/json",
        },
        json={
            # El remitente debe ser el verificado en Brevo
            "sender": {"name": "ThermalCheck", "email": settings.SMTP_FROM},
            "to": [{"email": destinatario}],
            "subject": "Recuperación de contraseña - ThermalCheck",
            "htmlContent": html,
            "textContent": texto,
        },
        timeout=20,
    )

    if not respuesta.ok:
        raise RuntimeError(
            f"Brevo rechazó el envío ({respuesta.status_code}): {respuesta.text}"
        )