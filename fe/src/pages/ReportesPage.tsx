import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useGaleria } from '../context/GaleriaContext';
import NavLateral from '../components/NavLateral';
import VistaPreviaReporte from '../components/VistaPreviaReporte';
import '../styles/styles.css';
import '../styles/dashboard.css';
import '../styles/admin.css';

// Cambia esta ruta por la de tu logo (por ejemplo, un archivo dentro de fe/public)
const URL_LOGO = '/logo.png';

const MisReportesPage: React.FC = () => {
  const { usuario } = useAuth();
  const { t } = useLanguage();
  const { reportes, obtenerImagen } = useGaleria();
  const [reporteAbiertoId, setReporteAbiertoId] = useState<string | null>(null);

  const reporteAbierto = reportes.find((r) => r.id === reporteAbiertoId);
  const imagenAbierta = reporteAbierto ? obtenerImagen(reporteAbierto.imagenId) : undefined;

  const renderContenido = () => {
    // Vista previa del reporte (como la del software de DJI)
    if (reporteAbierto && imagenAbierta) {
      const soloNombre = reporteAbierto.nombreImagen.split('/').pop() ?? reporteAbierto.nombreImagen;

      return (
        <VistaPreviaReporte
          nombreArchivo={soloNombre}
          fecha={imagenAbierta.fecha}
          urlImagen={imagenAbierta.urlPrevia}
          urlLogo={URL_LOGO}
          puntos={imagenAbierta.puntos ?? []}
          parametros={imagenAbierta.parametros}
          infoImagen={imagenAbierta.infoImagen}
          tempMax={imagenAbierta.temperaturaMax}
          tempMin={imagenAbierta.temperaturaMin}
          onVolver={() => setReporteAbiertoId(null)}
        />
      );
    }

    // El reporte existe pero su imagen ya no está en la galería
    if (reporteAbierto && !imagenAbierta) {
      return (
        <div className="panel-registros" style={{ padding: 24 }}>
          <p className="texto-suave">
            La imagen de este reporte ya no está disponible en la galería, por eso no se puede mostrar la vista previa.
          </p>
          <button type="button" onClick={() => setReporteAbiertoId(null)}>
            ← Volver a mis reportes
          </button>
        </div>
      );
    }

    if (reportes.length === 0) {
      return <p className="texto-suave mensaje-vacio">{t('reportes.vacio')}</p>;
    }

    return (
      <div className="panel-registros">
        <table className="tabla-registros">
          <thead>
            <tr>
              <th>{t('admin.registros.tabla.imagen')}</th>
              <th>{t('reportes.carpeta')}</th>
              <th>{t('reportes.formato')}</th>
              <th>{t('admin.registros.tabla.fecha')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {reportes.map((r) => (
              <tr
                key={r.id}
                className="fila-reporte"
                onClick={() => setReporteAbiertoId(r.id)}
                title="Ver reporte"
              >
                <td><strong>{r.nombreImagen}</strong></td>
                <td>{r.carpeta}</td>
                <td>
                  <span className={`badge-formato badge-${r.formato.toLowerCase()}`}>
                    {r.formato}
                  </span>
                </td>
                <td>{new Date(r.fecha).toLocaleString()}</td>
                <td>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setReporteAbiertoId(r.id);
                    }}
                  >
                    <i className="fa-solid fa-eye"></i> Ver reporte
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <>
      <div className="explorador">
        <NavLateral />

        <div className="explorador-contenido">
          <header className="explorador-header explorador-header-simple">
            <h3>
              {t('reportes.titulo')} {usuario ? `— ${usuario.nombre}` : ''}
            </h3>
          </header>

          <div className="panel-mis-reportes">{renderContenido()}</div>
        </div>
      </div>

      <footer className="footer">{t('footer.texto')}</footer>
    </>
  );
};

export default MisReportesPage;