from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from src.core import recuperacion


def _settings_falso(**extra):
    base = dict(
        FRONTEND_URL="http://localhost:5173",
        BREVO_API_KEY="xkeysib-prueba",
        SMTP_FROM="noreply@test.com",
        TOKEN_EXPIRACION_MINUTOS=30,
    )
    base.update(extra)
    return SimpleNamespace(**base)


def test_enviar_correo_recuperacion(monkeypatch):
    monkeypatch.setattr(recuperacion, "settings", _settings_falso())

    with patch("src.core.recuperacion.requests.post") as post_mock:
        post_mock.return_value = MagicMock(ok=True, status_code=201)

        recuperacion.enviar_correo_recuperacion("ana@test.com", "abc123")

        post_mock.assert_called_once()
        args, kwargs = post_mock.call_args
        assert args[0] == "https://api.brevo.com/v3/smtp/email"
        assert kwargs["headers"]["api-key"] == "xkeysib-prueba"

        cuerpo = kwargs["json"]
        assert cuerpo["sender"]["email"] == "noreply@test.com"
        assert cuerpo["to"] == [{"email": "ana@test.com"}]
        assert "restablecer-contrasena?token=abc123" in cuerpo["htmlContent"]
        assert "restablecer-contrasena?token=abc123" in cuerpo["textContent"]


def test_falla_si_brevo_rechaza(monkeypatch):
    monkeypatch.setattr(recuperacion, "settings", _settings_falso())

    with patch("src.core.recuperacion.requests.post") as post_mock:
        post_mock.return_value = MagicMock(ok=False, status_code=401, text="Key not found")

        with pytest.raises(RuntimeError):
            recuperacion.enviar_correo_recuperacion("ana@test.com", "abc123")


def test_falla_si_falta_la_clave(monkeypatch):
    monkeypatch.setattr(recuperacion, "settings", _settings_falso(BREVO_API_KEY=""))

    with pytest.raises(RuntimeError):
        recuperacion.enviar_correo_recuperacion("ana@test.com", "abc123")