import pytest
from jose import jwt

from src.core.config import settings
from src.core.security import (
    create_access_token,
    crear_token_recuperacion,
    verificar_token_recuperacion,
)


def test_create_access_token_contiene_datos_y_exp():
    token = create_access_token({"sub": "ana@test.com"})
    payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    assert payload["sub"] == "ana@test.com"
    assert "exp" in payload


def test_token_recuperacion_ida_y_vuelta():
    token = crear_token_recuperacion("ana@test.com")
    assert verificar_token_recuperacion(token) == "ana@test.com"


def test_verificar_token_con_tipo_incorrecto():
    token = create_access_token({"sub": "ana@test.com"})  # no tiene tipo="recuperacion"
    with pytest.raises(ValueError):
        verificar_token_recuperacion(token)


def test_verificar_token_basura():
    with pytest.raises(ValueError):
        verificar_token_recuperacion("esto.no.es.un.token")