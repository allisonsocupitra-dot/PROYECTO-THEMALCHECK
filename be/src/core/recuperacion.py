import smtplib
from email.message import EmailMessage
from email.utils import formataddr
from urllib.parse import quote

from src.core.config import settings


def enviar_correo_recuperacion(destinatario: str, token: str) -> None:
    """Envía por Brevo (SMTP) el correo con el enlace para restablecer la contraseña."""
    if not (settings.SMTP_USER and settings.SMTP_PASSWORD and settings.SMTP_FROM):
        raise RuntimeError(
            "Falta configurar SMTP_USER, SMTP_PASSWORD o SMTP_FROM en el archivo .env"
        )

    enlace = (
        f"{settings.FRONTEND_URL.rstrip('/')}"
        f"/restablecer-contrasena?token={quote(token)}"
    )
    minutos = settings.TOKEN_EXPIRACION_MINUTOS

    mensaje = EmailMessage()
    mensaje["Subject"] = "Recuperación de contraseña - ThermalCheck"
    # El remitente es el correo verificado en Brevo, NO el login SMTP
    mensaje["From"] = formataddr(("ThermalCheck", settings.SMTP_FROM))
    mensaje["To"] = destinatario

    mensaje.set_content(
        "Hola,\n\n"
        "Recibimos una solicitud para restablecer la contraseña de tu cuenta "
        "de ThermalCheck.\n\n"
        f"Abre este enlace para crear una nueva contraseña "
        f"(vence en {minutos} minutos):\n{enlace}\n\n"
        "Si no fuiste tú, ignora este mensaje: tu contraseña no cambiará.\n\n"
        "Equipo ThermalCheck"
    )

    mensaje.add_alternative(
        f"""\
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
""",
        subtype="html",
    )

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20) as servidor:
        servidor.starttls()
        servidor.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        servidor.send_message(
            mensaje,
            from_addr=settings.SMTP_FROM,
            to_addrs=[destinatario],
        )