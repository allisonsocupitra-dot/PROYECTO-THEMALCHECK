import React, { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { iniciarSesion, registrarUsuario } from '../api/Usuarios';
import type { ErrorAuth, CodigoErrorAuth } from '../api/Usuarios';
import type { Usuario, Rol } from '../types/auth';

interface ResultadoAuth {
  ok: boolean;
  codigo?: CodigoErrorAuth;
  rolReal?: Rol;
  intentosRestantes?: number; // cuando la contraseña es incorrecta
  segundosRestantes?: number; // cuando la cuenta está bloqueada
}

interface AuthContextType {
  usuario: Usuario | null;
  estaAutenticado: boolean;
  login: (correo: string, contraseña: string, rol: Rol, claveAdmin?: string) => Promise<ResultadoAuth>;
  registrar: (nombre: string, apellido: string, correo: string, contraseña: string, rol: Rol) => Promise<ResultadoAuth>;
  logout: () => void;
}

const CLAVE_USUARIO = 'themalcheck_usuario';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function leerUsuarioGuardado(): Usuario | null {
  const guardado = sessionStorage.getItem(CLAVE_USUARIO);
  if (!guardado || guardado === 'undefined') return null;
  try {
    return JSON.parse(guardado);
  } catch {
    return null;
  }
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [usuario, setUsuario] = useState<Usuario | null>(() => leerUsuarioGuardado());

  const guardarSesion = (u: Usuario) => {
    setUsuario(u);
    sessionStorage.setItem(CLAVE_USUARIO, JSON.stringify(u));
  };

  const login = async (
    correo: string,
    contraseña: string,
    rol: Rol,
    claveAdmin?: string
  ): Promise<ResultadoAuth> => {
    try {
      const usuarioAutenticado = await iniciarSesion(correo, contraseña, rol, claveAdmin);
      guardarSesion(usuarioAutenticado);
      return { ok: true };
    } catch (err) {
      const error = err as ErrorAuth;
      return {
        ok: false,
        codigo: error.codigo ?? 'error',
        rolReal: error.rolReal,
        intentosRestantes: error.intentosRestantes,
        segundosRestantes: error.segundosRestantes,
      };
    }
  };

  const registrar = async (
    nombre: string,
    apellido: string,
    correo: string,
    contraseña: string,
    rol: Rol
  ): Promise<ResultadoAuth> => {
    try {
      await registrarUsuario(nombre, apellido, correo, contraseña, rol);
      return { ok: true };
    } catch (err) {
      const error = err as ErrorAuth;
      return { ok: false, codigo: error.codigo ?? 'error' };
    }
  };

  const logout = () => {
    setUsuario(null);
    sessionStorage.removeItem(CLAVE_USUARIO);
  };

  return (
    <AuthContext.Provider value={{ usuario, estaAutenticado: !!usuario, login, registrar, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe usarse dentro de un <AuthProvider>');
  }
  return context;
};