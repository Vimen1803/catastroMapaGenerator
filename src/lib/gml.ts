/**
 * Parser del GML 3.2 (INSPIRE CadastralParcels) que devuelve el WFS del
 * Catastro, con normalización de ejes y reproyección a WGS84.
 */
import { XMLParser } from "fast-xml-parser";
import proj4 from "proj4";
import { area } from "@turf/area";
import { centroid } from "@turf/centroid";
import { pointOnFeature } from "@turf/point-on-feature";
import polylabel from "polylabel";
import type { MultiPolygon, Polygon, Position } from "geojson";
import type { AxisOrder, LonLat, ParcelData, ParcelFeature } from "./types";

/* ------------------------------------------------------------------ */
/* Rangos de España (península, Baleares, Canarias, Ceuta y Melilla)   */
/* ------------------------------------------------------------------ */
export const SPAIN_LAT: [number, number] = [27, 44];
export const SPAIN_LON: [number, number] = [-19, 5];

const inRange = (v: number, [min, max]: [number, number]) => v >= min && v <= max;
export const isSpainLonLat = ([lon, lat]: Position) =>
  inRange(lon, SPAIN_LON) && inRange(lat, SPAIN_LAT);

/* ------------------------------------------------------------------ */
/* Sistemas proyectados habituales en el Catastro                      */
/* ------------------------------------------------------------------ */
const ETRS89_UTM = (zone: number) =>
  `+proj=utm +zone=${zone} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
const WGS84_UTM = (zone: number) => `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`;
const ED50_UTM = (zone: number) =>
  `+proj=utm +zone=${zone} +ellps=intl +towgs84=-87,-98,-121,0,0,0,0 +units=m +no_defs`;
const REGCAN95_UTM = ETRS89_UTM; // REGCAN95 ≈ ETRS89 a efectos cartográficos

function projectedDef(epsg: number | null): string | null {
  if (epsg === null) return ETRS89_UTM(30);
  if (epsg >= 25828 && epsg <= 25831) return ETRS89_UTM(epsg - 25800);
  if (epsg >= 32628 && epsg <= 32631) return WGS84_UTM(epsg - 32600);
  if (epsg >= 23028 && epsg <= 23031) return ED50_UTM(epsg - 23000);
  if (epsg === 4082 || epsg === 4083) return REGCAN95_UTM(epsg === 4082 ? 27 : 28);
  if (epsg === 3857 || epsg === 900913) return "EPSG:3857";
  return null;
}

export function epsgFromSrsName(srs: string | null | undefined): number | null {
  if (!srs) return null;
  const m = srs.match(/(\d{4,6})\s*$/);
  return m ? Number(m[1]) : null;
}

/* ------------------------------------------------------------------ */
/* Utilidades de recorrido del árbol XML                               */
/* ------------------------------------------------------------------ */
type XmlNode = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
});

const isObj = (v: unknown): v is XmlNode => !!v && typeof v === "object" && !Array.isArray(v);
const toArray = <T>(v: T | T[] | undefined | null): T[] =>
  v === undefined || v === null ? [] : Array.isArray(v) ? v : [v];

function textOf(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (isObj(v) && "#text" in v) return textOf(v["#text"]);
  return null;
}

/** Todas las apariciones de una etiqueta, en orden de documento. */
function findAll(node: unknown, key: string, out: unknown[] = []): unknown[] {
  if (Array.isArray(node)) {
    for (const n of node) findAll(n, key, out);
  } else if (isObj(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith("@_")) continue;
      if (k === key) out.push(...toArray(v));
      else findAll(v, key, out);
    }
  }
  return out;
}

function findFirstAttr(node: unknown, attr: string): string | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findFirstAttr(n, attr);
      if (r) return r;
    }
  } else if (isObj(node)) {
    const own = node[`@_${attr}`];
    if (typeof own === "string") return own;
    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith("@_")) continue;
      const r = findFirstAttr(v, attr);
      if (r) return r;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Lectura de anillos y polígonos (orden de ejes aún sin resolver)     */
/* ------------------------------------------------------------------ */
type RawRing = [number, number][];
type RawPolygon = RawRing[]; // [exterior, ...interiores]

function numbers(text: string): number[] {
  return text
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
}

function chunkPairs(nums: number[], dim: number): RawRing {
  const out: RawRing = [];
  for (let i = 0; i + 1 < nums.length; i += dim) {
    const a = nums[i];
    const b = nums[i + 1];
    if (Number.isFinite(a) && Number.isFinite(b)) out.push([a, b]);
  }
  return out;
}

function readRing(node: unknown): RawRing {
  const ring: RawRing = [];
  const push = (pairs: RawRing) => {
    for (const p of pairs) {
      const last = ring[ring.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) ring.push(p);
    }
  };

  // gml:posList (uno por LinearRing o varios por segmentos de un gml:Ring)
  const posLists = findAll(node, "posList");
  if (posLists.length) {
    for (const pl of posLists) {
      const dim = Number(isObj(pl) ? pl["@_srsDimension"] : NaN) || 2;
      const txt = textOf(pl);
      if (txt) push(chunkPairs(numbers(txt), dim));
    }
    return ring;
  }

  // gml:pos individuales
  const positions = findAll(node, "pos");
  if (positions.length) {
    for (const p of positions) {
      const txt = textOf(p);
      if (txt) push(chunkPairs(numbers(txt), numbers(txt).length >= 3 ? 3 : 2));
    }
    return ring;
  }

  // GML 2: <gml:coordinates>x,y x,y</gml:coordinates>
  for (const c of findAll(node, "coordinates")) {
    const txt = textOf(c);
    if (!txt) continue;
    const pairs = txt
      .trim()
      .split(/\s+/)
      .map((t) => t.split(",").map(Number))
      .filter((t) => t.length >= 2 && t.every(Number.isFinite))
      .map((t) => [t[0], t[1]] as [number, number]);
    push(pairs);
  }
  return ring;
}

function readPolygon(node: unknown): RawPolygon | null {
  if (!isObj(node)) return null;
  const exteriorNode = node.exterior ?? node.outerBoundaryIs;
  if (!exteriorNode) return null;
  const exterior = readRing(exteriorNode);
  if (exterior.length < 3) return null;
  const interiors = toArray(node.interior ?? node.innerBoundaryIs)
    .map(readRing)
    .filter((r) => r.length >= 3);
  return [exterior, ...interiors];
}

/** Recorre Polygon, PolygonPatch, Surface y MultiSurface/MultiPolygon. */
function collectPolygons(node: unknown, out: RawPolygon[] = []): RawPolygon[] {
  if (Array.isArray(node)) {
    for (const n of node) collectPolygons(n, out);
  } else if (isObj(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith("@_")) continue;
      if (k === "Polygon" || k === "PolygonPatch") {
        for (const p of toArray(v)) {
          const poly = readPolygon(p);
          if (poly) out.push(poly);
        }
      } else {
        collectPolygons(v, out);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Resolución del orden de ejes y reproyección                         */
/* ------------------------------------------------------------------ */
interface AxisResolution {
  order: AxisOrder;
  toLonLat: (p: [number, number]) => LonLat;
}

/**
 * Decide numéricamente si las parejas vienen como (lat, lon), (lon, lat)
 * o en coordenadas proyectadas (UTM). En EPSG:4326 el GML 3.2 del Catastro
 * usa lat-lon, pero no nos fiamos: comprobamos los rangos de España.
 */
export function resolveAxes(points: [number, number][], srsName: string | null): AxisResolution {
  if (!points.length) throw new Error("La geometría no contiene coordenadas");

  const projected = points.some(([a, b]) => Math.abs(a) > 360 || Math.abs(b) > 360);
  if (projected) {
    const epsg = epsgFromSrsName(srsName);
    const def = projectedDef(epsg);
    if (!def) throw new Error(`Sistema de referencia no soportado: ${srsName}`);
    const conv = proj4(def, "EPSG:4326");
    // EPSG:258xx publica ejes (Este, Norte); si viniera (Norte, Este) lo detectamos
    // porque la "x" sería mayor que 1.000.000 (las northings en España superan 3.000.000).
    const swapped = points.every(([a, b]) => a > 2_000_000 && b < 1_100_000);
    const toLonLat = ([a, b]: [number, number]): LonLat => {
      const [lon, lat] = conv.forward(swapped ? [b, a] : [a, b]);
      return [lon, lat];
    };
    return { order: "projected", toLonLat };
  }

  let latLon = 0;
  let lonLat = 0;
  for (const [a, b] of points) {
    if (inRange(a, SPAIN_LAT) && inRange(b, SPAIN_LON)) latLon++;
    if (inRange(a, SPAIN_LON) && inRange(b, SPAIN_LAT)) lonLat++;
  }
  if (latLon === 0 && lonLat === 0) {
    throw new Error("Las coordenadas no caen dentro de España en ningún orden de ejes");
  }
  return latLon >= lonLat
    ? { order: "lat-lon", toLonLat: ([a, b]) => [b, a] }
    : { order: "lon-lat", toLonLat: ([a, b]) => [a, b] };
}

/* ------------------------------------------------------------------ */
/* Geometría GeoJSON                                                   */
/* ------------------------------------------------------------------ */
const round = (n: number, d = 7) => Math.round(n * 10 ** d) / 10 ** d;

function closeRing(ring: Position[]): Position[] {
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) return [...ring, [first[0], first[1]]];
  return ring;
}

/** Área con signo (fórmula del lazo): > 0 si el anillo va en sentido antihorario. */
function signedArea(ring: Position[]): number {
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return s / 2;
}

/** RFC 7946: exterior antihorario, interiores horarios. */
function rewind(ring: Position[], exterior: boolean): Position[] {
  const ccw = signedArea(ring) > 0;
  return ccw === exterior ? ring : [...ring].reverse();
}

/**
 * Punto para la etiqueta, garantizado dentro de la parcela: polo de
 * inaccesibilidad (polylabel) del recinto más grande, que respeta los
 * huecos y funciona en formas cóncavas. Si no hay margen interior
 * utilizable, se recurre a @turf/point-on-feature.
 */
function labelPointOf(polygons: Position[][][], feature: ParcelFeature): Position {
  let largest = polygons[0];
  let largestArea = -Infinity;
  for (const p of polygons) {
    const a = area({ type: "Polygon", coordinates: p });
    if (a > largestArea) {
      largest = p;
      largestArea = a;
    }
  }
  const pole = polylabel(largest, 1e-6);
  if (Number.isFinite(pole[0]) && Number.isFinite(pole[1]) && pole.distance > 0) {
    return [pole[0], pole[1]];
  }
  return pointOnFeature(feature).geometry.coordinates;
}

/* ------------------------------------------------------------------ */
/* API pública                                                         */
/* ------------------------------------------------------------------ */
export class CatastroServiceError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "CatastroServiceError";
    this.status = status;
  }
}

/** Lanza CatastroServiceError si el XML es un ExceptionReport OWS. */
export function assertNoException(xml: string): void {
  if (!/ExceptionReport/.test(xml.slice(0, 2000))) return;
  const doc = parser.parse(xml);
  const texts = findAll(doc, "ExceptionText").map(textOf).filter(Boolean) as string[];
  const msg = texts.join(" ").trim() || "El Catastro devolvió una excepción";
  const notFound = /no se ha encontrado|no existe|not found/i.test(msg);
  throw new CatastroServiceError(msg, notFound ? 404 : 502);
}

export function parseCatastroGml(xml: string): ParcelData[] {
  assertNoException(xml);
  const doc = parser.parse(xml);
  const parcels = findAll(doc, "CadastralParcel").filter(isObj);

  return parcels.map((parcel) => {
    const geometryNode = parcel.geometry ?? parcel;
    const srs = findFirstAttr(geometryNode, "srsName") ?? "EPSG:4326";
    const rawPolygons = collectPolygons(geometryNode);
    if (!rawPolygons.length) throw new Error("La parcela no contiene polígonos");

    const allPoints = rawPolygons.flat(2);
    const axes = resolveAxes(allPoints, srs);

    const polygons: Position[][][] = rawPolygons.map((rings) =>
      rings.map((ring, idx) =>
        rewind(
          closeRing(ring.map((p) => axes.toLonLat(p).map((n) => round(n)) as Position)),
          idx === 0,
        ),
      ),
    );

    // Verificación final: todos los vértices deben caer en España.
    const outside = polygons.flat(2).find((p) => !isSpainLonLat(p));
    if (outside) {
      throw new Error(
        `Coordenada fuera de España tras normalizar ejes (${outside[0]}, ${outside[1]})`,
      );
    }

    const refcat =
      textOf(parcel.nationalCadastralReference) ??
      (findAll(parcel, "localId").map(textOf)[0] as string | null) ??
      "";
    const label = textOf(parcel.label);
    const officialTxt = textOf(parcel.areaValue);
    const areaOfficialM2 = officialTxt !== null && officialTxt !== "" ? Number(officialTxt) : null;

    const geometry: Polygon | MultiPolygon =
      polygons.length === 1
        ? { type: "Polygon", coordinates: polygons[0] }
        : { type: "MultiPolygon", coordinates: polygons };

    const feature: ParcelFeature = {
      type: "Feature",
      id: refcat,
      geometry,
      properties: { refcat, label, areaHa: 0, areaOfficialM2 },
    };

    const areaHa = round(area(feature) / 10_000, 4);
    feature.properties.areaHa = areaHa;

    const c = centroid(feature).geometry.coordinates;
    const l = labelPointOf(polygons, feature);

    let referencePoint: LonLat | null = null;
    const refPos = findAll(parcel.referencePoint, "pos").map(textOf)[0];
    if (refPos) {
      const pair = chunkPairs(numbers(refPos), 2)[0];
      if (pair) {
        const rp = resolveAxes([pair], srs).toLonLat(pair);
        referencePoint = [round(rp[0]), round(rp[1])];
      }
    }

    return {
      refcat,
      label,
      feature,
      areaHa,
      areaOfficialM2: Number.isFinite(areaOfficialM2) ? areaOfficialM2 : null,
      centroid: [round(c[0]), round(c[1])],
      labelPoint: [round(l[0]), round(l[1])],
      referencePoint,
      polygonCount: polygons.length,
      holeCount: polygons.reduce((n, p) => n + p.length - 1, 0),
      srs,
      axisOrder: axes.order,
    } satisfies ParcelData;
  });
}
