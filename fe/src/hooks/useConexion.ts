import { useEffect, useState } from "react";

// Recurso público muy liviano que responde sin contenido (204)
const URL_PRUEBA = "https://www.gstatic.com/generate_204";
const INTERVALO_MS = 5000;
const TIEMPO_MAXIMO_MS = 4000;

async function hayInternet(): Promise<boolean> {
  if (!navigator.onLine) return false;

  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIEMPO_MAXIMO_MS);

  try {
    await fetch(URL_PRUEBA, {
      method: "GET",
      mode: "no-cors",
      cache: "no-store",
      signal: controlador.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(temporizador);
  }
}

export function useConexion(): boolean {
  const [enLinea, setEnLinea] = useState<boolean>(true);

  useEffect(() => {
    let activo = true;

    const verificar = async () => {
      const resultado = await hayInternet();
      if (activo) setEnLinea(resultado);
    };

    verificar();
    const intervalo = setInterval(verificar, INTERVALO_MS);

    window.addEventListener("online", verificar);
    window.addEventListener("offline", verificar);

    return () => {
      activo = false;
      clearInterval(intervalo);
      window.removeEventListener("online", verificar);
      window.removeEventListener("offline", verificar);
    };
  }, []);

  return enLinea;
}