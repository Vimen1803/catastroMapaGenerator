import { DEFAULT_COLOR, normalizeColor } from "./colors";
import { normalizeRefcat } from "./refcat";
import type { LoadedParcel } from "./types";

/**
 * Mapa compartido por enlace: `https://catastrogenerator.vercel.app/mapa#…`.
 *
 * Todo va en el fragmento (#), que el navegador no envía al servidor: no hay
 * base de datos ni nada guardado en Vercel. El fragmento lleva el título y, por
 * parcela, la referencia, el color y el nombre (no las notas ni el cultivo),
 * comprimidos con deflate y en base64url. La página pide la forma de cada
 * parcela al Catastro, igual que el visor.
 *
 * Formato antes de comprimir, en líneas separadas por \n:
 *   1<TAB>título
 *   referencia<TAB>RRGGBB<TAB>nombre      (una línea por parcela)
 *
 * Tras los datos puede ir «.referencia»: la parcela que el mapa abre marcada,
 * con su ficha y el zoom puesto en ella. Va sin comprimir (el «.» no existe en
 * base64url) para que la página la cambie al tocar otra parcela sin
 * recomprimir nada: así, compartir desde el mapa comparte la parcela abierta.
 */

export const SITE_URL = "https://catastrogenerator.vercel.app";
export const SHARE_PATH = "/mapa";

const VERSION = "1";

export interface SharedParcel {
  /** Referencia de 14 caracteres. */
  ref: string;
  /** Nombre libre; vacío = se muestra la referencia. */
  name: string;
  /** #RRGGBB */
  color: string;
}

export interface SharedMap {
  title: string;
  parcels: SharedParcel[];
}

/** Fragmento de un enlace: los datos (comprimidos) y la parcela marcada. */
export interface ShareFragment {
  data: string;
  focus: string | null;
}

/** Separa «datos.referencia» (con o sin «#»). */
export function splitFragment(fragment: string): ShareFragment {
  const [data = "", ref = ""] = fragment.replace(/^#/, "").trim().split(".");
  return { data, focus: normalizeRefcat(ref).refcat };
}

export const joinFragment = ({ data, focus }: ShareFragment) => (focus ? `${data}.${focus}` : data);

const clean = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim();

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function encodeShare({ title, parcels }: SharedMap): Promise<string> {
  const lines = [
    `${VERSION}\t${clean(title)}`,
    ...parcels.map((p) =>
      [p.ref, (normalizeColor(p.color) ?? DEFAULT_COLOR).slice(1), clean(p.name)].join("\t"),
    ),
  ];
  const bytes = new TextEncoder().encode(lines.join("\n"));
  return toBase64Url(await pipe(bytes, new CompressionStream("deflate-raw")));
}

/** Lee los datos de un enlace (sin la parcela marcada: ver splitFragment). Lanza si no son válidos. */
export async function decodeShare(raw: string): Promise<SharedMap> {
  if (!raw) return { title: "", parcels: [] };
  const bytes = await pipe(fromBase64Url(raw), new DecompressionStream("deflate-raw"));
  const [head = "", ...rows] = new TextDecoder().decode(bytes).split("\n");
  const [version, title = ""] = head.split("\t");
  if (version !== VERSION) throw new Error(`Versión de enlace desconocida (${version})`);

  const seen = new Set<string>();
  const parcels: SharedParcel[] = [];
  for (const row of rows) {
    const [ref = "", color = "", name = ""] = row.split("\t");
    const refcat = normalizeRefcat(ref).refcat;
    if (!refcat || seen.has(refcat)) continue;
    seen.add(refcat);
    parcels.push({ ref: refcat, name: name.trim(), color: normalizeColor(color) ?? DEFAULT_COLOR });
  }
  return { title: title.trim(), parcels };
}

/**
 * Dirección de la página del mapa. En `next dev` se usa el propio servidor
 * local (para probar); en la app de escritorio y en producción, la web.
 */
export function shareBase(): string {
  if (typeof window !== "undefined" && window.location.hostname === "localhost") {
    return `${window.location.origin}${SHARE_PATH}`;
  }
  return `${SITE_URL}${SHARE_PATH}`;
}

/** Enlace al mapa con `parcels`; `focus` (referencia) la abre marcada y con zoom. */
export async function shareUrl(
  title: string,
  parcels: LoadedParcel[],
  focus: string | null = null,
): Promise<string> {
  const data = await encodeShare({
    title,
    parcels: parcels.map((p) => ({
      ref: p.data.refcat,
      name: p.name,
      color: p.color,
    })),
  });
  return `${shareBase()}#${joinFragment({ data, focus })}`;
}
