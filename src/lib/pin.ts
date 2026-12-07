import type { Position } from "geojson";
import type { LonLat, ParcelFeature } from "./types";

/**
 * Dónde poner el pin de una parcela en el KML.
 *
 * En la app de Google Maps, si debajo del pin hay recinto, al tocarlo se abre
 * la ficha del recinto, que no tiene «Cómo llegar». Por eso el pin va en el
 * centro de la parcela (su punto de etiqueta) y el recinto lleva un hueco
 * redondo justo ahí: el pin queda sobre terreno «fuera» del polígono y al
 * tocarlo se abre la ficha del pin, con su «Cómo llegar».
 *
 * Si la parcela es tan estrecha que no cabe el hueco, el pin va justo fuera
 * del borde: su punta, unos metros al norte del vértice más alto. El dibujo
 * del pin sube desde la punta, así que queda entero fuera de la parcela y
 * señala hacia ella. Si ahí pisa o roza otra de las parcelas del KML, se
 * prueba por otros lados.
 */

/** Radio máximo del hueco bajo el pin (m). */
const HOLE_MAX_M = 18;
/** Radio mínimo del hueco: por debajo, el pin va fuera de la parcela (m). */
const HOLE_MIN_M = 7;
/** Recinto que queda, como mínimo, entre el hueco y el borde de la parcela (m). */
const RIM_M = 3;
/** Vértices del círculo del hueco. */
const HOLE_SIDES = 32;

const M_PER_DEG = 111_320;
/** Separación entre el borde de la parcela y la punta del pin (m). */
const GAP_M = 6;
/** Margen mínimo entre cualquier punto del dibujo del pin y cualquier parcela (m). */
const CLEAR_M = 3;
/**
 * Puntos del dibujo del pin respecto a su punta ([este, norte] en m). El pin
 * mide unos 30 px: unos 15 m con el mapa bastante acercado.
 */
const ICON_SAMPLES: LonLat[] = [
  [0, 0],
  [0, 4],
  [0, 9],
  [0, 15],
  [-4, 9],
  [4, 9],
];
/** Vértices de cada extremo que se prueban. */
const TRIES_PER_SIDE = 6;
/** Cuánto más lejos (m) debe quedar la vecina más cercana que la propia parcela. */
const OWN_MARGIN_M = 3;
/** Distancia a partir de la cual una parcela no puede tocar el pin (m). */
const NEAR_M = 30;

type Polygon = Position[][];
interface Area {
  rings: Polygon;
  /** [oeste, sur, este, norte] en grados. */
  bbox: [number, number, number, number];
}

/** Recintos (con sus huecos) de una parcela. */
export const polygonsOf = (f: ParcelFeature): Polygon[] =>
  f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;

