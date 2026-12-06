import type { LonLat, ParcelBuilding, ParcelCrop, ParcelInfo } from "./types";

/**
 * Datos descriptivos de una parcela a partir de su referencia catastral.
 *
 * - Catastro, servicio «Consulta_DNPRC» (datos no protegidos): municipio,
 *   provincia, paraje, polígono, parcela, uso, cultivos (subparcelas),
 *   construcciones y, en urbana, dirección y código postal.
 * - CartoCiudad (IGN): código postal por coordenadas, que el Catastro no da
 *   para las rústicas.
 *
 * Ambos responden con `Access-Control-Allow-Origin: *`: se consultan
 * directamente desde el navegador.
 */
const DNPRC =
  "https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero/COVCCallejero.svc/json/Consulta_DNPRC";
const CARTOCIUDAD =
  "https://www.cartociudad.es/geocoder/api/geocoder/reverseGeocode";
const TIMEOUT_MS = 20_000;

const KIND: Record<string, string> = {
  RU: "Rústica",
  UR: "Urbana",
  BI: "Bien de características especiales",
};

/* Tipos mínimos de la respuesta JSON del Catastro (todos los valores son texto). */
interface DnprcLoc {
  loine?: { cp?: string; cm?: string };
  np?: string;
  nm?: string;
  locs?: {
    lors?: { lorus?: { cpp?: { cpo?: string; cpa?: string }; npa?: string } };
    lous?: { lourb?: { dir?: Record<string, string>; dp?: string } };
  };
}
interface DnprcDebi {
  luso?: string;
  sfc?: string;
  ant?: string;
}
interface DnprcResult {
  control?: { cudnp?: number };
  lerr?: { cod?: string; des?: string }[];
  bico?: {
    bi?: {
      idbi?: { cn?: string };
      dt?: DnprcLoc;
      ldt?: string;
      debi?: DnprcDebi;
    };
    finca?: { ldt?: string; dff?: { ss?: string } };
    lcons?: {
      lcd?: string;
      dfcons?: { stl?: string };
      dvcons?: { dtip?: string };
    }[];
    lspr?: {
      dspr?: { ccc?: string; dcc?: string; ip?: string; ssp?: string };
    }[];
  };
  lrcdnp?: { rcdnp?: { dt?: DnprcLoc; debi?: DnprcDebi }[] };
}

