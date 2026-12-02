import ExcelJS from 'exceljs';
import type { ExportarInformePayload } from '../api/Informes';

// ---------------------------------------------------------------------------
// Excel con la misma estructura que el PDF (formato del reporte de DJI Thermal):
//   1. Encabezado: logo + nombre del archivo + fecha
//   2. Imagen térmica con su barra de escala (máx arriba, mín abajo)
//   3. Measurements
//   4. Parameters
//   5. Image Info
//   6. Remarks (observaciones)
// Todo en una sola hoja, lista para imprimir en una página A4 de ancho.
// ---------------------------------------------------------------------------

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const AZUL = 'FF1F4E78';
const GRIS = 'FFF2F2F2';
const COLOR_BORDE = 'FFBFBFBF';

// Si la barra de escala sale al revés (frío arriba), cambia esto a true
const INVERTIR_ESCALA = false;

// Columnas: A-F (contenido), G (barra de escala), H (etiquetas de la escala)
const ANCHOS_COLUMNAS = [14, 14, 14, 14, 14, 14, 6, 12];
const TOTAL_COLUMNAS = ANCHOS_COLUMNAS.length;
const ANCHO_IMAGEN_PX = 6 * (14 * 7 + 5); // columnas A-F en píxeles
const ALTO_FILA_PT = 15; // alto estándar de fila (15 pt = 20 px)
const ALTO_FILA_PX = 20;

export interface OpcionesExcel {
  // Ruta del logo (png o jpg). Por defecto busca /logo.png en la carpeta public.
  // Si no existe, el reporte se genera igual, sin logo.
  logoUrl?: string;
}

// ---------- Utilidades ----------

const relleno = (argb: string): ExcelJS.Fill => ({
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb },
});

const BORDE: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLOR_BORDE } },
  left: { style: 'thin', color: { argb: COLOR_BORDE } },
  bottom: { style: 'thin', color: { argb: COLOR_BORDE } },
  right: { style: 'thin', color: { argb: COLOR_BORDE } },
};

const bordear = (ws: ExcelJS.Worksheet, fila: number, desde: number, hasta: number) => {
  for (let c = desde; c <= hasta; c++) ws.getCell(fila, c).border = BORDE;
};

const formatearGrados = (v?: number | null): string =>
  v === undefined || v === null ? '—' : `${Number(v.toFixed(1))} °C`;

