import base64
from io import BytesIO
from types import SimpleNamespace

from PIL import Image as PILImage

from src.services import pdf_export
from src.services.pdf_export import (
    _color_en,
    _leer_imagen,
    _paleta,
    _temp,
    generar_pdf_informe,
)


def _imagen_base64(prefijo=False):
    buf = BytesIO()
    PILImage.new("RGB", (40, 30), (200, 100, 50)).save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode()
    return f"data:image/png;base64,{b64}" if prefijo else b64


def _datos(**extra):
    base = dict(
        nombre_archivo="DJI_0001_T.JPG",
        fecha="2026-12-03",
        imagen_base64=_imagen_base64(),
        escala=SimpleNamespace(
            colores=["#000000", "#a21caf", "#fde047"], temp_max=85.5, temp_min=20.1
        ),
        puntos=[
            SimpleNamespace(tipo="punto", etiqueta="P1", valor=45.2),
            SimpleNamespace(
                tipo="area", etiqueta="A1", valor_max=80.0, valor_min=30.0, valor_avg=55.0
            ),
        ],
        parametros={"Emissivity": "0.95", "Distance": "5 m"},
        info_imagen={"Model": "M30T", "Size": "640x512"},
        observaciones="Conexión caliente\nRevisar tablero",
    )
    base.update(extra)
    return SimpleNamespace(**base)


def test_pdf_completo_genera_bytes_validos():
    pdf = generar_pdf_informe(_datos())
    assert pdf.startswith(b"%PDF")
    assert len(pdf) > 1000


def test_pdf_con_imagen_data_uri():
    pdf = generar_pdf_informe(_datos(imagen_base64=_imagen_base64(prefijo=True)))
    assert pdf.startswith(b"%PDF")


def test_pdf_minimo_sin_imagen_ni_secciones_opcionales():
    pdf = generar_pdf_informe(
        _datos(
            imagen_base64=None,
            escala=None,
            puntos=[],
            parametros={},
            info_imagen={},
            observaciones="   ",
            fecha=None,
        )
    )
    assert pdf.startswith(b"%PDF")


def test_pdf_sin_logo(monkeypatch, tmp_path):
    monkeypatch.setattr(pdf_export, "RUTA_LOGO", tmp_path / "no_existe.png")
    assert generar_pdf_informe(_datos()).startswith(b"%PDF")


def test_pdf_escala_invertida_y_sin_temperaturas(monkeypatch):
    monkeypatch.setattr(pdf_export, "INVERTIR_ESCALA", True)
    escala = SimpleNamespace(colores=["#000000", "#ffffff"], temp_max=None, temp_min=None)
    assert generar_pdf_informe(_datos(escala=escala)).startswith(b"%PDF")


def test_pdf_imagen_muy_alta_se_reduce():
    buf = BytesIO()
    PILImage.new("RGB", (10, 400), (0, 0, 0)).save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode()
    assert generar_pdf_informe(_datos(imagen_base64=b64)).startswith(b"%PDF")


def test_temp_formatea_valor_y_none():
    assert _temp(12.34) == "12.3°C"
    assert _temp(None) == "—"


def test_paleta_invalida_usa_la_por_defecto():
    paleta = _paleta(["no-es-color", "tampoco"])
    assert len(paleta) == len(pdf_export.PALETA_POR_DEFECTO)


def test_color_en_extremos_e_intermedio():
    paleta = _paleta(["#000000", "#ffffff"])
    assert _color_en(paleta, 0).red == 0
    assert _color_en(paleta, 1).red == 1
    assert 0.4 < _color_en(paleta, 0.5).red < 0.6
    assert _color_en(paleta, 5).red == 1  # t se limita a 1


def test_leer_imagen_casos_invalidos():
    assert _leer_imagen(None) == (None, 0, 0)
    assert _leer_imagen("esto-no-es-base64!!") == (None, 0, 0)