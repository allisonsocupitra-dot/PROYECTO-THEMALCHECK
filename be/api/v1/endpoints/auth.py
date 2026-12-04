import math
import threading
import time
from typing import Dict, Tuple

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from api.deps import get_db
from src.models.usuario import Usuario
from src.models.rol import Rol
from src.models.clave_admin import ClaveAdmin
from src.schemas.usuario import UsuarioCreate, UsuarioLogin, UsuarioOut, LoginResponse
from src.core.security import hash_password, verify_password

router = APIRouter()

# Clave que manda el frontend -> nombre del rol en la tabla `rol`
ROLES = {
    "tecnico": "Tecnico",
    "admin": "Administrador",
}

# ---------------------------------------------------------------------------
# Bloqueo de cuenta por intentos fallidos de inicio de sesión
#
# Tras MAX_INTENTOS_FALLIDOS intentos seguidos fallidos, la cuenta queda
# bloqueada MINUTOS_BLOQUEO minutos (incluso si después se escribe la
# contraseña correcta). Un inicio de sesión exitoso reinicia el contador.
#
# Los intentos se guardan en la memoria del backend, así que no hace falta
# cambiar la base de datos. Se reinician si el contenedor se reinicia.
# ---------------------------------------------------------------------------
MAX_INTENTOS_FALLIDOS = 5
MINUTOS_BLOQUEO = 15

# correo -> {"fallos": int, "bloqueado_hasta": float (time.monotonic)}
_intentos: Dict[str, dict] = {}
_candado = threading.Lock()


def _clave(correo: str) -> str:
    return correo.strip().lower()


def segundos_de_bloqueo(correo: str) -> int:
    """Segundos que le faltan a la cuenta para desbloquearse (0 si no está bloqueada)."""
    clave = _clave(correo)
    with _candado:
        registro = _intentos.get(clave)
        if not registro or not registro["bloqueado_hasta"]:
            return 0
        restante = registro["bloqueado_hasta"] - time.monotonic()
        if restante <= 0:
            del _intentos[clave]  # el bloqueo venció: se empieza de cero
            return 0
        return math.ceil(restante)


def registrar_fallo(correo: str) -> Tuple[int, int]:
    """Cuenta un intento fallido. Devuelve (intentos_restantes, segundos_de_bloqueo)."""
    clave = _clave(correo)
    with _candado:
        registro = _intentos.setdefault(clave, {"fallos": 0, "bloqueado_hasta": 0.0})
        registro["fallos"] += 1
        if registro["fallos"] >= MAX_INTENTOS_FALLIDOS:
            registro["bloqueado_hasta"] = time.monotonic() + MINUTOS_BLOQUEO * 60
            return 0, MINUTOS_BLOQUEO * 60
        return MAX_INTENTOS_FALLIDOS - registro["fallos"], 0


def limpiar_intentos(correo: str) -> None:
    with _candado:
        _intentos.pop(_clave(correo), None)


def _error_bloqueo(segundos: int) -> HTTPException:
    return HTTPException(
        status_code=423,
        detail={"codigo": "CUENTA_BLOQUEADA", "segundos_restantes": segundos},
        headers={"Retry-After": str(segundos)},
    )


def obtener_rol(db: Session, clave: str) -> Rol:
    nombre = ROLES.get(clave)
    rol = db.query(Rol).filter(Rol.tipo_rol == nombre).first() if nombre else None
    if not rol:
        raise HTTPException(status_code=400, detail="Rol no válido")
    return rol


@router.post("/register", response_model=UsuarioOut, status_code=status.HTTP_201_CREATED)
def register(usuario_in: UsuarioCreate, db: Session = Depends(get_db)):
    existente = db.query(Usuario).filter(
        Usuario.correo_usuario == usuario_in.correo_usuario
    ).first()
    if existente:
        raise HTTPException(status_code=400, detail="El correo ya está registrado")

    rol = obtener_rol(db, usuario_in.rol)

    nuevo_usuario = Usuario(
        nombre_usuario=usuario_in.nombre_usuario,
        correo_usuario=usuario_in.correo_usuario,
        contraseña_usuario=hash_password(usuario_in.contraseña_usuario),
        id_rol=rol.id_rol,
    )
    db.add(nuevo_usuario)
    db.commit()
    db.refresh(nuevo_usuario)
    return nuevo_usuario


@router.post("/login", response_model=LoginResponse)
def login(datos_login: UsuarioLogin, db: Session = Depends(get_db)):
    usuario = db.query(Usuario).filter(
        Usuario.correo_usuario == datos_login.correo_usuario
    ).first()

    # El correo no existe en la base de datos
    if not usuario:
        raise HTTPException(status_code=404, detail="USUARIO_NO_REGISTRADO")

    # Si la cuenta está bloqueada, ni siquiera se revisa la contraseña
    segundos = segundos_de_bloqueo(usuario.correo_usuario)
    if segundos > 0:
        raise _error_bloqueo(segundos)

    # El correo existe pero la contraseña no coincide
    if not verify_password(datos_login.contraseña_usuario, usuario.contraseña_usuario):
        intentos_restantes, bloqueo = registrar_fallo(usuario.correo_usuario)
        if bloqueo > 0:
            raise _error_bloqueo(bloqueo)
        raise HTTPException(
            status_code=401,
            detail={"codigo": "CREDENCIALES_INVALIDAS", "intentos_restantes": intentos_restantes},
        )

    if not usuario.rol:
        raise HTTPException(status_code=400, detail="El usuario no tiene un rol asignado")

    rol_seleccionado = obtener_rol(db, datos_login.rol)

    if usuario.rol.tipo_rol != rol_seleccionado.tipo_rol:
        raise HTTPException(
            status_code=403,
            detail=f"Esta cuenta está registrada como {usuario.rol.tipo_rol}."
        )

    # Clave de administración, solo se exige a cuentas de administrador.
    # Un intento con la clave equivocada también cuenta como fallo.
    if usuario.rol.tipo_rol == ROLES["admin"]:
        registro = db.query(ClaveAdmin).first()
        if (
            not datos_login.clave_admin
            or not registro
            or not verify_password(datos_login.clave_admin, registro.clave_hash)
        ):
            _, bloqueo = registrar_fallo(usuario.correo_usuario)
            if bloqueo > 0:
                raise _error_bloqueo(bloqueo)
            raise HTTPException(status_code=403, detail="CLAVE_ADMIN_INVALIDA")

    # Inicio de sesión correcto: se reinicia el contador de intentos
    limpiar_intentos(usuario.correo_usuario)

    return {
        "id_usuario": usuario.id_usuario,
        "nombre_usuario": usuario.nombre_usuario,
        "correo_usuario": usuario.correo_usuario,
        "rol": usuario.rol.tipo_rol,
    }