const num = (s: string | undefined) => {
  if (!s) return null;
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const clean = (s: string | undefined) => s?.replace(/\s+/g, " ").trim() || null;

/**
 * El Catastro escribe a veces el artículo del paraje al final («NAVAS LAS»,
 * «VEGA LA»): se pasa delante («LAS NAVAS»).
 */
export const fixParaje = (s: string | null) =>
  s?.replace(/^(.+?)(?<! DE),? (EL|LA|LOS|LAS)$/, "$2 $1") ?? null;

/** «LABOR O LABRADÍO SECANO» → «Labor o labradío secano». */
export const sentenceCase = (s: string) =>
  s.charAt(0).toLocaleUpperCase("es") + s.slice(1).toLocaleLowerCase("es");

/** Dirección corta de una urbana: «CL GLORIA 51». */
function shortAddress(dir: Record<string, string> | undefined): string | null {
  if (!dir) return null;
  const n = dir.pnp && dir.pnp !== "0" ? dir.pnp : "";
  return clean([dir.tv, dir.nv, n].filter(Boolean).join(" "));
}

/** Agrupa las subparcelas por cultivo, de mayor a menor superficie. */
function groupCrops(
  lspr: NonNullable<DnprcResult["bico"]>["lspr"],
): ParcelCrop[] {
  const byName = new Map<string, ParcelCrop>();
  for (const s of lspr ?? []) {
    const d = s.dspr;
    const description = clean(d?.dcc);
    if (!description) continue;
    const intensity = d?.ip && d.ip !== "00" ? String(Number(d.ip)) : null;
    const key = `${description}|${intensity ?? ""}`;
    const prev = byName.get(key);
    const area = num(d?.ssp);
    if (prev) {
      prev.areaM2 = (prev.areaM2 ?? 0) + (area ?? 0);
      prev.subparcels += 1;
    } else {
      byName.set(key, {
        code: d?.ccc ?? "",
        description,
        intensity,
        areaM2: area,
        subparcels: 1,
      });
    }
  }
  return [...byName.values()].sort((a, b) => (b.areaM2 ?? 0) - (a.areaM2 ?? 0));
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Datos descriptivos del Catastro. Devuelve null si el servicio no conoce la referencia. */
export async function getParcelInfo(
  refcat14: string,
  signal?: AbortSignal,
): Promise<ParcelInfo | null> {
  const body = await getJson<{ consulta_dnprcResult?: DnprcResult }>(
    `${DNPRC}?RefCat=${encodeURIComponent(refcat14)}`,
    signal,
  );
  const r = body.consulta_dnprcResult;
  if (!r || r.lerr?.length) return null;

  // Una parcela con varios inmuebles (división horizontal) devuelve la lista.
  const units = r.lrcdnp?.rcdnp ?? [];
  const bi = r.bico?.bi;
  const dt = bi?.dt ?? units[0]?.dt;
  if (!dt) return null;

  const rustic = dt.locs?.lors?.lorus;
  const urban = dt.locs?.lous?.lourb;
  const debis = bi?.debi
    ? [bi.debi]
    : units.map((u) => u.debi).filter((d): d is DnprcDebi => !!d);
  const uses = [
    ...new Set(debis.map((d) => clean(d.luso)).filter((u): u is string => !!u)),
  ];
  const built = debis.reduce((s, d) => s + (num(d.sfc) ?? 0), 0);
  const year = debis.map((d) => num(d.ant)).find((y) => y !== null) ?? null;

  const buildings: ParcelBuilding[] = (r.bico?.lcons ?? []).map((c) => ({
    use: clean(c.lcd) ?? "",
    type: clean(c.dvcons?.dtip),
    areaM2: num(c.dfcons?.stl),
  }));

  const ine =
    dt.loine?.cp && dt.loine.cm
      ? `${dt.loine.cp.padStart(2, "0")}${dt.loine.cm.padStart(3, "0")}`
      : null;

  return {
    kind: KIND[bi?.idbi?.cn ?? (rustic ? "RU" : "UR")] ?? null,
    province: clean(dt.np),
    municipality: clean(dt.nm),
    ineCode: ine,
    postalCode: clean(urban?.dp),
    postalCodeApprox: false,
    paraje: fixParaje(clean(rustic?.npa)),
    polygon: clean(rustic?.cpp?.cpo),
    parcel: clean(rustic?.cpp?.cpa),
    address: shortAddress(urban?.dir),
    fullAddress: clean(bi?.ldt ?? r.bico?.finca?.ldt),
    uses,
    builtM2: built || null,
    year,
    landM2: num(r.bico?.finca?.dff?.ss),
    units: Math.max(r.control?.cudnp ?? 1, units.length, 1),
    crops: groupCrops(r.bico?.lspr),
    buildings,
  };
}

/** Código postal de la dirección más cercana a un punto (CartoCiudad). */
export async function getPostalCode(
  [lon, lat]: LonLat,
  signal?: AbortSignal,
): Promise<string | null> {
  const body = await getJson<{ postalCode?: string }>(
    `${CARTOCIUDAD}?lon=${lon.toFixed(6)}&lat=${lat.toFixed(6)}`,
    signal,
  );
  return body.postalCode && /^\d{5}$/.test(body.postalCode)
    ? body.postalCode
    : null;
}

/** Nombre automático: «PARAJE (Pol. X - Parc. Y)» en rústica; la dirección en urbana. */
export function autoName(info: ParcelInfo | null | undefined): string {
  if (!info) return "";
  if (info.polygon && info.parcel) {
    const pp = `(Pol. ${info.polygon} - Parc. ${info.parcel})`;
    return info.paraje ? `${info.paraje} ${pp}` : pp;
  }
  return info.address ?? "";
}

/** Cultivo o aprovechamiento: los cultivos de la parcela o, si no hay, su uso. */
export function autoCrop(info: ParcelInfo | null | undefined): string {
  if (!info) return "";
  const names = [
    ...new Set(info.crops.map((c) => sentenceCase(c.description))),
  ];
  if (names.length) return names.join(", ");
  return info.uses.join(", ");
}
