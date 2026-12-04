// Formatos de imagen que acepta la plataforma (sin importar mayúsculas/minúsculas)
export const EXTENSIONES_PERMITIDAS = ['.jpg', '.jpeg', '.png', '.tif', '.tiff'];

// Valor para el atributo `accept` de los <input type="file">
export const ACCEPT_IMAGENES = EXTENSIONES_PERMITIDAS.join(',');

// Tamaño máximo por archivo
export const TAMANO_MAXIMO_MB = 50;
export const TAMANO_MAXIMO_BYTES = TAMANO_MAXIMO_MB * 1024 * 1024;

export const esImagenPermitida = (archivo: File): boolean => {
  const nombre = archivo.name.toLowerCase();
  return EXTENSIONES_PERMITIDAS.some((ext) => nombre.endsWith(ext));
};

export const excedeTamano = (archivo: File): boolean => archivo.size >= TAMANO_MAXIMO_BYTES;

// Separa una lista de archivos en: válidos, rechazados por formato y rechazados por tamaño
export const separarArchivos = (
  archivos: File[]
): { validos: File[]; rechazados: File[]; excedidos: File[] } => {
  const validos: File[] = [];
  const rechazados: File[] = [];
  const excedidos: File[] = [];

  archivos.forEach((archivo) => {
    if (!esImagenPermitida(archivo)) rechazados.push(archivo);
    else if (excedeTamano(archivo)) excedidos.push(archivo);
    else validos.push(archivo);
  });

  return { validos, rechazados, excedidos };
};