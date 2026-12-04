from pydantic import BaseModel, EmailStr


class SolicitudRecuperacion(BaseModel):
    correo_usuario: EmailStr


class RestablecerContrasena(BaseModel):
    token: str
    nueva_contrasena: str