// Convierte "#ff8800", "rgb(255,136,0)" o "255,136,0" en [r, g, b]
const colorARgb = (texto: string): number[] | null => {
  const s = texto.trim();
  const hex = s.match(/^#?([0-9a-f]{6})$/i);
  if (hex) {
    const n = hex[1];
    return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
  }
  const hex3 = s.match(/^#?([0-9a-f]{3})$/i);
  if (hex3) {
    const n = hex3[1];
    return [parseInt(n[0] + n[0], 16), parseInt(n[1] + n[1], 16), parseInt(n[2] + n[2], 16)];
  }
  const rgb = s.match(/(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
};

const interpolar = (paradas: number[][], t: number): number[] => {
  if (paradas.length === 1) return paradas[0];
  const pos = t * (paradas.length - 1);
  const i = Math.min(Math.floor(pos), paradas.length - 2);
  const f = pos - i;
  return paradas[i].map((v, k) => Math.round(v + (paradas[i + 1][k] - v) * f));
};

const rgbAArgb = ([r, g, b]: number[]): string =>
  'FF' +
  [r, g, b]
    .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();

// Intenta cargar el logo; si no existe o no es png/jpg, devuelve null sin romper nada
const cargarLogo = async (
  url: string
): Promise<{ base64: string; extension: 'png' | 'jpeg'; ancho: number; alto: number } | null> => {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;

    const extension = blob.type.includes('png') ? 'png' : /jpe?g/.test(blob.type) ? 'jpeg' : null;
    if (!extension) return null; // svg y otros formatos no los admite el Excel

    const dataUrl: string = await new Promise((resolve, reject) => {
      const lector = new FileReader();
      lector.onload = () => resolve(String(lector.result));
      lector.onerror = () => reject(new Error('No se pudo leer el logo'));
      lector.readAsDataURL(blob);
    });

    const bmp = await createImageBitmap(blob);
    return { base64: dataUrl.split(',')[1], extension, ancho: bmp.width, alto: bmp.height };
  } catch {
    return null;
  }
};

// Barra de título de sección (fondo azul, texto blanco) que ocupa todo el ancho
const tituloSeccion = (ws: ExcelJS.Worksheet, fila: number, texto: string) => {
  ws.mergeCells(fila, 1, fila, TOTAL_COLUMNAS);
  const celda = ws.getCell(fila, 1);
  celda.value = texto;
  celda.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  celda.fill = relleno(AZUL);
  celda.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(fila).height = 20;
};

// Tabla de dos columnas (campo / valor): campo en A:C, valor en D:F
const tablaClaveValor = (ws: ExcelJS.Worksheet, filaInicial: number, datos: Record<string, string>): number => {
  let fila = filaInicial;
  const entradas = Object.entries(datos);

  if (entradas.length === 0) {
    ws.mergeCells(fila, 1, fila, 6);
    const vacia = ws.getCell(fila, 1);
    vacia.value = 'Sin datos';
    vacia.font = { italic: true, color: { argb: 'FF808080' } };
    bordear(ws, fila, 1, 6);
    return fila + 1;
  }

  entradas.forEach(([campo, valor]) => {
    ws.mergeCells(fila, 1, fila, 3);
    ws.mergeCells(fila, 4, fila, 6);
    const celdaCampo = ws.getCell(fila, 1);
    celdaCampo.value = campo;
    celdaCampo.font = { bold: true };
    celdaCampo.fill = relleno(GRIS);
    ws.getCell(fila, 4).value = valor;
    bordear(ws, fila, 1, 6);
    fila += 1;
  });
  return fila;
};

// ---------- Generador principal ----------

export async function generarExcelInforme(
  payload: ExportarInformePayload,
  opciones: OpcionesExcel = {}
): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ThermalCheck';
  wb.created = new Date();

  const ws = wb.addWorksheet('Reporte', { views: [{ showGridLines: false }] });
  ws.columns = ANCHOS_COLUMNAS.map((width) => ({ width }));

  // ===== 1. Encabezado: logo + nombre del archivo + fecha =====
  ws.getRow(1).height = 42;
  const logo = await cargarLogo(opciones.logoUrl ?? '/logo.png');

  if (logo) {
    const proporcionLogo = logo.alto / logo.ancho;
    let anchoLogo = Math.round(40 / proporcionLogo);
    let altoLogo = 40;
    if (anchoLogo > 200) {
      anchoLogo = 200;
      altoLogo = Math.round(200 * proporcionLogo);
    }
    const idLogo = wb.addImage({ base64: logo.base64, extension: logo.extension });
    ws.addImage(idLogo, {
      tl: { col: 0.05, row: 0.1 },
      ext: { width: anchoLogo, height: altoLogo },
    });
  }

  const colTitulo = logo ? 3 : 1;
  ws.mergeCells(1, colTitulo, 1, 6);
  const celdaTitulo = ws.getCell(1, colTitulo);
  celdaTitulo.value = payload.nombre_archivo;
  celdaTitulo.font = { bold: true, size: 16, color: { argb: AZUL } };
  celdaTitulo.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  ws.mergeCells(1, 7, 1, 8);
  const celdaFecha = ws.getCell(1, 7);
  celdaFecha.value = payload.fecha;
  celdaFecha.font = { size: 9, color: { argb: 'FF595959' } };
  celdaFecha.alignment = { vertical: 'middle', horizontal: 'right', wrapText: true };

  // Línea azul bajo el encabezado
  ws.getRow(2).height = 4;
  for (let c = 1; c <= TOTAL_COLUMNAS; c++) ws.getCell(2, c).fill = relleno(AZUL);

  // ===== 2. Imagen térmica + barra de escala =====
  const filaImagen = 4;
  const ancho = Number(payload.info_imagen?.['Width']);
  const alto = Number(payload.info_imagen?.['Height']);
  const proporcion = ancho > 0 && alto > 0 ? alto / ancho : 0.8; // DJI M3T: 640x512
  const altoImagenPx = Math.round(ANCHO_IMAGEN_PX * proporcion);
  const filasImagen = Math.ceil(altoImagenPx / ALTO_FILA_PX);

  for (let i = 0; i < filasImagen; i++) ws.getRow(filaImagen + i).height = ALTO_FILA_PT;

  if (payload.imagen_base64) {
    const base64 = payload.imagen_base64.includes(',')
      ? payload.imagen_base64.split(',')[1]
      : payload.imagen_base64;
    const extension = payload.imagen_base64.startsWith('data:image/png') ? 'png' : 'jpeg';
    const idImagen = wb.addImage({ base64, extension });
    ws.addImage(idImagen, {
      tl: { col: 0, row: filaImagen - 1 },
      ext: { width: ANCHO_IMAGEN_PX, height: altoImagenPx },
    });
  }

  // Barra de escala: un degradado hecho con celdas de colores en la columna G
  const paradas = (payload.escala?.colores ?? [])
    .map((c) => colorARgb(String(c)))
    .filter((c): c is number[] => c !== null);
  const paradasEscala = paradas.length > 0 ? paradas : [[0, 0, 0], [255, 255, 255]];

  for (let i = 0; i < filasImagen; i++) {
    // Arriba = temperatura máxima, abajo = mínima
    let t = filasImagen === 1 ? 1 : 1 - i / (filasImagen - 1);
    if (INVERTIR_ESCALA) t = 1 - t;
    ws.getCell(filaImagen + i, 7).fill = relleno(rgbAArgb(interpolar(paradasEscala, t)));
  }

  const celdaMax = ws.getCell(filaImagen, 8);
  celdaMax.value = formatearGrados(payload.escala?.temp_max);
  celdaMax.font = { bold: true, size: 10 };
  celdaMax.alignment = { vertical: 'top', horizontal: 'left', indent: 1 };

  const celdaMin = ws.getCell(filaImagen + filasImagen - 1, 8);
  celdaMin.value = formatearGrados(payload.escala?.temp_min);
  celdaMin.font = { bold: true, size: 10 };
  celdaMin.alignment = { vertical: 'bottom', horizontal: 'left', indent: 1 };

  let fila = filaImagen + filasImagen + 1;

  // ===== 3. Measurements =====
  tituloSeccion(ws, fila, 'Measurements');
  fila += 1;

  const encabezadosMed = ['Etiqueta', 'Valor (°C)', 'Máx (°C)', 'Mín (°C)', 'Prom (°C)', 'ΔTemp (°C)'];
  encabezadosMed.forEach((texto, i) => {
    const celda = ws.getCell(fila, i + 1);
    celda.value = texto;
    celda.font = { bold: true };
    celda.fill = relleno(GRIS);
    celda.alignment = { horizontal: 'center' };
  });
  bordear(ws, fila, 1, 6);
  fila += 1;

  if (payload.puntos.length === 0) {
    ws.mergeCells(fila, 1, fila, 6);
    const vacia = ws.getCell(fila, 1);
    vacia.value = 'Sin mediciones';
    vacia.font = { italic: true, color: { argb: 'FF808080' } };
    bordear(ws, fila, 1, 6);
    fila += 1;
  } else {
    payload.puntos.forEach((p) => {
      const max = p.valor_max ?? null;
      const min = p.valor_min ?? null;
      const valores: (string | number | null)[] = [
        p.etiqueta,
        p.valor ?? null,
        max,
        min,
        p.valor_avg ?? null,
        max !== null && min !== null ? Number((max - min).toFixed(1)) : null,
      ];
      valores.forEach((v, i) => {
        const celda = ws.getCell(fila, i + 1);
        celda.value = v;
        celda.alignment = { horizontal: i === 0 ? 'left' : 'center' };
        if (i === 0) celda.font = { bold: true };
        if (i > 0) celda.numFmt = '0.0';
      });
      bordear(ws, fila, 1, 6);
      fila += 1;
    });
  }
  fila += 1;

  // ===== 4. Parameters =====
  tituloSeccion(ws, fila, 'Parameters');
  fila = tablaClaveValor(ws, fila + 1, payload.parametros ?? {}) + 1;

  // ===== 5. Image Info =====
  tituloSeccion(ws, fila, 'Image Info');
  fila = tablaClaveValor(ws, fila + 1, payload.info_imagen ?? {}) + 1;

  // ===== 6. Remarks =====
  if (payload.observaciones && payload.observaciones.trim()) {
    tituloSeccion(ws, fila, 'Remarks');
    fila += 1;
    ws.mergeCells(fila, 1, fila, TOTAL_COLUMNAS);
    const celdaObs = ws.getCell(fila, 1);
    celdaObs.value = payload.observaciones;
    celdaObs.alignment = { wrapText: true, vertical: 'top', horizontal: 'left', indent: 1 };
    const lineas = payload.observaciones
      .split('\n')
      .reduce((total, linea) => total + Math.max(1, Math.ceil(linea.length / 95)), 0);
    ws.getRow(fila).height = Math.max(ALTO_FILA_PT, lineas * ALTO_FILA_PT);
    bordear(ws, fila, 1, TOTAL_COLUMNAS);
    fila += 1;
  }

  // ===== Impresión: una página A4 de ancho =====
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printArea: `A1:H${fila}`,
  };

  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], { type: MIME_XLSX });
}