function inRing([x, y]: LonLat, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Metros por grado de longitud a una latitud. */
const mPerDegLon = (lat: number) => M_PER_DEG * Math.cos((lat * Math.PI) / 180);

/** Desplaza un punto unos metros (este, norte). */
const move = ([lon, lat]: LonLat, eastM: number, northM: number): LonLat => [
  lon + eastM / mPerDegLon(lat),
  lat + northM / M_PER_DEG,
];

/** Distancia (m) de un punto al borde de un anillo. */
function distToRing([lon, lat]: LonLat, ring: Position[]): number {
  const kx = mPerDegLon(lat);
  let best = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const ax = (ring[i - 1][0] - lon) * kx;
    const ay = (ring[i - 1][1] - lat) * M_PER_DEG;
    const dx = (ring[i][0] - lon) * kx - ax;
    const dy = (ring[i][1] - lat) * M_PER_DEG - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** ¿Está el punto fuera de la parcela y a más de CLEAR_M de su borde? */
function isFarFrom(pt: LonLat, { rings }: Area): boolean {
  const [outer, ...holes] = rings;
  const inside = inRing(pt, outer) && !holes.some((h) => inRing(pt, h));
  return !inside && rings.every((r) => distToRing(pt, r) >= CLEAR_M);
}

function bboxOf([outer]: Polygon): Area["bbox"] {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of outer) {
    w = Math.min(w, x);
    s = Math.min(s, y);
    e = Math.max(e, x);
    n = Math.max(n, y);
  }
  return [w, s, e, n];
}

export interface Pin {
  /** Punta del pin. */
  tip: LonLat;
  /** Hueco que hay que abrir en el recinto `recinto` (índice en polygonsOf). */
  hole: { recinto: number; ring: LonLat[] } | null;
}

/** Círculo cerrado de `radius` m alrededor de un punto. */
const circle = (c: LonLat, radius: number): LonLat[] =>
  Array.from({ length: HOLE_SIDES + 1 }, (_, i) => {
    const a = (2 * Math.PI * (i % HOLE_SIDES)) / HOLE_SIDES;
    return move(c, radius * Math.cos(a), radius * Math.sin(a));
  });

/**
 * Pin en el centro de la parcela, con su hueco, o null si no cabe.
 * `center` es el punto de etiqueta: el más alejado del borde del recinto mayor.
 */
function centeredPin(feature: ParcelFeature, center: LonLat): Pin | null {
  const recintos = polygonsOf(feature);
  const recinto = recintos.findIndex(
    ([outer, ...holes]) => inRing(center, outer) && !holes.some((h) => inRing(center, h)),
  );
  if (recinto < 0) return null;
  const room = Math.min(...recintos[recinto].map((r) => distToRing(center, r)));
  const radius = Math.min(HOLE_MAX_M, room - RIM_M);
  if (radius < HOLE_MIN_M) return null;
  // El dibujo del pin sube desde la punta: la punta, algo al sur del centro,
  // deja el pin entero dentro del hueco.
  return { tip: move(center, 0, -radius * 0.6), hole: { recinto, ring: circle(center, radius) } };
}

/**
 * Prepara la colocación de pines para un conjunto de parcelas (`all`: todos
 * los recintos del KML). Devuelve, para cada parcela, su pin.
 */
export function pinPlacer(all: Polygon[]): (feature: ParcelFeature, center: LonLat) => Pin {
  const outside = outsidePlacer(all);
  return (feature, center) => centeredPin(feature, center) ?? { tip: outside(feature), hole: null };
}

/** Punta de un pin justo fuera del borde, sin pisar otras parcelas. */
function outsidePlacer(all: Polygon[]): (feature: ParcelFeature) => LonLat {
  const areas: Area[] = all.map((rings) => ({ rings, bbox: bboxOf(rings) }));

  /** Parcelas cuyo recuadro queda a menos de NEAR_M de un punto. */
  const near = ([lon, lat]: LonLat) => {
    const dLat = NEAR_M / M_PER_DEG;
    const dLon = NEAR_M / mPerDegLon(lat);
    return areas.filter(
      ({ bbox: [w, s, e, n] }) =>
        lon > w - dLon && lon < e + dLon && lat > s - dLat && lat < n + dLat,
    );
  };

  const isClear = (tip: LonLat) => {
    const candidates = near(tip);
    return ICON_SAMPLES.every(([e, n]) => {
      const p = move(tip, e, n);
      return candidates.every((a) => isFarFrom(p, a));
    });
  };

  return (feature) => {
    const vertices = polygonsOf(feature).flatMap(([outer]) => outer) as LonLat[];
    const top = (key: (v: LonLat) => number) =>
      [...vertices].sort((a, b) => key(b) - key(a)).slice(0, TRIES_PER_SIDE);

    // Norte primero (el pin queda por encima, señalando hacia abajo); luego
    // este y oeste; el sur, al final, porque el pin sube hacia la parcela.
    const candidates: LonLat[] = [
      ...top((v) => v[1]).map((v) => move(v, 0, GAP_M)),
      ...top((v) => v[0]).map((v) => move(v, GAP_M + 4, 0)),
      ...top((v) => -v[0]).map((v) => move(v, -GAP_M - 4, 0)),
      ...top((v) => -v[1]).map((v) => move(v, 0, -GAP_M - 15)),
    ];
    const clear = candidates.filter(isClear);
    // Mejor si la parcela más cercana a la punta es la suya: así no parece
    // que el pin sea de la vecina (p. ej. en un vértice compartido).
    const own = polygonsOf(feature);
    const isOwn = (tip: LonLat) => {
      const dist = (a: Area) => distToRing(tip, a.rings[0]);
      const mine = Math.min(...own.map((rings) => distToRing(tip, rings[0])));
      return near(tip).every((a) => own.includes(a.rings) || dist(a) > mine + OWN_MARGIN_M);
    };
    return clear.find(isOwn) ?? clear[0] ?? candidates[0];
  };
}
