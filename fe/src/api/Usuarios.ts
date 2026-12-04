import type { Rol, Usuario } from '../types/auth';
import { API_BASE_URL } from './Config';

export type CodigoErrorAuth =
  | 'credenciales'
  | 'noRegistrado'
  | 'bloqueado'
  | 'rol'
  | 'clave'
  | 'correoExistente'
  | 'error';

export interface ErrorAuth {
  codigo: CodigoErrorAuth;
  rolReal?: Rol; // solo viene lleno cuando codigo === 'rol'
  intentosRestantes?: number; // solo cuando codigo === 'credenciales'
  segundosRestantes?: number; // solo cuando codigo === 'bloqueado'
  mensaje?: string;
}

const ROL_POR_NOMBRE: Record<string, Rol> = {
  Administrador: 'admin',
  Tecnico: 'tecnico',
};

function normalizarRol(nombreRol: string): Rol {
  return ROL_POR_NOMBRE[nombreRol] ?? 'tecnico';
}

// POST /api/v1/auth/login — el backend valida correo + contraseña + rol ('tecnico' | 'admin')
// y devuelve los datos del usuario (sin token).
// Si el correo no existe, responde 404 con { detail: "USUARIO_NO_REGISTRADO" }
// Si el correo existe pero la contraseña no coincide, responde 401 con
// { detail: { codigo: "CREDENCIALES_INVALIDAS", intentos_restantes: n } }
// Tras varios intentos fallidos la cuenta se bloquea y responde 423 con
// { detail: { codigo: "CUENTA_BLOQUEADA", segundos_restantes: n } }
// Si el rol no coincide con el real de la cuenta, responde 403 con
// { detail: "Esta cuenta está registrada como Tecnico|Administrador." }
// Si la cuenta es admin y la clave de administración falta o es incorrecta,
// responde 403 con { detail: "CLAVE_ADMIN_INVALIDA" }
export const iniciarSesion = async (
  correo: string,
  contraseña: string,
  rol: Rol,
  claveAdmin?: string
): Promise<Usuario> => {
  const respuesta = await fetch(`${API_BASE_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      correo_usuario: correo,
      contraseña_usuario: contraseña,
      rol,
      clave_admin: claveAdmin,
    }),
  });

  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => null);
    const detalleCrudo = cuerpo?.detail;

    // La cuenta está bloqueada por demasiados intentos fallidos
    if (respuesta.status === 423) {
      const error: ErrorAuth = {
        codigo: 'bloqueado',
        segundosRestantes: Number(detalleCrudo?.segundos_restantes) || undefined,
        mensaje: 'CUENTA_BLOQUEADA',
      };
      throw error;
    }

    // El correo no está registrado en el sistema
    if (respuesta.status === 404 && detalleCrudo === 'USUARIO_NO_REGISTRADO') {
      const error: ErrorAuth = { codigo: 'noRegistrado', mensaje: detalleCrudo };
      throw error;
    }

    if (respuesta.status === 403) {
      const detalle = String(detalleCrudo ?? '');

      // La clave de administración se comprueba ANTES que el rol (ambos errores son 403)
      if (detalle === 'CLAVE_ADMIN_INVALIDA') {
        const error: ErrorAuth = { codigo: 'clave', mensaje: detalle };
        throw error;
      }

      const error: ErrorAuth = {
        codigo: 'rol',
        rolReal: detalle.includes('Administrador') ? 'admin' : 'tecnico',
        mensaje: detalle,
      };
      throw error;
    }

    // Contraseña incorrecta (401): el backend indica cuántos intentos quedan
    const error: ErrorAuth = {
      codigo: 'credenciales',
      intentosRestantes:
        typeof detalleCrudo?.intentos_restantes === 'number' ? detalleCrudo.intentos_restantes : undefined,
      mensaje: typeof detalleCrudo === 'string' ? detalleCrudo : detalleCrudo?.codigo,
    };
    throw error;
  }

  const datos = await respuesta.json();
  const usuario: Usuario = {
    id: String(datos.id_usuario),
    nombre: datos.nombre_usuario,
    apellido: '',
    correo: datos.correo_usuario,
    rol: normalizarRol(datos.rol),
  };
  return usuario;
};

// POST /api/v1/auth/register — crea la cuenta con el rol elegido.
// Responde 400 si el correo ya existe (no 409).
export const registrarUsuario = async (
  nombre: string,
  apellido: string,
  correo: string,
  contraseña: string,
  rol: Rol
): Promise<void> => {
  const respuesta = await fetch(`${API_BASE_URL}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nombre_usuario: `${nombre} ${apellido}`.trim(),
      correo_usuario: correo,
      contraseña_usuario: contraseña,
      rol,
    }),
  });

  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => null);
    const codigo: CodigoErrorAuth = respuesta.status === 400 ? 'correoExistente' : 'error';
    const error: ErrorAuth = { codigo, mensaje: cuerpo?.detail };
    throw error;
  }
};

// GET /usuarios?rol=tecnico&busqueda=texto — lista de técnicos para el panel de administración.
// NOTA: revisa en tu Swagger (http://127.0.0.1:8000/docs) si esta ruta también lleva el prefijo
// /api/v1/... antes de probarla; todavía no la hemos confirmado como hicimos con auth.
export const listarTecnicos = async (busqueda: string): Promise<Usuario[]> => {
  const parametros = new URLSearchParams({ rol: 'tecnico' });
  if (busqueda.trim()) parametros.set('busqueda', busqueda.trim());

  const respuesta = await fetch(`${API_BASE_URL}/usuarios?${parametros.toString()}`);

  if (!respuesta.ok) {
    throw new Error('No se pudieron cargar los técnicos');
  }

  return respuesta.json();
};