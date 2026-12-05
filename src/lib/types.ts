import type { Feature, MultiPolygon, Polygon } from "geojson";

/** [longitud, latitud] en grados WGS84 / ETRS89. */
export type LonLat = [number, number];

export type AxisOrder = "lat-lon" | "lon-lat" | "projected";

export interface ParcelProperties {
  refcat: string;
  label: string | null;
  areaHa: number;
  areaOfficialM2: number | null;
}

export type ParcelFeature = Feature<Polygon | MultiPolygon, ParcelProperties>;

/** Datos de una parcela ya normalizados, tal y como los devuelve /api/catastro. */
export interface ParcelData {
  refcat: string;
  label: string | null;
  feature: ParcelFeature;
  /** Superficie geodésica calculada a partir de la geometría (ha). */
  areaHa: number;
  /** Superficie oficial declarada por el Catastro (m²), si viene en el GML. */
  areaOfficialM2: number | null;
  /** Centroide geométrico (puede caer fuera en parcelas cóncavas). */
  centroid: LonLat;
  /** Punto garantizado dentro de la parcela, usado para etiquetas. */
  labelPoint: LonLat;
  /** Punto de referencia que publica el Catastro, si existe. */
  referencePoint: LonLat | null;
  polygonCount: number;
  holeCount: number;
  srs: string;
  axisOrder: AxisOrder;
}

export type ParcelStatus = "pending" | "loading" | "ok" | "error";

/** Metadatos editables por el usuario. */
export interface ParcelMeta {
  /** Nombre libre; si está vacío se usa la referencia catastral. */
  name: string;
  crop: string;
  notes: string;
  /** Color del polígono en formato #RRGGBB. */
  color: string;
}

export interface ParcelResult extends ParcelMeta {
  /** Clave estable (referencia de 14 o el texto limpio si no es válida). */
  id: string;
  /** Texto original introducido por el usuario. */
  input: string;
  /** Referencia de 14 caracteres (parcela). */
  refcat: string;
  status: ParcelStatus;
  error?: string;
  /** El error fue de conexión: se reintenta solo al volver internet. */
  network?: boolean;
  data?: ParcelData;
}

/** Parcela cargada lista para pintar o exportar. */
export interface LoadedParcel extends ParcelMeta {
  id: string;
  data: ParcelData;
}

/** Fila importada de un Excel/CSV o pegada a mano. */
export interface ImportRow extends Partial<ParcelMeta> {
  ref: string;
}

export interface CatastroErrorBody {
  error: string;
  refcat?: string;
}
