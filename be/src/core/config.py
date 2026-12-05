from urllib.parse import quote_plus

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    PROJECT_NAME: str = "ThermalCheck API"
    SECRET_KEY: str = "TU_CLAVE_SECRETA_SUPER_SEGURA_CAMBIAME_EN_PRODUCCION"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTOS: int = 60 * 24

    DB_USER: str = "root"
    DB_PASSWORD: str = ""
    DB_HOST: str = "127.0.0.1"
    DB_PORT: str = "3355"
    DB_NAME: str = "thermalcheck"

    @property
    def DATABASE_URL(self) -> str:
        return (
            f"mysql+pymysql://{self.DB_USER}:{quote_plus(str(self.DB_PASSWORD))}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
        )

    # --- Recuperación de contraseña (Brevo) ---
    SMTP_HOST: str = "smtp-relay.brevo.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""  # remitente verificado en Brevo
    FRONTEND_URL: str = "http://localhost"
    TOKEN_EXPIRACION_MINUTOS: int = 30
    RECUPERACION_SECRET_KEY: str = ""  # obligatoria: sin ella el backend no genera enlaces

    class Config:
        env_file = ".env"


settings = Settings()