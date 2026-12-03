import numpy as np
import pytest
from unittest.mock import MagicMock

from src.services import dji_thermal_sdk as sdk
from src.services.dji_thermal_sdk import (
    DjiThermalSdkError,
    es_dji_rjpeg,
    medir_temperatura_matriz,
    temperatura_en_punto,
    temperatura_en_region,
    temperatura_en_region_detallada,
)


# ------------------------------------------------------------ DLL falsa
def _dll_falso(falla=None, ancho=4, alto=3):
    dll = MagicMock()

    def create(buf, tam, ref):
        return 1 if falla == "create" else 0

    def resolucion(handle, ref):
        if falla == "resolucion":
            return 1
        ref._obj.width = ancho
        ref._obj.height = alto
        return 0

    def params(handle, ref):
        return 1 if falla == "params" else 0

    def medir(handle, ptr, tam):
        if falla == "medir":
            return 1
        for i in range(ancho * alto):
            ptr[i] = float(i)
        return 0

    dll.dirp_create_from_rjpeg.side_effect = create
    dll.dirp_get_rjpeg_resolution.side_effect = resolucion
    dll.dirp_set_measurement_params.side_effect = params
    dll.dirp_measure_ex.side_effect = medir
    return dll


@pytest.fixture
def jpg(tmp_path):
    ruta = tmp_path / "imagen.jpg"
    ruta.write_bytes(b"contenido-falso")
    return str(ruta)


# ------------------------------------------------------ medir_temperatura_matriz
def test_medir_temperatura_matriz_ok(monkeypatch, jpg):
    dll = _dll_falso()
    monkeypatch.setattr(sdk, "_cargar_libreria", lambda: dll)

    matriz = medir_temperatura_matriz(jpg)

    assert matriz.shape == (3, 4)
    assert matriz.dtype == np.float32
    assert matriz[0, 0] == 0
    assert matriz[2, 3] == 11
    dll.dirp_destroy.assert_called_once()


@pytest.mark.parametrize("falla", ["create", "resolucion", "params", "medir"])
def test_medir_temperatura_matriz_errores_del_sdk(monkeypatch, jpg, falla):
    dll = _dll_falso(falla=falla)
    monkeypatch.setattr(sdk, "_cargar_libreria", lambda: dll)

    with pytest.raises(DjiThermalSdkError):
        medir_temperatura_matriz(jpg)

    if falla == "create":
        dll.dirp_destroy.assert_not_called()  # nunca se creó el handle
    else:
        dll.dirp_destroy.assert_called_once()  # el finally limpia siempre


# ------------------------------------------------------------- es_dji_rjpeg
def test_es_dji_rjpeg_true(monkeypatch, jpg):
    dll = _dll_falso()
    monkeypatch.setattr(sdk, "_cargar_libreria", lambda: dll)
    assert es_dji_rjpeg(jpg) is True
    dll.dirp_destroy.assert_called_once()


def test_es_dji_rjpeg_false_si_el_sdk_rechaza(monkeypatch, jpg):
    monkeypatch.setattr(sdk, "_cargar_libreria", lambda: _dll_falso(falla="create"))
    assert es_dji_rjpeg(jpg) is False


def test_es_dji_rjpeg_false_si_hay_excepcion(tmp_path):
    # el archivo no existe -> read_bytes lanza error -> except devuelve False
    assert es_dji_rjpeg(str(tmp_path / "no_existe.jpg")) is False


# -------------------------------------------------------- _cargar_libreria
def _preparar_carpeta(monkeypatch, tmp_path, sistema, nombre_lib):
    monkeypatch.setattr(sdk, "_CARPETA_SDK", tmp_path)
    monkeypatch.setattr(sdk.platform, "system", lambda: sistema)
    monkeypatch.setattr(sdk.platform, "architecture", lambda: ("64bit", ""))
    carpeta = tmp_path / sistema.lower() / "release_x64"
    carpeta.mkdir(parents=True)
    if nombre_lib:
        (carpeta / nombre_lib).write_bytes(b"x")
    return carpeta


def test_cargar_libreria_macos_no_soportado(monkeypatch):
    monkeypatch.setattr(sdk.platform, "system", lambda: "Darwin")
    with pytest.raises(DjiThermalSdkError):
        sdk._cargar_libreria()


def test_cargar_libreria_no_existe(monkeypatch, tmp_path):
    _preparar_carpeta(monkeypatch, tmp_path, "Linux", nombre_lib=None)
    with pytest.raises(DjiThermalSdkError):
        sdk._cargar_libreria()


def test_cargar_libreria_linux(monkeypatch, tmp_path):
    _preparar_carpeta(monkeypatch, tmp_path, "Linux", "libdirp.so")
    cdll = MagicMock()
    monkeypatch.setattr(sdk, "CDLL", cdll)
    assert sdk._cargar_libreria() is cdll.return_value


def test_cargar_libreria_windows(monkeypatch, tmp_path):
    _preparar_carpeta(monkeypatch, tmp_path, "Windows", "libdirp.dll")
    cdll = MagicMock()
    agregar = MagicMock()
    monkeypatch.setattr(sdk, "CDLL", cdll)
    monkeypatch.setattr(sdk.os, "add_dll_directory", agregar, raising=False)

    assert sdk._cargar_libreria() is cdll.return_value
    agregar.assert_called_once()


# --------------------------------------------------- temperatura en punto/región
@pytest.fixture
def matriz():
    return np.arange(20, dtype=np.float32).reshape(4, 5)  # 4 filas x 5 columnas


def test_temperatura_en_punto_ok(matriz):
    assert temperatura_en_punto(matriz, 2, 1) == 7.0  # fila 1, col 2


def test_temperatura_en_punto_fuera_de_rango(matriz):
    with pytest.raises(ValueError):
        temperatura_en_punto(matriz, 5, 0)
    with pytest.raises(ValueError):
        temperatura_en_punto(matriz, 0, -1)


def test_temperatura_en_region_ok(matriz):
    # valores: 6, 7, 11, 12 -> min 6, promedio 9, max 12
    assert temperatura_en_region(matriz, 1, 1, 2, 2) == (6.0, 9.0, 12.0)


def test_temperatura_en_region_coordenadas_invertidas_y_fuera_de_rango(matriz):
    # esquinas al revés y pasándose del borde: se normalizan y se recortan
    assert temperatura_en_region(matriz, 100, 100, 3, 2) == temperatura_en_region(
        matriz, 3, 2, 4, 3
    )


def test_temperatura_en_region_detallada_posiciones(matriz):
    r = temperatura_en_region_detallada(matriz, 1, 1, 3, 2)
    assert r["temp_min"] == 6.0
    assert r["temp_max"] == 13.0
    assert r["pos_min"] == {"x": 1, "y": 1}
    assert r["pos_max"] == {"x": 3, "y": 2}


def test_temperatura_en_region_vacia():
    with pytest.raises(ValueError):
        temperatura_en_region_detallada(np.empty((0, 0), dtype=np.float32), 0, 0, 1, 1)