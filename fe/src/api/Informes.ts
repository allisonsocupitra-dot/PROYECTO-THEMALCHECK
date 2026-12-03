// src/api/Informes.ts

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const BASE_INFORMES = `${API_BASE_URL}/api/v1/informes`;

export interface PuntoPdf {
  etiqueta: string; // SP1, R1, C1...
  tipo: 'punto' | 'region';
  valor?: number | null; // solo puntos
  valor_max?: number | null; // solo zonas (rectángulo / círculo)
  valor_min?: number | null;
  valor_avg?: number | null;
}

export interface ExportarInformePayload {
  nombre_archivo: string;
  nivel_riesgo: string;
  observaciones?: string;
  estado: string;
  id_usuario: number;

  // Datos para armar el reporte (PDF / DOC / Excel) con el formato de DJI Thermal
  fecha?: string;
  imagen_base64?: string; // imagen con paleta, rango y marcas, tal como se ve en pantalla
  puntos: PuntoPdf[];
  parametros: Record<string, string>;
  info_imagen: Record<string, string>;
  escala?: {
    temp_min: number | null;
    temp_max: number | null;
    colores: string[];
  };
}

const cabeceras = (): Record<string, string> => {
  const token = localStorage.getItem('token'); // ajusta según cómo guardes el token de auth
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// El backend responde { detail: "..." }; se muestra tal cual
async function leerError(response: Response, nombreFormato: string): Promise<string> {
  let detalle = '';
  try {
    const error = await response.json();
    detalle = typeof error.detail === 'string' ? error.detail : JSON.stringify(error.detail);
  } catch {
    detalle = await response.text().catch(() => '');
  }
  return detalle || `Error con el ${nombreFormato} (${response.status})`;
}

async function exportar(ruta: string, payload: ExportarInformePayload, nombreFormato: string): Promise<Blob> {
  const response = await fetch(`${BASE_INFORMES}/${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...cabeceras() },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(await leerError(response, nombreFormato));
  return response.blob();
}

// PDF: genera el archivo y además crea/actualiza el informe en la BD
export const exportarInforme = (payload: ExportarInformePayload): Promise<Blob> =>
  exportar('exportar', payload, 'informe');

// DOC (Word): solo genera y devuelve el archivo
export const exportarInformeDoc = (payload: ExportarInformePayload): Promise<Blob> =>
  exportar('exportar-doc', payload, 'DOC');

// Guarda (o actualiza) el informe SIN descargar nada: así le aparece al administrador
export async function guardarInforme(payload: ExportarInformePayload): Promise<{ id_informe: number }> {
  const response = await fetch(`${BASE_INFORMES}/guardar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...cabeceras() },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(await leerError(response, 'informe'));
  return response.json();
}

// ---------- Descargas del administrador ----------

export type FormatoDescarga = 'pdf' | 'doc' | 'xlsx' | 'imagen';

async function pedirBlob(ruta: string, nombreFormato: string): Promise<Blob> {
  const response = await fetch(`${BASE_INFORMES}/${ruta}`, { headers: cabeceras() });
  if (!response.ok) throw new Error(await leerError(response, nombreFormato));
  return response.blob();
}

async function pedirDatos(idInforme: number): Promise<ExportarInformePayload> {
  const response = await fetch(`${BASE_INFORMES}/${idInforme}/datos`, { headers: cabeceras() });
  if (!response.ok) throw new Error(await leerError(response, 'informe'));
  return response.json();
}

function bajarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Descarga un informe ya guardado en el formato elegido
export async function descargarFormatoInforme(
  idInforme: number,
  nombreArchivo: string,
  formato: FormatoDescarga
): Promise<void> {
  const base = nombreArchivo.replace(/[\\/:*?"<>|]/g, '_');

  if (formato === 'pdf') {
    bajarBlob(await pedirBlob(`${idInforme}/pdf`, 'PDF'), `${base}.pdf`);
    return;
  }

  if (formato === 'doc') {
    bajarBlob(await pedirBlob(`${idInforme}/doc`, 'DOC'), `${base}.docx`);
    return;
  }

  // Excel e imagen se arman en el navegador con los datos guardados
  const datos = await pedirDatos(idInforme);

  if (formato === 'xlsx') {
    const { generarExcelInforme } = await import('../utils/excelInforme');
    bajarBlob(await generarExcelInforme(datos), `${base}.xlsx`);
    return;
  }

  if (!datos.imagen_base64) throw new Error('Este informe no tiene imagen guardada');
  const blob = await (await fetch(datos.imagen_base64)).blob();
  bajarBlob(blob, `marcada-${base}.jpg`);
}