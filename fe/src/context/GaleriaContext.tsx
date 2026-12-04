import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Carpeta, ImagenCargada } from '../types/galeria';
import { normalizarRangoTermico } from '../utils/temperaturas';
import {
  buscarCarpetaPorId,
  buscarCarpetaPorRuta,
  eliminarDeArbol,
  eliminarImagenesDeArbol,
  insertarEnArbol,
  revocarUrlsRecursivo,
} from '../utils/arbolCarpetas';
import { esImagenPermitida, excedeTamano } from '../utils/archivosImagen';
import { useAuth } from './AuthContext';
import {
  subirImagenTermografica,
  actualizarTemperaturaReflejada as actualizarTemperaturaReflejadaEnBackend,
} from '../api/ImagenesTermograficas';
import type { ErrorImagen } from '../api/ImagenesTermograficas';
import { listarImagenesDeUsuario, eliminarImagenTermografica } from '../api/GaleriaGuardada';
import type { ImagenRestaurada } from '../api/GaleriaGuardada';

export interface ReporteGenerado {
  id: string;
  imagenId: string; // id de la ImagenCargada a la que pertenece el reporte
  nombreImagen: string;
  carpeta: string;
  formato: 'PDF' | 'DOC';
  fecha: string;
}

interface GaleriaContextType {
  carpetas: Carpeta[];
  carpetaActivaId: string;
  imagenSeleccionadaId: string | null;
  reportes: ReporteGenerado[];
  crearCarpeta: (nombre: string) => string;
  seleccionarCarpeta: (id: string) => void;
  agregarImagenes: (carpetaId: string, archivos: File[]) => void;
  cargarCarpetaDesdeArchivos: (archivos: File[], nombrePorDefecto: string) => string;
  seleccionarImagen: (id: string) => void;
  eliminarImagenes: (carpetaId: string, imagenIds: string[]) => void;
  eliminarCarpeta: (carpetaId: string) => void;
  obtenerCarpeta: (id: string) => Carpeta | undefined;
  obtenerImagen: (id: string) => ImagenCargada | undefined;
  registrarReporte: (
    nombreImagen: string,
    carpeta: string,
    formato: 'PDF' | 'DOC',
    imagenId: string
  ) => void;
  actualizarTemperaturaReflejada: (imagen: ImagenCargada, valor: number) => void;
  actualizarImagen: (imagenId: string, cambios: Partial<ImagenCargada>) => void;
}

const GaleriaContext = createContext<GaleriaContextType | undefined>(undefined);

// Cuántas imágenes se analizan en el backend al mismo tiempo. Subirlas todas a la vez
// satura el servidor (cada análisis térmico es costoso) y congela la interfaz.
const MAX_SUBIDAS_SIMULTANEAS = 3;

// Cada cuántos ms se aplican en pantalla los resultados que van llegando del backend.
const INTERVALO_VOLCADO_MS = 300;

const generarTemperaturasProvisionales = () => {
  const temperaturaMinOriginal = 12.2;
  const temperaturaMaxOriginal = 69.3;

  return normalizarRangoTermico({
    temperaturaMin: temperaturaMinOriginal,
    temperaturaMax: temperaturaMaxOriginal,
    unidadOrigen: 'F',
  });
};

const CARPETA_INICIAL: Carpeta = { id: 'general', nombre: 'General', imagenes: [], subcarpetas: [], parentId: null };

