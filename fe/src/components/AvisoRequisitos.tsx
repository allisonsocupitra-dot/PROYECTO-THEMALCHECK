import { useConexion } from "../hooks/useConexion";
import "../styles/AvisoRequisitos.css";

function esNavegadorSoportado(): boolean {
  const ua = navigator.userAgent;
  return /Chrome|Edg|Firefox/.test(ua);
}

export default function AvisoRequisitos() {
  const enLinea = useConexion();
  const soportado = esNavegadorSoportado();

  if (enLinea && soportado) return null;

  return (
    <div role="alert" className="aviso-requisitos">
      {!soportado && (
        <p>
          Tu navegador no es compatible. Usa una versión actualizada de Chrome,
          Edge o Firefox.
        </p>
      )}
      {!enLinea && (
        <p>
          Sin conexión a internet. Los cambios no se guardarán hasta que
          vuelvas a conectarte.
        </p>
      )}
    </div>
  );
}