import { CatastroServiceError, parseCatastroGml } from "./gml";
import type { ParcelData } from "./types";

/**
 * Servicio WFS INSPIRE de parcelas catastrales (Dirección General del Catastro).
 * Responde con `Access-Control-Allow-Origin: *`, así que el visor lo consulta
 * directamente desde el navegador (WebView2 en la app de escritorio), sin proxy.
 */
const WFS_ENDPOINTS = [
  "https://ovc.catastro.meh.es/INSPIRE/wfsCP.aspx",
  "http://ovc.catastro.meh.es/INSPIRE/wfsCP.aspx",
];

const TIMEOUT_MS = 20_000;

export function wfsUrl(refcat14: string, base = WFS_ENDPOINTS[0]): string {
  const params = new URLSearchParams({
    service: "wfs",
    version: "2.0.0",
    request: "GetFeature",
    STOREDQUERIE_ID: "GetParcel",
    refcat: refcat14,
    srsname: "EPSG::4326",
  });
  return `${base}?${params.toString()}`;
}

async function fetchGml(url: string, signal?: AbortSignal): Promise<string> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new CatastroServiceError(`El Catastro respondió HTTP ${res.status}`, 502);
  }
  // El servicio declara ISO-8859-1 en el prólogo XML.
  const buf = await res.arrayBuffer();
  const head = new TextDecoder("latin1").decode(buf.slice(0, 200));
  const charset = /encoding=["']UTF-8["']/i.test(head) ? "utf-8" : "latin1";
  return new TextDecoder(charset).decode(buf);
}

/**
 * Consulta una parcela (14 caracteres) y devuelve su geometría normalizada.
 * Errores: CatastroServiceError con `status` 404 (no existe), 502 (fallo del
 * servicio) o 504 (sin red o tiempo agotado). Si `signal` se cancela, propaga
 * el AbortError.
 */
export async function getParcel(refcat14: string, signal?: AbortSignal): Promise<ParcelData> {
  let lastError: unknown;
  for (const base of WFS_ENDPOINTS) {
    let xml: string;
    try {
      xml = await fetchGml(wfsUrl(refcat14, base), signal);
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
      continue; // error de red/HTTP: probamos el siguiente endpoint
    }
    const parcels = parseCatastroGml(xml);
    const parcel = parcels.find((p) => p.refcat === refcat14) ?? parcels[0];
    if (!parcel) throw new CatastroServiceError(`No se ha encontrado la parcela ${refcat14}`, 404);
    return parcel;
  }
  if (lastError instanceof CatastroServiceError) throw lastError;
  const reason =
    lastError instanceof Error && lastError.name === "TimeoutError"
      ? "tiempo de espera agotado"
      : "error de red";
  throw new CatastroServiceError(`No se pudo contactar con el Catastro (${reason})`, 504);
}
