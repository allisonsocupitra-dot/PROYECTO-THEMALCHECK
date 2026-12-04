import base64
import hashlib
import hmac
import json
import time
from typing import Optional

from src.core.config import settings


def _clave() -> bytes:
    clave = settings.RECUPERACION_SECRET_KEY
    if not clave:
        raise RuntimeError("Falta RECUPERACION_SECRET_KEY en la configuración")
    return clave.encode()


def _b64(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).rstrip(b"=").decode()


def _b64_decode(texto: str) -> bytes:
    return base64.urlsafe_b64decode(texto + "=" * (-len(texto) % 4))


def _firmar(cuerpo: str) -> str:
    return _b64(hmac.new(_clave(), cuerpo.encode(), hashlib.sha256).digest())


def huella_contrasena(hash_contrasena: str) -> str:
    """Huella del hash actual: al cambiar la contraseña, el token deja de servir."""
    return hashlib.sha256(hash_contrasena.encode()).hexdigest()[:16]


def crear_token(correo: str, hash_contrasena: str) -> str:
    payload = {
        "c": correo,
        "f": huella_contrasena(hash_contrasena),
        "exp": int(time.time()) + settings.TOKEN_EXPIRACION_MINUTOS * 60,
    }
    cuerpo = _b64(json.dumps(payload, separators=(",", ":")).encode())
    return f"{cuerpo}.{_firmar(cuerpo)}"


def leer_token(token: str) -> Optional[dict]:
    """Devuelve el payload si la firma es válida y no ha expirado; si no, None."""
    try:
        cuerpo, firma = token.split(".")
        if not hmac.compare_digest(firma, _firmar(cuerpo)):
            return None
        payload = json.loads(_b64_decode(cuerpo))
        if payload["exp"] < time.time():
            return None
        return payload
    except Exception:
        return None