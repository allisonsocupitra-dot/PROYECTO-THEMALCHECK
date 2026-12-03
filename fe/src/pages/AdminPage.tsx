import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { listarTecnicosConInformes, listarInformesPorTecnico } from '../api/Busqueda';
import type { TecnicoConInformes, Informe } from '../api/Busqueda';
import { descargarFormatoInforme } from '../api/Informes';
import type { FormatoDescarga } from '../api/Informes';
import NavLateral from '../components/NavLateral';
import '../styles/styles.css';
import '../styles/dashboard.css';
import '../styles/admin.css';

// Cada cuánto se refrescan las listas, para que los informes que guarda el técnico
// aparezcan solos sin recargar la página
const REFRESCO_MS = 15000;

const FORMATOS: { id: FormatoDescarga; clave: string; icono: string }[] = [
  { id: 'pdf', clave: 'visor.exportarPdf', icono: 'fa-file-pdf' },
  { id: 'doc', clave: 'visor.exportarDoc', icono: 'fa-file-word' },
  { id: 'xlsx', clave: 'visor.exportarExcel', icono: 'fa-file-excel' },
  { id: 'imagen', clave: 'visor.exportarImagen', icono: 'fa-image' },
];

const AdminPage: React.FC = () => {
  const { usuario } = useAuth();
  const { t } = useLanguage();

  const [busqueda, setBusqueda] = useState('');
  const [tecnicos, setTecnicos] = useState<TecnicoConInformes[]>([]);
  const [cargandoTecnicos, setCargandoTecnicos] = useState(false);
  const [errorTecnicos, setErrorTecnicos] = useState(false);

  const [usuarioSeleccionadoId, setUsuarioSeleccionadoId] = useState<number | null>(null);
  const [informes, setInformes] = useState<Informe[]>([]);
  const [cargandoInformes, setCargandoInformes] = useState(false);

  // Desplegable de descarga: id del informe con el menú abierto y el que se está descargando
  const [menuAbiertoId, setMenuAbiertoId] = useState<number | null>(null);
  const [descargandoId, setDescargandoId] = useState<number | null>(null);
  const [errorDescarga, setErrorDescarga] = useState<string | null>(null);

  // Cada vez que cambia, se vuelven a pedir las listas (refresco silencioso)
  const [refresco, setRefresco] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setRefresco((n) => n + 1), REFRESCO_MS);
    return () => window.clearInterval(id);
  }, []);

  // Cierra el desplegable al hacer clic en cualquier otra parte
  useEffect(() => {
    if (menuAbiertoId === null) return;
    const handler = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.menu-descarga-admin')) setMenuAbiertoId(null);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuAbiertoId]);

  // Lista de técnicos (se repite al buscar y en cada refresco)
  useEffect(() => {
    let cancelado = false;
    if (refresco === 0) setCargandoTecnicos(true); // el spinner solo en la primera carga
    setErrorTecnicos(false);

    listarTecnicosConInformes(busqueda || undefined)
      .then((resultado) => {
        if (!cancelado) setTecnicos(resultado);
      })
      .catch(() => {
        if (!cancelado) setErrorTecnicos(true);
      })
      .finally(() => {
        if (!cancelado) setCargandoTecnicos(false);
      });

    return () => {
      cancelado = true;
    };
  }, [busqueda, refresco]);

  // Informes del técnico seleccionado
  useEffect(() => {
    if (!usuarioSeleccionadoId) {
      setInformes([]);
      return;
    }

    let cancelado = false;
    if (refresco === 0) setCargandoInformes(true);

    listarInformesPorTecnico(usuarioSeleccionadoId)
      .then((resultado) => {
        if (!cancelado) setInformes(resultado);
      })
      .catch(() => {
        if (!cancelado) setInformes([]);
      })
      .finally(() => {
        if (!cancelado) setCargandoInformes(false);
      });

    return () => {
      cancelado = true;
    };
  }, [usuarioSeleccionadoId, refresco]);

  const usuarioSeleccionado = useMemo(
    () => tecnicos.find((t2) => t2.id_usuario === usuarioSeleccionadoId),
    [tecnicos, usuarioSeleccionadoId]
  );

  // Si no existe la traducción "estado.xxx", se muestra el texto tal cual en vez de la clave
  const etiquetaEstado = (estado: string) => {
    const clave = `estado.${estado.toLowerCase()}`;
    const texto = t(clave);
    return texto === clave ? estado : texto;
  };

  const handleDescargar = async (inf: Informe, formato: FormatoDescarga) => {
    setMenuAbiertoId(null);
    setErrorDescarga(null);
    setDescargandoId(inf.id_informe);
    try {
      await descargarFormatoInforme(inf.id_informe, inf.nombre_archivo, formato);
    } catch (err: any) {
      setErrorDescarga(err?.message || 'No se pudo descargar el informe');
      window.setTimeout(() => setErrorDescarga(null), 6000);
    } finally {
      setDescargandoId(null);
    }
  };

  return (
    <>
      <div className="explorador">
        <NavLateral />

        <div className="explorador-contenido">
          <header className="explorador-header explorador-header-simple">
            <h3>
              {t('admin.titulo')} {usuario ? `— ${usuario.nombre}` : ''}
            </h3>
          </header>

          <section className="panel-admin">
            <div className="panel-busqueda">
              <div className="input-box input-box-admin">
                <i className="fa-solid fa-magnifying-glass"></i>
                <input
                  type="text"
                  placeholder={t('admin.buscar.placeholder')}
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
              </div>

              <table className="tabla-usuarios">
                <thead>
                  <tr>
                    <th>{t('admin.tabla.nombre')}</th>
                    <th>{t('admin.tabla.correo')}</th>
                    <th>{t('admin.tabla.registros')}</th>
                  </tr>
                </thead>
                <tbody>
                  {cargandoTecnicos && (
                    <tr>
                      <td colSpan={3} className="texto-suave">
                        {t('admin.cargando')}
                      </td>
                    </tr>
                  )}

                  {!cargandoTecnicos && errorTecnicos && (
                    <tr>
                      <td colSpan={3} className="texto-suave">
                        {t('admin.error')}
                      </td>
                    </tr>
                  )}

                  {!cargandoTecnicos && !errorTecnicos && tecnicos.length === 0 && (
                    <tr>
                      <td colSpan={3} className="texto-suave">
                        {t('admin.tabla.vacio')}
                      </td>
                    </tr>
                  )}

                  {!cargandoTecnicos &&
                    !errorTecnicos &&
                    tecnicos.map((t2) => (
                      <tr
                        key={t2.id_usuario}
                        className={t2.id_usuario === usuarioSeleccionadoId ? 'fila-seleccionada' : ''}
                        onClick={() => setUsuarioSeleccionadoId(t2.id_usuario)}
                      >
                        <td>{t2.nombre_usuario}</td>
                        <td>{t2.correo_usuario}</td>
                        <td>{t2.total_registros}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            <div className="panel-registros">
              <h4>
                {usuarioSeleccionado
                  ? `${t('admin.registros.titulo')} ${usuarioSeleccionado.nombre_usuario}`
                  : t('admin.registros.seleccion')}
              </h4>

              {errorDescarga && (
                <p className="texto-suave" style={{ color: '#b42318' }}>
                  <i className="fa-solid fa-circle-exclamation"></i> {errorDescarga}
                </p>
              )}

              {usuarioSeleccionado && (
                <table className="tabla-registros">
                  <thead>
                    <tr>
                      <th>{t('admin.registros.tabla.imagen')}</th>
                      <th>{t('admin.registros.tabla.fecha')}</th>
                      <th>{t('admin.registros.tabla.estado')}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {cargandoInformes && (
                      <tr>
                        <td colSpan={4} className="texto-suave">
                          {t('admin.cargando')}
                        </td>
                      </tr>
                    )}

                    {!cargandoInformes && informes.length === 0 && (
                      <tr>
                        <td colSpan={4} className="texto-suave">
                          {t('admin.registros.vacio')}
                        </td>
                      </tr>
                    )}

                    {!cargandoInformes &&
                      informes.map((inf) => (
                        <tr key={inf.id_informe}>
                          <td>{inf.nombre_archivo}</td>
                          <td>
                            {inf.fecha_generacion
                              ? new Date(inf.fecha_generacion).toLocaleDateString()
                              : '—'}
                          </td>
                          <td>
                            {inf.estado ? (
                              <span className={`estado estado-${inf.estado.toLowerCase()}`}>
                                {etiquetaEstado(inf.estado)}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <div className="menu-descarga-admin">
                              <button
                                type="button"
                                className="boton-descargar-informe"
                                title={t('admin.registros.descargar')}
                                disabled={descargandoId === inf.id_informe}
                                onClick={() =>
                                  setMenuAbiertoId((prev) => (prev === inf.id_informe ? null : inf.id_informe))
                                }
                              >
                                <i
                                  className={
                                    descargandoId === inf.id_informe
                                      ? 'fa-solid fa-spinner fa-spin'
                                      : 'fa-solid fa-download'
                                  }
                                ></i>
                              </button>

                              {menuAbiertoId === inf.id_informe && (
                                <div className="menu-descarga-opciones">
                                  {FORMATOS.map((f) => (
                                    <button key={f.id} type="button" onClick={() => handleDescargar(inf, f.id)}>
                                      <i className={`fa-solid ${f.icono}`}></i> {t(f.clave)}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      </div>

      <footer className="footer">{t('footer.texto')}</footer>
    </>
  );
};

export default AdminPage;