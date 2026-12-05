"use client";

/**
 * Estado de la conexión a internet con reconexión automática.
 *
 * `navigator.onLine` solo dice si hay red local, no si hay internet, así que se
 * confirma con una petición real (modo no-cors) a los servicios que usa la app:
 * el Catastro y las teselas del mapa. Basta con que responda uno.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export type ConnectionState = "online" | "offline" | "restored";

const PROBE_URLS = [
  "https://ovc.catastro.meh.es/favicon.ico",
  "https://server.arcgisonline.com/favicon.ico",
];
/** Segundos entre reintentos mientras no hay conexión. */
const RETRY_EVERY = 5;
/** Tiempo que se muestra el aviso «Conexión recuperada». */
const RESTORED_MS = 4000;

/** Error de red (sin respuesta del servidor o del Catastro). */
export class NetworkError extends Error {
  constructor(message = "Sin conexión a internet") {
    super(message);
    this.name = "NetworkError";
  }
}

async function hasInternet(): Promise<boolean> {
  try {
    await Promise.any(
      PROBE_URLS.map((url) =>
        fetch(`${url}?t=${Date.now()}`, {
          mode: "no-cors",
          cache: "no-store",
          signal: AbortSignal.timeout(6000),
        }),
      ),
    );
    return true;
  } catch {
    return false;
  }
}

export function useConnection() {
  const [state, setState] = useState<ConnectionState>("online");
  const [countdown, setCountdown] = useState(RETRY_EVERY);
  const [checking, setChecking] = useState(false);
  /** Se incrementa cada vez que vuelve la conexión: sirve para reanudar trabajo. */
  const [reconnects, setReconnects] = useState(0);
  const stateRef = useRef(state);
  const checkingRef = useRef(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const check = useCallback(async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true);
    const ok = await hasInternet();
    checkingRef.current = false;
    setChecking(false);
    setCountdown(RETRY_EVERY);
    if (ok && stateRef.current === "offline") {
      stateRef.current = "restored";
      setState("restored");
      setReconnects((n) => n + 1);
    } else if (!ok) {
      stateRef.current = "offline";
      setState("offline");
    }
  }, []);

  /** Lo llama la app cuando una petición falla por red: se confirma con una sonda. */
  const report = useCallback(() => {
    if (stateRef.current !== "offline") void check();
  }, [check]);

  // Eventos del sistema y comprobación inicial.
  useEffect(() => {
    const goOffline = () => {
      stateRef.current = "offline";
      setState("offline");
      setCountdown(RETRY_EVERY);
    };
    const goOnline = () => void check();
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    // Primera comprobación fuera del cuerpo del efecto.
    const first = setTimeout(() => (navigator.onLine ? void check() : goOffline()), 0);
    return () => {
      clearTimeout(first);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, [check]);

  // Cuenta atrás y reintento periódico mientras no hay conexión.
  useEffect(() => {
    if (state !== "offline") return;
    let left = RETRY_EVERY;
    const id = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        left = RETRY_EVERY;
        void check();
      } else {
        setCountdown(left);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [state, check]);

  // El aviso de «recuperada» desaparece solo.
  useEffect(() => {
    if (state !== "restored") return;
    const id = setTimeout(() => setState("online"), RESTORED_MS);
    return () => clearTimeout(id);
  }, [state]);

  return { state, countdown, checking, reconnects, report, retryNow: check };
}
