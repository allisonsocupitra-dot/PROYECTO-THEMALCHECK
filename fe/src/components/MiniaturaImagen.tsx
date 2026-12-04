import React, { useEffect, useRef, useState } from 'react';

// Ancho de las miniaturas generadas (px). Alcanza de sobra para las tarjetas del explorador.
const ANCHO_MINIATURA = 360;

// Cuántas miniaturas se generan al mismo tiempo (evita saturar el navegador)
const MAX_SIMULTANEAS = 2;

// Imagen transparente de 1x1 mientras se genera la miniatura (evita el icono de imagen rota)
const MARCADOR =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

// Miniaturas ya generadas: id de la imagen -> URL local. Al volver a abrir una carpeta
// se muestran al instante sin volver a procesar la foto original.
const cache = new Map<string, string>();

const cola: Array<() => Promise<void>> = [];
let activas = 0;

const procesarCola = () => {
  while (activas < MAX_SIMULTANEAS && cola.length > 0) {
    const tarea = cola.shift();
    if (!tarea) break;
    activas += 1;
    tarea().finally(() => {
      activas -= 1;
      procesarCola();
    });
  }
};

// Reduce la foto a una miniatura JPEG pequeña. La decodificación con redimensionado
// la hace el navegador fuera del hilo principal, así que la interfaz no se congela.
const generarMiniatura = (archivo: File, estado: { cancelado: boolean }): Promise<string> =>
  new Promise((resolve, reject) => {
    cola.push(async () => {
      // Si la tarjeta ya no está en pantalla (cambiaste de carpeta), no se procesa
      if (estado.cancelado) {
        resolve('');
        return;
      }
      try {
        const bitmap = await createImageBitmap(archivo, {
          resizeWidth: ANCHO_MINIATURA,
          resizeQuality: 'low',
        });
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
        bitmap.close();

        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.7));
        if (!blob) throw new Error('No se pudo crear la miniatura');
        resolve(URL.createObjectURL(blob));
      } catch (error) {
        reject(error);
      }
    });
    procesarCola();
  });

interface MiniaturaImagenProps {
  id: string;
  archivo: File;
  urlOriginal: string;
  alt: string;
}

const MiniaturaImagen: React.FC<MiniaturaImagenProps> = ({ id, archivo, urlOriginal, alt }) => {
  const [src, setSrc] = useState<string | undefined>(cache.get(id));
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const guardada = cache.get(id);
    if (guardada) {
      setSrc(guardada);
      return;
    }

    // Imágenes restauradas desde el servidor (sin archivo local): se usa la URL tal cual
    if (archivo.size === 0) {
      setSrc(urlOriginal);
      return;
    }

    const elemento = ref.current;
    if (!elemento) return;

    const estado = { cancelado: false };

    // La miniatura solo se genera cuando la tarjeta está (o está por estar) en pantalla
    const observador = new IntersectionObserver(
      (entradas) => {
        if (!entradas[0].isIntersecting) return;
        observador.disconnect();

        generarMiniatura(archivo, estado)
          .then((url) => {
            if (!url) return;
            cache.set(id, url);
            if (!estado.cancelado) setSrc(url);
          })
          .catch(() => {
            // Formatos que el navegador no decodifica (por ejemplo TIFF): se usa el original
            if (!estado.cancelado) setSrc(urlOriginal);
          });
      },
      { rootMargin: '200px' }
    );

    observador.observe(elemento);

    return () => {
      estado.cancelado = true;
      observador.disconnect();
    };
  }, [id, archivo, urlOriginal]);

  return <img ref={ref} src={src ?? MARCADOR} alt={alt} decoding="async" />;
};

export default React.memo(MiniaturaImagen);