const crearImagenesDesdeArchivos = (archivos: File[]): ImagenCargada[] =>
  archivos.map((archivo) => {
    const { temperaturaMin, temperaturaMax } = generarTemperaturasProvisionales();
    return {
      id: `${archivo.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      archivo,
      urlPrevia: URL.createObjectURL(archivo),
      fecha: new Date().toISOString(),
      temperaturaMin,
      temperaturaMax,
      unidadOrigen: 'C',
      parametros: {},
      infoImagen: {},
      idBackend: undefined,
      subiendo: true,
      errorSubida: undefined,
      puntos: [],
      observaciones: '',
    };
  });

// Ruta de nombres de una carpeta dentro del árbol (["Torre A", "Piso 2"])
const rutaDeCarpeta = (lista: Carpeta[], id: string, acc: string[] = []): string[] | null => {
  for (const c of lista) {
    const ruta = [...acc, c.nombre];
    if (c.id === id) return ruta;
    const enHijas = rutaDeCarpeta(c.subcarpetas, id, ruta);
    if (enHijas) return enHijas;
  }
  return null;
};

// Todas las imágenes de una carpeta y sus subcarpetas
const recolectarImagenes = (c: Carpeta): ImagenCargada[] => [
  ...c.imagenes,
  ...c.subcarpetas.flatMap(recolectarImagenes),
];

// Aplica cambios a varias imágenes de una sola pasada. Conserva la referencia de las
// carpetas que no cambian, para que React no vuelva a dibujar lo que no hace falta.
const aplicarCambiosEnArbol = (
  lista: Carpeta[],
  cambios: Map<string, Partial<ImagenCargada>>
): Carpeta[] => {
  let huboCambio = false;

  const nueva = lista.map((c) => {
    let imagenes = c.imagenes;
    if (c.imagenes.some((img) => cambios.has(img.id))) {
      imagenes = c.imagenes.map((img) => {
        const cambio = cambios.get(img.id);
        return cambio ? { ...img, ...cambio } : img;
      });
    }

    const subcarpetas = aplicarCambiosEnArbol(c.subcarpetas, cambios);

    if (imagenes === c.imagenes && subcarpetas === c.subcarpetas) return c;
    huboCambio = true;
    return { ...c, imagenes, subcarpetas };
  });

  return huboCambio ? nueva : lista;
};

const actualizarUnaImagenEnArbol = (
  lista: Carpeta[],
  imagenId: string,
  cambios: Partial<ImagenCargada>
): Carpeta[] => aplicarCambiosEnArbol(lista, new Map([[imagenId, cambios]]));

// Reconstruye el árbol de carpetas a partir de lo guardado en la BD
const reconstruirArbol = (restauradas: ImagenRestaurada[]): Carpeta[] => {
  const raiz: Carpeta[] = [{ ...CARPETA_INICIAL, imagenes: [], subcarpetas: [] }];

  restauradas.forEach(({ carpeta, imagen }) => {
    const segmentos = carpeta.split('/').filter(Boolean);
    const ruta: string[] = segmentos.length > 0 ? segmentos : ['General'];

    let nivel: Carpeta[] = raiz;
    let parentId: string | null = null;
    let destino: Carpeta | null = null;
    const acumulado: string[] = [];

    for (const nombre of ruta) {
      acumulado.push(nombre);

      let hallada: Carpeta | undefined = nivel.find((c: Carpeta) => c.nombre === nombre);
      if (!hallada) {
        const nueva: Carpeta = {
          id: `carpeta-bd-${acumulado.join('/')}`,
          nombre,
          imagenes: [],
          subcarpetas: [],
          parentId,
        };
        nivel.push(nueva);
        hallada = nueva;
      }

      destino = hallada;
      parentId = hallada.id;
      nivel = hallada.subcarpetas;
    }

    if (destino) destino.imagenes.push(imagen);
  });

  return raiz;
};

export const GaleriaProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { usuario } = useAuth();
  const [carpetas, setCarpetas] = useState<Carpeta[]>([CARPETA_INICIAL]);
  const [carpetaActivaId, setCarpetaActivaId] = useState<string>('general');
  const [imagenSeleccionadaId, setImagenSeleccionadaId] = useState<string | null>(null);
  const [reportes, setReportes] = useState<ReporteGenerado[]>([]);

  // Cola de subidas: solo MAX_SUBIDAS_SIMULTANEAS análisis a la vez
  const colaSubidas = useRef<Array<() => Promise<void>>>([]);
  const subidasActivas = useRef(0);
  // Resultados que llegan del backend, acumulados para aplicarlos en lote
  const cambiosPendientes = useRef<Map<string, Partial<ImagenCargada>>>(new Map());
  const temporizadorVolcado = useRef<number | null>(null);
  // Imágenes borradas por el usuario mientras esperaban en la cola (no se deben subir)
  const imagenesEliminadas = useRef<Set<string>>(new Set());

  // Al cambiar de usuario limpia el estado y RESTAURA la galería desde el backend
  useEffect(() => {
    let cancelado = false;

    colaSubidas.current = [];
    cambiosPendientes.current = new Map();
    imagenesEliminadas.current = new Set();

    setCarpetas([CARPETA_INICIAL]);
    setCarpetaActivaId('general');
    setImagenSeleccionadaId(null);
    setReportes([]);

    if (!usuario) return;

    listarImagenesDeUsuario(usuario.id)
      .then((restauradas) => {
        if (cancelado || restauradas.length === 0) return;
        setCarpetas(reconstruirArbol(restauradas));
      })
      .catch(() => {
        // Si falla la carga, queda la galería vacía (se puede volver a intentar al recargar).
      });

    return () => {
      cancelado = true;
    };
  }, [usuario?.id]);

  // Al desmontar, se cancela el temporizador pendiente
  useEffect(
    () => () => {
      if (temporizadorVolcado.current !== null) window.clearTimeout(temporizadorVolcado.current);
    },
    []
  );

  const actualizarImagen = (imagenId: string, cambios: Partial<ImagenCargada>) => {
    setCarpetas((prev) => actualizarUnaImagenEnArbol(prev, imagenId, cambios));
  };

  // Aplica en una sola actualización de estado todos los resultados acumulados
  const programarVolcado = () => {
    if (temporizadorVolcado.current !== null) return;

    temporizadorVolcado.current = window.setTimeout(() => {
      temporizadorVolcado.current = null;
      const lote = cambiosPendientes.current;
      cambiosPendientes.current = new Map();
      if (lote.size > 0) setCarpetas((prev) => aplicarCambiosEnArbol(prev, lote));
    }, INTERVALO_VOLCADO_MS);
  };

  const encolarCambio = (imagenId: string, cambios: Partial<ImagenCargada>) => {
    cambiosPendientes.current.set(imagenId, { ...cambiosPendientes.current.get(imagenId), ...cambios });
    programarVolcado();
  };

  // Saca tareas de la cola mientras haya cupo
  const procesarCola = () => {
    while (subidasActivas.current < MAX_SUBIDAS_SIMULTANEAS && colaSubidas.current.length > 0) {
      const tarea = colaSubidas.current.shift();
      if (!tarea) break;
      subidasActivas.current += 1;
      tarea().finally(() => {
        subidasActivas.current -= 1;
        procesarCola();
      });
    }
  };

  // Recibe la ruta de carpeta y la manda al backend junto con el usuario
  const subirImagenesAlBackend = (imagenes: ImagenCargada[], carpetaRuta: string) => {
    const idUsuario = usuario?.id;

    imagenes.forEach((imagen) => {
      colaSubidas.current.push(async () => {
        // Si el usuario la borró mientras esperaba turno, no se sube
        if (imagenesEliminadas.current.has(imagen.id)) return;

        try {
          const analizada = await subirImagenTermografica(imagen.archivo, idUsuario, carpetaRuta);
          encolarCambio(imagen.id, {
            idBackend: analizada.idBackend,
            subiendo: false,
            errorSubida: undefined,
            temperaturaMin: analizada.temperaturaMin ?? imagen.temperaturaMin,
            temperaturaMax: analizada.temperaturaMax ?? imagen.temperaturaMax,
            parametros: analizada.parametros,
            infoImagen: analizada.infoImagen,
            puntos: analizada.puntos,
            observaciones: analizada.observaciones,
          });
        } catch (e) {
          const err = e as ErrorImagen;
          encolarCambio(imagen.id, {
            idBackend: null,
            subiendo: false,
            errorSubida: err?.mensaje ?? 'No se pudo subir la imagen',
          });
        }
      });
    });

    procesarCola();
  };

  const actualizarTemperaturaReflejada = (imagen: ImagenCargada, valor: number) => {
    setCarpetas((prev) =>
      actualizarUnaImagenEnArbol(prev, imagen.id, {
        parametros: { ...imagen.parametros, temperaturaReflejada: String(valor) },
      })
    );

    if (!imagen.idBackend) return;

    actualizarTemperaturaReflejadaEnBackend(imagen.idBackend, valor)
      .then((analizada) => {
        setCarpetas((prev) =>
          actualizarUnaImagenEnArbol(prev, imagen.id, {
            temperaturaMin: analizada.temperaturaMin ?? imagen.temperaturaMin,
            temperaturaMax: analizada.temperaturaMax ?? imagen.temperaturaMax,
            parametros: analizada.parametros,
            infoImagen: analizada.infoImagen,
            puntos: analizada.puntos,
          })
        );
      })
      .catch(() => {
        // Si falla, se deja el valor optimista.
      });
  };

  const crearCarpeta = (nombre: string): string => {
    const nombreLimpio = nombre.trim() || 'Nueva carpeta';

    const nueva: Carpeta = {
      id: `carpeta-${Date.now()}`,
      nombre: nombreLimpio,
      imagenes: [],
      subcarpetas: [],
      parentId: null,
    };

    setCarpetas((prev) => [...prev, nueva]);
    setCarpetaActivaId(nueva.id);
    return nueva.id;
  };

  const seleccionarCarpeta = (id: string) => setCarpetaActivaId(id);

  const insertarEnArbolPorId = (lista: Carpeta[], carpetaId: string, imagenes: ImagenCargada[]): Carpeta[] =>
    lista.map((c) => {
      if (c.id === carpetaId) return { ...c, imagenes: [...imagenes, ...c.imagenes] };
      return { ...c, subcarpetas: insertarEnArbolPorId(c.subcarpetas, carpetaId, imagenes) };
    });

  const agregarImagenes = (carpetaId: string, archivos: File[]) => {
    // Solo JPG, PNG o TIFF de menos de 50 MB
    const validos = archivos.filter((a) => esImagenPermitida(a) && !excedeTamano(a));
    if (validos.length === 0) return;

    const nuevasImagenes = crearImagenesDesdeArchivos(validos);
    setCarpetas((prev) => insertarEnArbolPorId(prev, carpetaId, nuevasImagenes));
    // Se guarda en qué carpeta quedó
    const carpetaRuta = (rutaDeCarpeta(carpetas, carpetaId) ?? ['General']).join('/');
    subirImagenesAlBackend(nuevasImagenes, carpetaRuta);
  };

  const cargarCarpetaDesdeArchivos = (archivos: File[], nombrePorDefecto: string): string => {
    // Solo JPG, PNG o TIFF de menos de 50 MB
    const validos = archivos.filter((a) => esImagenPermitida(a) && !excedeTamano(a));
    if (validos.length === 0) return carpetaActivaId;

    const grupos = new Map<string, File[]>();
    validos.forEach((archivo) => {
      const rel = (archivo as File & { webkitRelativePath?: string }).webkitRelativePath;
      const partes = rel ? rel.split('/').filter(Boolean) : [];
      const segmentosCarpeta = partes.slice(0, -1);
      const ruta = segmentosCarpeta.length > 0 ? segmentosCarpeta.join('/') : `__raiz__/${nombrePorDefecto}`;
      const lista = grupos.get(ruta) ?? [];
      lista.push(archivo);
      grupos.set(ruta, lista);
    });

    let arbolNuevo = carpetas;
    let idSeleccion = carpetaActivaId;

    grupos.forEach((archivosGrupo, ruta) => {
      const segmentos = ruta.startsWith('__raiz__/') ? [ruta.replace('__raiz__/', '')] : ruta.split('/');
      const imagenesGrupo = crearImagenesDesdeArchivos(archivosGrupo);
      arbolNuevo = insertarEnArbol(arbolNuevo, segmentos, imagenesGrupo);

      const hoja = buscarCarpetaPorRuta(arbolNuevo, segmentos);
      if (hoja) idSeleccion = hoja.id;

      // Cada grupo se sube con su propia ruta de carpeta
      subirImagenesAlBackend(imagenesGrupo, segmentos.join('/'));
    });

    setCarpetas(arbolNuevo);
    setCarpetaActivaId(idSeleccion);
    return idSeleccion;
  };

  const seleccionarImagen = (id: string) => setImagenSeleccionadaId(id);

  const eliminarImagenes = (carpetaId: string, imagenIds: string[]) => {
    const idsAEliminar = new Set(imagenIds);
    idsAEliminar.forEach((id) => imagenesEliminadas.current.add(id));

    // Borrar también en el servidor
    const carpeta = buscarCarpetaPorId(carpetas, carpetaId);
    carpeta?.imagenes
      .filter((img) => idsAEliminar.has(img.id) && img.idBackend)
      .forEach((img) => {
        eliminarImagenTermografica(img.idBackend as number).catch(() => {});
      });

    setCarpetas((prev) => eliminarImagenesDeArbol(prev, carpetaId, idsAEliminar));

    if (imagenSeleccionadaId && idsAEliminar.has(imagenSeleccionadaId)) {
      setImagenSeleccionadaId(null);
    }
  };

  const eliminarCarpeta = (carpetaId: string) => {
    // Borrar en el servidor todas las imágenes de la carpeta y sus subcarpetas
    const carpeta = buscarCarpetaPorId(carpetas, carpetaId);
    if (carpeta) {
      const imagenesCarpeta = recolectarImagenes(carpeta);
      imagenesCarpeta.forEach((img) => imagenesEliminadas.current.add(img.id));
      imagenesCarpeta
        .filter((img) => img.idBackend)
        .forEach((img) => {
          eliminarImagenTermografica(img.idBackend as number).catch(() => {});
        });
    }

    setCarpetas((prev) => {
      const { lista, eliminada } = eliminarDeArbol(prev, carpetaId);
      if (eliminada) revocarUrlsRecursivo(eliminada);

      if (lista.length === 0) {
        setCarpetaActivaId(CARPETA_INICIAL.id);
        return [{ ...CARPETA_INICIAL, imagenes: [], subcarpetas: [] }];
      }

      if (!buscarCarpetaPorId(lista, carpetaActivaId)) {
        setCarpetaActivaId(lista[0].id);
      }

      return lista;
    });
  };

  const obtenerCarpeta = (id: string): Carpeta | undefined => buscarCarpetaPorId(carpetas, id);

  const obtenerImagen = (id: string): ImagenCargada | undefined =>
    carpetas.flatMap(recolectarImagenes).find((img) => img.id === id);

  const registrarReporte = (
    nombreImagen: string,
    carpeta: string,
    formato: 'PDF' | 'DOC',
    imagenId: string
  ) => {
    const nuevo: ReporteGenerado = {
      id: `reporte-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      imagenId,
      nombreImagen,
      carpeta,
      formato,
      fecha: new Date().toISOString(),
    };
    setReportes((prev) => [nuevo, ...prev]);
  };

  return (
    <GaleriaContext.Provider
      value={{
        carpetas,
        carpetaActivaId,
        imagenSeleccionadaId,
        reportes,
        crearCarpeta,
        seleccionarCarpeta,
        agregarImagenes,
        cargarCarpetaDesdeArchivos,
        seleccionarImagen,
        eliminarImagenes,
        eliminarCarpeta,
        obtenerCarpeta,
        obtenerImagen,
        registrarReporte,
        actualizarTemperaturaReflejada,
        actualizarImagen,
      }}
    >
      {children}
    </GaleriaContext.Provider>
  );
};

export const useGaleria = (): GaleriaContextType => {
  const context = useContext(GaleriaContext);
  if (!context) {
    throw new Error('useGaleria debe usarse dentro de un <GaleriaProvider>');
  }
  return context;
};