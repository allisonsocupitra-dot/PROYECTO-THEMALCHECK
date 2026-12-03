import re
from datetime import date
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from api.deps import get_db
from src.models.informe import Informe
from src.schemas.informe import ExportarInformeRequest
from src.services.pdf_export import generar_pdf_informe

router = APIRouter(tags=["Informe"])

DOCX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

CARPETA_UPLOADS = Path("uploads")
CARPETA_PDFS = CARPETA_UPLOADS / "informes_pdf"
# Guarda el JSON completo con el que se armó cada informe (imagen con marcas,
# puntos, parámetros...). Con eso el admin puede regenerar PDF / DOC / Excel / imagen.
CARPETA_DATOS = CARPETA_UPLOADS / "informes_datos"


# ---------- utilidades ----------

def _nombre_base(nombre_archivo: str) -> str:
    """Nombre de archivo seguro. Conserva la carpeta (nodo_1, nodo_3...) para que dos
    imágenes con el mismo nombre en nodos distintos no se pisen entre sí."""
    return re.sub(r"[^\w\-. ]", "_", nombre_archivo, flags=re.ASCII).strip() or "informe"


def _a_json(data: ExportarInformeRequest) -> str:
    # Compatible con pydantic v1 y v2
    return data.model_dump_json() if hasattr(data, "model_dump_json") else data.json()


def _desde_json(texto: str) -> ExportarInformeRequest:
    if hasattr(ExportarInformeRequest, "model_validate_json"):
        return ExportarInformeRequest.model_validate_json(texto)
    return ExportarInformeRequest.parse_raw(texto)


def _generar_pdf(data: ExportarInformeRequest) -> bytes:
    try:
        return generar_pdf_informe(data)
    except Exception as e:  # el frontend muestra este detalle si algo falla
        raise HTTPException(status_code=500, detail=f"No se pudo generar el PDF: {e}")


def _guardar_informe(data: ExportarInformeRequest, db: Session, pdf_bytes: bytes) -> Informe:
    """Crea o ACTUALIZA el informe de esa imagen para ese técnico (upsert).
    La clave es (id_usuario, nombre_archivo): editar y volver a guardar no duplica filas."""
    nombre_pdf = f"{_nombre_base(data.nombre_archivo)}.pdf"
    CARPETA_PDFS.mkdir(parents=True, exist_ok=True)
    (CARPETA_PDFS / nombre_pdf).write_bytes(pdf_bytes)

    informe = (
        db.query(Informe)
        .filter(
            Informe.id_usuario == data.id_usuario,
            Informe.nombre_archivo == data.nombre_archivo,
        )
        .first()
    )
    if informe is None:
        informe = Informe(id_usuario=data.id_usuario, nombre_archivo=data.nombre_archivo)
        db.add(informe)

    informe.fecha_generacion = date.today()
    informe.nivel_riesgo = data.nivel_riesgo
    informe.observaciones = data.observaciones
    informe.estado = data.estado
    informe.ruta_pdf = f"informes_pdf/{nombre_pdf}"

    try:
        db.commit()
        db.refresh(informe)
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail=f"No se pudo registrar el informe (revisa id_usuario, estado y nivel_riesgo): {e.__class__.__name__}",
        )

    CARPETA_DATOS.mkdir(parents=True, exist_ok=True)
    (CARPETA_DATOS / f"{informe.id_informe}.json").write_text(_a_json(data), encoding="utf-8")
    return informe


def _obtener_informe(id_informe: int, db: Session) -> Informe:
    informe = db.query(Informe).filter(Informe.id_informe == id_informe).first()
    if informe is None:
        raise HTTPException(status_code=404, detail="Informe no encontrado")
    return informe


def _leer_datos(id_informe: int) -> ExportarInformeRequest:
    ruta = CARPETA_DATOS / f"{id_informe}.json"
    if not ruta.exists():
        raise HTTPException(
            status_code=404,
            detail="Este informe se creó antes de guardar sus datos. "
                   "Ábrelo en el visor y pulsa Guardar para poder descargarlo en todos los formatos.",
        )
    return _desde_json(ruta.read_text(encoding="utf-8"))


# ---------- endpoints del técnico (visor) ----------

@router.post("/guardar")
def guardar_informe(data: ExportarInformeRequest, db: Session = Depends(get_db)):
    """Guarda (o actualiza) el informe SIN descargar nada: queda visible para el admin."""
    pdf_bytes = _generar_pdf(data)
    informe = _guardar_informe(data, db, pdf_bytes)
    return {"id_informe": informe.id_informe, "ruta_pdf": informe.ruta_pdf}


@router.post("/exportar")
def exportar_informe(data: ExportarInformeRequest, db: Session = Depends(get_db)):
    """Genera el PDF, guarda/actualiza el informe y devuelve el archivo."""
    pdf_bytes = _generar_pdf(data)
    informe = _guardar_informe(data, db, pdf_bytes)
    nombre_pdf = f"{_nombre_base(data.nombre_archivo)}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{nombre_pdf}"',
            "X-Id-Informe": str(informe.id_informe),
        },
    )


@router.post("/exportar-doc")
def exportar_informe_doc(data: ExportarInformeRequest):
    """Mismo reporte que el PDF, pero en Word (.docx). No crea registro en BD."""
    try:
        # Import aquí: si falta python-docx, solo falla esta exportación
        from src.services.docx_export import generar_docx_informe

        docx_bytes = generar_docx_informe(data)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"No se pudo generar el DOC: {e}")

    nombre_docx = f"{_nombre_base(data.nombre_archivo)}.docx"
    return Response(
        content=docx_bytes,
        media_type=DOCX_MEDIA_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{nombre_docx}"'},
    )


# ---------- endpoints del administrador ----------

@router.get("/{id_informe}/datos")
def datos_informe(id_informe: int, db: Session = Depends(get_db)):
    """Devuelve el JSON guardado. El frontend lo usa para el Excel y la imagen."""
    _obtener_informe(id_informe, db)
    data = _leer_datos(id_informe)
    return Response(content=_a_json(data), media_type="application/json")


@router.get("/{id_informe}/pdf")
def descargar_pdf(id_informe: int, db: Session = Depends(get_db)):
    informe = _obtener_informe(id_informe, db)
    ruta = CARPETA_UPLOADS / informe.ruta_pdf
    if not ruta.exists():
        raise HTTPException(status_code=404, detail="El PDF de este informe no existe en el servidor")
    return Response(
        content=ruta.read_bytes(),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{ruta.name}"'},
    )


@router.get("/{id_informe}/doc")
def descargar_doc(id_informe: int, db: Session = Depends(get_db)):
    _obtener_informe(id_informe, db)
    data = _leer_datos(id_informe)
    try:
        from src.services.docx_export import generar_docx_informe

        docx_bytes = generar_docx_informe(data)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"No se pudo generar el DOC: {e}")

    nombre_docx = f"{_nombre_base(data.nombre_archivo)}.docx"
    return Response(
        content=docx_bytes,
        media_type=DOCX_MEDIA_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{nombre_docx}"'},
    )