import type { Position } from "geojson";
import type { LonLat, ParcelFeature } from "./types";

/**
 * El pin de cada parcela en el KML y el hueco que se abre en el recinto a su
 * alrededor.
 *
 * El pin va en el punto de etiqueta (el punto más alejado del borde) y su capa
 * va por encima de la de recintos, así que al tocar el pin gana el pin. El
 * dibujo del pin es pequeño (My Maps ignora su tamaño en el KML) y en el móvil
 * es fácil tocar un poco al lado: entonces se abriría la ficha del recinto,
 * sin «Cómo llegar». Para que eso no pase, el recinto lleva un hueco redondo
 * alrededor del pin, tan amplio como permita la parcela: un toque cerca del
 * pin cae en el hueco, donde no hay recinto que se abra.
 */

/** Radio máximo del hueco (m). */
const HOLE_MAX_M = 30;
/** Radio mínimo: si no cabe, no hay hueco (el pin sigue teniendo prioridad). */
const HOLE_MIN_M = 6;
/** Fracción de la distancia al borde que puede ocupar el hueco: el resto se ve relleno. */
const HOLE_SHARE = 0.75;
/** Vértices del círculo del hueco. */
const HOLE_SIDES = 40;
/**
 * El dibujo del pin sube desde su punta: la punta va algo al sur del centro
 * del hueco para que el pin quede centrado en él (fracción del radio).
 */
const TIP_SOUTH = 0.6;

const M_PER_DEG = 111_320;

type Polygon = Position[][];

export interface Pin {
  /** Punta del pin. */
  tip: LonLat;
  /** Hueco que hay que abrir en el recinto `recinto` (índice en polygonsOf). */
  hole: { recinto: number; ring: LonLat[] } | null;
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

/** Círculo cerrado de `radius` m alrededor de un punto. */
const circle = (c: LonLat, radius: number): LonLat[] =>
  Array.from({ length: HOLE_SIDES + 1 }, (_, i) => {
    const a = (2 * Math.PI * (i % HOLE_SIDES)) / HOLE_SIDES;
    return move(c, radius * Math.cos(a), radius * Math.sin(a));
  });

/** Pin de una parcela. `center` es su punto de etiqueta. */
export function pinOf(feature: ParcelFeature, center: LonLat): Pin {
  const recintos = polygonsOf(feature);
  const recinto = recintos.findIndex(
    ([outer, ...holes]) => inRing(center, outer) && !holes.some((h) => inRing(center, h)),
  );
  if (recinto < 0) return { tip: center, hole: null };
  const room = Math.min(...recintos[recinto].map((r) => distToRing(center, r)));
  const radius = Math.min(HOLE_MAX_M, room * HOLE_SHARE);
  if (radius < HOLE_MIN_M) return { tip: center, hole: null };
  return {
    tip: move(center, 0, -radius * TIP_SOUTH),
    hole: { recinto, ring: circle(center, radius) },
  };
}
