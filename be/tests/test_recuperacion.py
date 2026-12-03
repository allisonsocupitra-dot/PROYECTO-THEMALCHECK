import email
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from src.core import recuperacion


def test_enviar_correo_recuperacion(monkeypatch):
    monkeypatch.setattr(
        recuperacion,
        "settings",
        SimpleNamespace(
            FRONTEND_URL="http://localhost:5173",
            SMTP_HOST="smtp.test.com",
            SMTP_PORT=587,
            SMTP_USER="noreply@test.com",
            SMTP_PASSWORD="secreto",
        ),
    )

    with patch("src.core.recuperacion.smtplib.SMTP") as smtp_mock:
        servidor = MagicMock()
        smtp_mock.return_value.__enter__.return_value = servidor

        recuperacion.enviar_correo_recuperacion("ana@test.com")

        smtp_mock.assert_called_once_with("smtp.test.com", 587)
        servidor.starttls.assert_called_once()
        servidor.login.assert_called_once_with("noreply@test.com", "secreto")
        servidor.sendmail.assert_called_once()

        remitente, destino, contenido = servidor.sendmail.call_args[0]
        assert remitente == "noreply@test.com"
        assert destino == "ana@test.com"

        mensaje = email.message_from_string(contenido)
        html = mensaje.get_payload()[0].get_payload(decode=True).decode("utf-8")
        assert "restablecer-contrasena?correo=ana@test.com" in html