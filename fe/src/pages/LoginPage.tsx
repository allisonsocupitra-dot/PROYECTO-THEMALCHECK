import React, { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import type { Rol } from '../types/auth';
import ModalConfirmacion from '../components/ModalConfirmacion';
import ClaveAdminModal from '../components/ClaveAdminModal';
import logo from '../assets/img/Themalcheck-logo.svg';
import '../styles/styles.css';
import '../styles/login.css';

// "15 min" o "40 s"
const formatearTiempo = (segundos: number): string =>
  segundos >= 60 ? `${Math.ceil(segundos / 60)} min` : `${segundos} s`;

const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login } = useAuth();
  const { t } = useLanguage();

  const [rol, setRol] = useState<Rol>('tecnico');
  const [correo, setCorreo] = useState('');
  const [contraseña, setContraseña] = useState('');
  const [error, setError] = useState('');
  const [noRegistrado, setNoRegistrado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);
  const [mostrarClave, setMostrarClave] = useState(false);
  const [errorClave, setErrorClave] = useState('');

  // useCallback evita que el temporizador del modal se reinicie en cada render
  const irAlDashboard = useCallback(() => navigate('/dashboard'), [navigate]);

  const iniciarSesion = async (claveAdmin?: string) => {
    setError('');
    setNoRegistrado(false);
    setErrorClave('');
    setCargando(true);

    const resultado = await login(correo, contraseña, rol, claveAdmin);

    setCargando(false);

    if (!resultado.ok) {
      if (resultado.codigo === 'clave') {
        // el modal sigue abierto y muestra el error
        setMostrarClave(true);
        setErrorClave('Clave de administración incorrecta');
        return;
      }
      setMostrarClave(false);
      if (resultado.codigo === 'bloqueado') {
        // demasiados intentos fallidos: la cuenta está bloqueada temporalmente
        const espera = resultado.segundosRestantes ? ` ${formatearTiempo(resultado.segundosRestantes)}` : '';
        setError(`${t('login.errorBloqueado')}${espera}`);
      } else if (resultado.codigo === 'noRegistrado') {
        // el correo no existe: avisamos que no está registrado
        setNoRegistrado(true);
        setError(t('login.errorNoRegistrado'));
      } else if (resultado.codigo === 'rol' && resultado.rolReal) {
        const rolReal = resultado.rolReal === 'admin' ? t('register.rol.admin') : t('register.rol.tecnico');
        setError(`${t('login.errorRol')} ${rolReal}`);
      } else {
        // contraseña incorrecta: se avisa cuántos intentos quedan antes del bloqueo
        const quedan =
          resultado.codigo === 'credenciales' && resultado.intentosRestantes !== undefined
            ? `. ${t('login.intentosRestantes')} ${resultado.intentosRestantes}`
            : '';
        setError(`${t('login.errorCredenciales')}${quedan}`);
      }
      return;
    }

    setMostrarClave(false);
    // El login fue exitoso: mostramos la confirmación y solo entonces vamos al explorador
    setMostrarConfirmacion(true);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (rol === 'admin') {
      setMostrarClave(true); // primero pedimos la clave en el modal
      return;
    }
    iniciarSesion();
  };

  return (
    <>
      <header className="auth-header">
        <Link className="auth-brand" to="/" aria-label="ThermalCheck">
          <img src={logo} alt="" />
          <span>ThermalCheck</span>
        </Link>
        <p>{t('login.subtitulo')}</p>
      </header>

      <div className="login">
        <div className="login-container titleThemalCheck slide-up">
          <form onSubmit={handleSubmit}>
            <h2>{t('login.titulo')}</h2>

            {error && (
              <p className="mensaje-error">
                {error}
                {noRegistrado && (
                  <>
                    {' '}
                    <Link to="/registro">
                      <strong>{t('login.registrate')}</strong>
                    </Link>
                  </>
                )}
              </p>
            )}

            <div className="selector-rol-inline">
              <button
                type="button"
                className={rol === 'tecnico' ? 'boton-rol-inline boton-rol-inline-activo' : 'boton-rol-inline'}
                onClick={() => setRol('tecnico')}
              >
                <i className="fa-solid fa-screwdriver-wrench"></i> {t('register.rol.tecnico')}
              </button>
              <button
                type="button"
                className={rol === 'admin' ? 'boton-rol-inline boton-rol-inline-activo' : 'boton-rol-inline'}
                onClick={() => setRol('admin')}
              >
                <i className="fa-solid fa-user-shield"></i> {t('register.rol.admin')}
              </button>
            </div>

            <div className="input-box">
              <i className="uil uil-envelope"></i>
              <input
                type="email"
                inputMode="email"
                placeholder={t('login.correo.placeholder')}
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                required
              />
            </div>

            <div className="input-box">
              <i className="uil uil-lock"></i>
              <input
                type="password"
                placeholder={t('login.contrasena.placeholder')}
                value={contraseña}
                onChange={(e) => setContraseña(e.target.value)}
                required
              />
            </div>

            <div className="enlace-olvide">
              <Link to="/recuperar">{t('login.olvideContrasena')}</Link>
            </div>

            <button type="submit" disabled={cargando}>
              {cargando ? <span className="loader"></span> : t('login.boton')}
            </button>

            <div className="enlace-registro">
              <p>
                {t('login.sinCuenta')} <Link to="/registro">{t('login.registrate')}</Link>
              </p>
            </div>
          </form>
        </div>
      </div>

      <ClaveAdminModal
        abierto={mostrarClave}
        error={errorClave}
        cargando={cargando}
        onConfirmar={(clave) => iniciarSesion(clave)}
        onCancelar={() => { setMostrarClave(false); setErrorClave(''); }}
      />

      <ModalConfirmacion
        abierto={mostrarConfirmacion}
        titulo={t('confirmacion.loginTitulo')}
        mensaje={t('confirmacion.loginMensaje')}
        onContinuar={irAlDashboard}
      />

      <footer className="footer">{t('footer.texto')}</footer>
    </>
  );
};

export default LoginPage;