import shutil
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session

from api.deps import get_db  # ajusta el import según tu estructura real
from src.models.imagen_termografica import ImagenTermografica
from src.schemas.imagen import ImagenTermograficaOut
from src.services.thermal_extractor import extraer_propiedades_imagen

from .comun import obtener_registro_o_404

router = APIRouter()

CARPETA_SUBIDAS = Path("uploads/termograficas")
CARPETA_SUBIDAS.mkdir(parents=True, exist_ok=True)

# Formatos permitidos
EXTENSIONES_PERMITIDAS = {".jpg", ".jpeg", ".png", ".tif", ".tiff"}

# Primeros bytes (firma) reales de cada formato: así un archivo renombrado
# (por ejemplo un .exe o .bmp llamado foto.jpg) no pasa la validación.
FIRMAS_IMAGEN = (
    b"\xff\xd8\xff",              # JPEG
    b"\x89PNG\r\n\x1a\n",         # PNG
    b"II*\x00",                   # TIFF little-endian
    b"MM\x00*",                   # TIFF big-endian
    b"II+\x00",                   # BigTIFF little-endian
    b"MM\x00+",                   # BigTIFF big-endian
)

MENSAJE_FORMATO = "Formato no permitido. Solo se aceptan imágenes JPG, PNG o TIFF."

# Tamaño máximo por archivo: 50 MB
TAMANO_MAXIMO_BYTES = 50 * 1024 * 1024
MENSAJE_TAMANO = "El archivo excede el tamaño máximo permitido (50 MB)"


def validar_archivo_imagen(archivo: UploadFile) -> str:
    """Valida extensión, tamaño y contenido real. Devuelve la extensión en minúsculas."""
    extension = Path(archivo.filename or "").suffix.lower()
    if extension not in EXTENSIONES_PERMITIDAS:
        raise HTTPException(status_code=400, detail=MENSAJE_FORMATO)

    # Tamaño: se mide posicionándose al final del archivo y volviendo al inicio
    archivo.file.seek(0, 2)
    tamano = archivo.file.tell()
    archivo.file.seek(0)
    if tamano >= TAMANO_MAXIMO_BYTES:
        raise HTTPException(status_code=413, detail=MENSAJE_TAMANO)

    cabecera = archivo.file.read(8)
    archivo.file.seek(0)
    if not cabecera.startswith(FIRMAS_IMAGEN):
        raise HTTPException(
            status_code=400,
            detail="El archivo no es una imagen JPG, PNG o TIFF válida.",
        )

    return extension


@router.post("/upload", response_model=ImagenTermograficaOut)
def subir_imagen(
    archivo: UploadFile = File(...),
    id_usuario: Optional[int] = Form(None),
    carpeta: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    extension = validar_archivo_imagen(archivo)

    nombre_unico = f"{uuid.uuid4().hex}{extension}"
    ruta_destino = CARPETA_SUBIDAS / nombre_unico

    with ruta_destino.open("wb") as buffer:
        shutil.copyfileobj(archivo.file, buffer)

    propiedades = extraer_propiedades_imagen(str(ruta_destino), archivo.filename)
    propiedades["ruta_archivo"] = ruta_destino.as_posix()
    propiedades["id_usuario"] = id_usuario
    propiedades["carpeta"] = carpeta

    registro = ImagenTermografica(**propiedades)
    db.add(registro)
    db.commit()
    db.refresh(registro)

    return registro


@router.get("/usuario/{id_usuario}", response_model=List[ImagenTermograficaOut])
def listar_imagenes_usuario(id_usuario: int, db: Session = Depends(get_db)):
    return (
        db.query(ImagenTermografica)
        .filter(ImagenTermografica.id_usuario == id_usuario)
        .order_by(ImagenTermografica.id_imagen)
        .all()
    )


@router.get("/{id_imagen}", response_model=ImagenTermograficaOut)
def obtener_imagen(id_imagen: int, db: Session = Depends(get_db)):
    return obtener_registro_o_404(db, id_imagen)


@router.delete("/{id_imagen}", status_code=204)
def eliminar_imagen(id_imagen: int, db: Session = Depends(get_db)):
    registro = obtener_registro_o_404(db, id_imagen)
    if registro.ruta_archivo:
        try:
            Path(registro.ruta_archivo).unlink(missing_ok=True)
        except OSError:
            pass
    db.delete(registro)
    db.commit()