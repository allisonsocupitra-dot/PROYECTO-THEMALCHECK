import React, { useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { PuntoMedicionGuardado } from '../types/galeria';
import '../styles/vistaPreviaReporte.css';

type Valor = string | number | null | undefined;
type FechaEntrada = string | number | Date | null | undefined;

interface Parametros {
  distancia?: Valor;
  humedad?: Valor;
  emisividad?: Valor;
  tempReflejada?: Valor;
}

interface InfoImagen {
  modelo?: string;
  numeroSerie?: string;
  distanciaFocal?: string;
  apertura?: string;
  ancho?: number;
  alto?: number;
  creado?: FechaEntrada;
  modificado?: FechaEntrada;
  coordenadas?: string;
}

interface Props {
  nombreArchivo: string;
  fecha?: FechaEntrada;
  urlImagen: string;
  urlLogo?: string;
  puntos: PuntoMedicionGuardado[];
  parametros?: Parametros;
  infoImagen?: InfoImagen;
  tempMax: number;
  tempMin: number;
  onVolver: () => void;
}

const GRADIENTE_ESCALA =
  'linear-gradient(to top, #000000 0%, #3b0a6b 25%, #b5179e 45%, #f94d00 65%, #ffd000 85%, #ffffe0 100%)';

const descargar = (url: string, nombre: string) => {
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
};

const formatear = (valor?: number | null): string =>
  valor === null || valor === undefined ? '—' : valor.toFixed(1);

const esNumero = (v: number | null | undefined): v is number => typeof v === 'number';

const vacio = (v: Valor) => v === null || v === undefined || v === '';

const conSufijo = (v: Valor, sufijo = ''): string => (vacio(v) ? '—' : `${v}${sufijo}`);

const pad = (n: number) => String(n).padStart(2, '0');

// Formato del reporte de DJI: 2026/08/20 08:07:23
const formatearFecha = (valor: FechaEntrada): string => {
  if (valor === null || valor === undefined || valor === '') return '—';
  const d = valor instanceof Date ? valor : new Date(valor);
  if (isNaN(d.getTime())) return String(valor);
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const VistaPreviaReporte: React.FC<Props> = ({
  nombreArchivo,
  fecha,
  urlImagen,
  urlLogo,
  puntos,
  parametros,
  infoImagen,
  tempMax,
  tempMin,
  onVolver,
}) => {
  const hojaRef = useRef<HTMLDivElement>(null);
  const [mostrarLogo, setMostrarLogo] = useState(true);
  const [mostrarEncabezado, setMostrarEncabezado] = useState(true);
  const [textoEncabezado, setTextoEncabezado] = useState(nombreArchivo);
  const [tamano, setTamano] = useState({ ancho: 0, alto: 0 });
  const [exportando, setExportando] = useState(false);

  const nombreBase = nombreArchivo.replace(/\.[^.]+$/, '');
  const imagenCargada = tamano.ancho > 0 && tamano.alto > 0;

  // Si la escala no llega con datos (0 / 0), no mostramos un "0.0°C" engañoso
  const escalaValida = Number.isFinite(tempMax) && Number.isFinite(tempMin) && tempMax > tempMin;

  const pctX = (px: number) => `${(px / tamano.ancho) * 100}%`;
  const pctY = (px: number) => `${(px / tamano.alto) * 100}%`;

  const capturar = async (): Promise<HTMLCanvasElement | null> => {
    if (!hojaRef.current) return null;
    return html2canvas(hojaRef.current, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
    });
  };

  const exportarImagen = async () => {
    setExportando(true);
    try {
      const canvas = await capturar();
      if (canvas) descargar(canvas.toDataURL('image/png'), `${nombreBase}_reporte.png`);
    } finally {
      setExportando(false);
    }
  };

  const exportarPDF = async () => {
    setExportando(true);
    try {
      const canvas = await capturar();
      if (!canvas) return;
      const pdf = new jsPDF({
        orientation: canvas.width > canvas.height ? 'l' : 'p',
        unit: 'pt',
        format: 'a4',
      });
      const anchoPagina = pdf.internal.pageSize.getWidth();
      const altoPagina = pdf.internal.pageSize.getHeight();
      const margen = 20;
      const proporcion = Math.min(
        (anchoPagina - margen * 2) / canvas.width,
        (altoPagina - margen * 2) / canvas.height
      );
      const ancho = canvas.width * proporcion;
      const alto = canvas.height * proporcion;
      pdf.addImage(
        canvas.toDataURL('image/png'),
        'PNG',
        (anchoPagina - ancho) / 2,
        margen,
        ancho,
        alto
      );
      pdf.save(`${nombreBase}_reporte.pdf`);
    } finally {
      setExportando(false);
    }
  };

  const exportarDOC = async () => {
    setExportando(true);
    try {
      const canvas = await capturar();
      if (!canvas) return;
      const html = `<html><head><meta charset="utf-8"></head><body>
        <img src="${canvas.toDataURL('image/png')}" width="620" />
      </body></html>`;
      const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
      const url = URL.createObjectURL(blob);
      descargar(url, `${nombreBase}_reporte.doc`);
      URL.revokeObjectURL(url);
    } finally {
      setExportando(false);
    }
  };

  const renderPunto = (p: PuntoMedicionGuardado, i: number) => {
    if (!imagenCargada) return null;

    // Región: rectángulo (R#) o círculo (C#)
    if (p.tipo === 'region') {
      if (!esNumero(p.x1) || !esNumero(p.y1) || !esNumero(p.x2) || !esNumero(p.y2)) return null;
      const izquierda = Math.min(p.x1, p.x2);
      const arriba = Math.min(p.y1, p.y2);
      const ancho = Math.abs(p.x2 - p.x1);
      const alto = Math.abs(p.y2 - p.y1);
      const esCirculo = p.etiqueta.toUpperCase().startsWith('C');

      return (
        <div
          key={p.id ?? `${p.etiqueta}-${i}`}
          className={`reporte-region ${esCirculo ? 'reporte-region-circulo' : ''}`}
          style={{
            left: pctX(izquierda),
            top: pctY(arriba),
            width: pctX(ancho),
            height: pctY(alto),
          }}
        >
          <span className="reporte-region-etiqueta">
            {p.etiqueta} máx {formatear(p.valorMax)}°C · mín {formatear(p.valorMin)}°C
          </span>
        </div>
      );
    }

    // Punto de medición (SP#)
    if (!esNumero(p.x) || !esNumero(p.y)) return null;
    return (
      <div
        key={p.id ?? `${p.etiqueta}-${i}`}
        className="reporte-punto"
        style={{ left: pctX(p.x), top: pctY(p.y) }}
      >
        <span>
          {p.etiqueta} {formatear(p.valorTemp)}°C
        </span>
        <i />
      </div>
    );
  };

  // Fila de la tabla "Mediciones": SP# → valor; R#/C# → máx y mín
  const renderFilaMedicion = (p: PuntoMedicionGuardado, i: number) => {
    const clave = p.id ?? `${p.etiqueta}-${i}`;
    if (p.tipo === 'region') {
      return (
        <tr key={clave}>
          <td className="reporte-tabla-etiqueta">{p.etiqueta}</td>
          <td>MÁX</td>
          <td>{formatear(p.valorMax)}°C</td>
          <td>MÍN</td>
          <td>{formatear(p.valorMin)}°C</td>
        </tr>
      );
    }
    return (
      <tr key={clave}>
        <td className="reporte-tabla-etiqueta">{p.etiqueta}</td>
        <td>VALOR</td>
        <td colSpan={3}>{formatear(p.valorTemp)}°C</td>
      </tr>
    );
  };

  const filasParametros: [string, string][] = [
    ['Distancia', conSufijo(parametros?.distancia, ' m')],
    ['Humedad', conSufijo(parametros?.humedad, '%')],
    ['Emisividad', conSufijo(parametros?.emisividad)],
    ['Temp. reflejada', conSufijo(parametros?.tempReflejada, '°C')],
  ];

  const filasInfo: [string, string][] = [
    ['Modelo', conSufijo(infoImagen?.modelo)],
    ['N.º de serie', conSufijo(infoImagen?.numeroSerie)],
    ['Distancia focal', conSufijo(infoImagen?.distanciaFocal)],
    ['Apertura', conSufijo(infoImagen?.apertura)],
    ['Ancho', conSufijo(infoImagen?.ancho)],
    ['Alto', conSufijo(infoImagen?.alto)],
    ['Creada', formatearFecha(infoImagen?.creado)],
    ['Modificada', formatearFecha(infoImagen?.modificado)],
    ['Coordenadas', conSufijo(infoImagen?.coordenadas)],
  ];

  return (
    <div className="reporte">
      <div className="reporte-barra">
        <button className="reporte-btn" onClick={onVolver}>← Volver</button>
        <span className="reporte-separador" />
        <button className="reporte-btn" onClick={exportarPDF} disabled={exportando}>
          Exportar reporte (PDF)
        </button>
        <button className="reporte-btn" onClick={exportarDOC} disabled={exportando}>
          Exportar reporte (DOC)
        </button>
        <button className="reporte-btn" onClick={exportarImagen} disabled={exportando}>
          Exportar imagen
        </button>
      </div>

      <div className="reporte-cuerpo">
        <div className="reporte-hoja" ref={hojaRef}>
          {(mostrarLogo || mostrarEncabezado) && (
            <header className="reporte-cabecera">
              {mostrarLogo && urlLogo ? (
                <img className="reporte-logo" src={urlLogo} alt="Logo" crossOrigin="anonymous" />
              ) : (
                <span />
              )}
              {mostrarEncabezado && <h2 className="reporte-titulo">{textoEncabezado}</h2>}
            </header>
          )}

          <div className="reporte-termografia">
            <div className="reporte-imagen">
              <img
                src={urlImagen}
                alt={nombreArchivo}
                crossOrigin="anonymous"
                onLoad={(e) =>
                  setTamano({
                    ancho: e.currentTarget.naturalWidth,
                    alto: e.currentTarget.naturalHeight,
                  })
                }
              />
              {puntos.map(renderPunto)}
            </div>

            <div className="reporte-escala">
              <span className="reporte-escala-max">
                {escalaValida ? `${tempMax.toFixed(1)}°C` : '—'}
              </span>
              <div className="reporte-escala-barra" style={{ background: GRADIENTE_ESCALA }} />
              <span className="reporte-escala-min">
                {escalaValida ? `${tempMin.toFixed(1)}°C` : '—'}
              </span>
            </div>
          </div>

          {/* Nombre y fecha bajo la imagen */}
          <p className="reporte-fecha">
            <span className="reporte-fecha-nombre">{nombreArchivo}</span>
            {formatearFecha(fecha)}
          </p>

          {puntos.length > 0 && (
            <section className="reporte-seccion">
              <h3 className="reporte-seccion-titulo">Mediciones</h3>
              <table className="reporte-tabla">
                <colgroup>
                  <col className="reporte-tabla-angosta" />
                  <col className="reporte-tabla-media" />
                  <col className="reporte-tabla-ancha" />
                  <col />
                  <col />
                </colgroup>
                <tbody>{puntos.map(renderFilaMedicion)}</tbody>
              </table>
            </section>
          )}

          <section className="reporte-seccion">
            <h3 className="reporte-seccion-titulo">Parámetros</h3>
            <table className="reporte-tabla">
              <colgroup>
                <col className="reporte-tabla-media" />
                <col />
              </colgroup>
              <tbody>
                {filasParametros.map(([etiqueta, valor]) => (
                  <tr key={etiqueta}>
                    <td className="reporte-tabla-etiqueta">{etiqueta}</td>
                    <td>{valor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="reporte-seccion">
            <h3 className="reporte-seccion-titulo">Información de la imagen</h3>
            <table className="reporte-tabla">
              <colgroup>
                <col className="reporte-tabla-media" />
                <col />
              </colgroup>
              <tbody>
                {filasInfo.map(([etiqueta, valor]) => (
                  <tr key={etiqueta}>
                    <td className="reporte-tabla-etiqueta">{etiqueta}</td>
                    <td>{valor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <aside className="reporte-config">
          <h3>Configuración</h3>

          <label className="reporte-check">
            <input
              type="checkbox"
              checked={mostrarLogo}
              onChange={(e) => setMostrarLogo(e.target.checked)}
            />
            Logo
          </label>

          <label className="reporte-check">
            <input
              type="checkbox"
              checked={mostrarEncabezado}
              onChange={(e) => setMostrarEncabezado(e.target.checked)}
            />
            Encabezado
          </label>

          <textarea
            className="reporte-textarea"
            maxLength={200}
            value={textoEncabezado}
            onChange={(e) => setTextoEncabezado(e.target.value)}
          />
          <small className="reporte-contador">{textoEncabezado.length}/200</small>
        </aside>
      </div>
    </div>
  );
};

export default VistaPreviaReporte;