/**
 * Generador KML pensado para Google My Maps y la app de Google Maps.
 *
 * Dos carpetas, que My Maps convierte en capas en este mismo orden:
 *  1. "Ubicaciones de Parcelas": un pin por parcela, del mismo color, en su
 *     centro (ver pin.ts). En la app de Google Maps los polígonos no tienen
 *     punto al que ir: su «Cómo llegar» no hace nada. El pin sí. Va primero
 *     porque, al tocar, gana la capa de más arriba: así se abre la ficha del
 *     pin aunque esté encima de su parcela.
 *  2. "Polígonos de Parcelas": un Placemark por parcela con su color y
 *     metadatos, con un hueco redondo alrededor del pin para que un toque que
 *     no acierte del todo en el pin no abra la ficha del recinto.
 *
 * La descripción del pin es «Cómo llegar: <enlace>», que abre el punto como
 * lugar de Google Maps; la del recinto dice además que, para llegar, hay que
 * tocar el pin. Los datos van en ExtendedData.
 */
import type { Position } from "geojson";
import type { LoadedParcel, ParcelInfo } from "./types";
import { DEFAULT_COLOR, kmlColor, normalizeColor } from "./colors";
import { type Pin, pinOf, polygonsOf } from "./pin";

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

/** KML exige "lon,lat[,alt]" separados por espacios. */
const coords = (ring: Position[]) =>
  ring.map(([lon, lat]) => `${lon},${lat},0`).join(" ");

function polygonKml(rings: Position[][]): string {
  const [outer, ...inner] = rings;
  const holes = inner
    .map(
      (r) =>
        `<innerBoundaryIs><LinearRing><coordinates>${coords(r)}</coordinates></LinearRing></innerBoundaryIs>`,
    )
    .join("");
  return `<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>${coords(outer)}</coordinates></LinearRing></outerBoundaryIs>${holes}</Polygon>`;
}

export const displayName = (p: { name: string; data: { refcat: string } }) =>
  p.name.trim() || p.data.refcat;

/**
 * Ruta en Google Maps hasta un punto de la parcela. Se usa el punto de etiqueta
 * (siempre dentro del recinto) y no el centroide, que puede caer fuera.
 */
export const directionsUrl = ([lon, lat]: Position) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}`;

/**
 * El punto como lugar de Google Maps: abre su ficha con «Cómo llegar»,
 * «Guardar», «Cerca», «Enviar al teléfono» y «Compartir».
 */
export const placeUrl = ([lon, lat]: Position) =>
  `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}`;

const styleId = (hex: string) => `poly-${hex.slice(1).toLowerCase()}`;

function polygonStyle(hex: string): string {
  return [
    `<Style id="${styleId(hex)}">`,
    `<LineStyle><color>${kmlColor(hex, 1)}</color><width>2</width></LineStyle>`,
    `<PolyStyle><color>${kmlColor(hex, 0.3)}</color><fill>1</fill><outline>1</outline></PolyStyle>`,
    `</Style>`,
  ].join("");
}

/** Pin estándar de My Maps: al importarlo conserva el color indicado. */
const PIN_ICON =
  "https://www.gstatic.com/mapspro/images/stock/503-wht-blank_maps.png";
const pinStyleId = (hex: string) => `pin-${hex.slice(1).toLowerCase()}`;

function pinStyle(hex: string): string {
  return [
    `<Style id="${pinStyleId(hex)}">`,
    `<IconStyle><color>${kmlColor(hex, 1)}</color><scale>1</scale>`,
    `<Icon><href>${PIN_ICON}</href></Icon><hotSpot x="32" xunits="pixels" y="64" yunits="insetPixels"/></IconStyle>`,
    `<LabelStyle><scale>1</scale></LabelStyle>`,
    `</Style>`,
  ].join("");
}

/** «Municipio, Provincia», sin repetir cuando se llaman igual. */
export const placeName = (i: ParcelInfo | null | undefined) =>
  [i?.municipality, i?.province !== i?.municipality ? i?.province : null]
    .filter(Boolean)
    .join(", ");

/** Campos de la parcela (vacíos fuera) para ExtendedData; el nombre ya es el título. */
function fields(p: LoadedParcel): [string, string][] {
  const i = p.info;
  const all: [string, string | null | undefined][] = [
    ["Referencia Catastral", p.data.refcat],
    ["Municipio", placeName(i)],
    ["Código postal", i?.postalCode],
    ["Paraje", i?.paraje],
    ["Polígono", i?.polygon],
    ["Parcela", i?.parcel],
    ["Dirección", i?.address],
    ["Uso", i?.uses.join(", ")],
    ["Cultivo", p.crop],
    ["Notas", p.notes],
    ["Superficie (ha)", p.data.areaHa.toFixed(4)],
  ];
  return all.filter((f): f is [string, string] => !!f[1]);
}

/**
 * Descripción: solo el enlace para llegar. Texto plano, porque My Maps no
 * respeta los <a> (muestra «texto (url)» y solo la url es pulsable); la url
 * sola sí la convierte en enlace. Los datos van en ExtendedData.
 */
const description = (p: LoadedParcel) =>
  esc(`Cómo llegar: ${placeUrl(p.data.labelPoint)}`);

/**
 * En la app de Google Maps la ficha del recinto no lleva a ningún sitio y su
 * enlace no se puede pulsar: dice qué tocar para llegar. Va en una sola línea
 * porque My Maps junta las líneas de la descripción.
 */
const polygonDescription = (p: LoadedParcel) =>
  esc(
    `Para llegar, toca el pin del centro de la parcela. Ubicación: ${placeUrl(p.data.labelPoint)}`,
  );

function extendedData(p: LoadedParcel): string {
  const list = fields(p);
  return `<ExtendedData>${list
    .map(([k, v]) => `<Data name="${esc(k)}"><value>${esc(v)}</value></Data>`)
    .join("")}</ExtendedData>`;
}

function polygonPlacemark(p: LoadedParcel, { hole }: Pin): string {
  // El hueco alrededor del pin, como un anillo interior más de su recinto.
  const polys = polygonsOf(p.data.feature).map((rings, i) =>
    hole?.recinto === i ? [...rings, hole.ring] : rings,
  );
  const color = normalizeColor(p.color) ?? DEFAULT_COLOR;
  const geometry =
    polys.length === 1
      ? polygonKml(polys[0])
      : `<MultiGeometry>${polys.map(polygonKml).join("")}</MultiGeometry>`;
  return [
    `<Placemark>`,
    `<name>${esc(displayName(p))}</name>`,
    `<description>${polygonDescription(p)}</description>`,
    `<styleUrl>#${styleId(color)}</styleUrl>`,
    extendedData(p),
    geometry,
    `</Placemark>`,
  ].join("");
}

function pinPlacemark(p: LoadedParcel, { tip }: Pin): string {
  const [lon, lat] = tip;
  const color = normalizeColor(p.color) ?? DEFAULT_COLOR;
  return [
    `<Placemark>`,
    `<name>${esc(displayName(p))}</name>`,
    `<description>${description(p)}</description>`,
    `<styleUrl>#${pinStyleId(color)}</styleUrl>`,
    extendedData(p),
    `<Point><coordinates>${lon.toFixed(7)},${lat.toFixed(7)},0</coordinates></Point>`,
    `</Placemark>`,
  ].join("");
}

export function buildKml(
  parcels: LoadedParcel[],
  name = "Parcelas catastrales",
): string {
  const colors = [
    ...new Set(parcels.map((p) => normalizeColor(p.color) ?? DEFAULT_COLOR)),
  ];
  const pins = parcels.map((p) => pinOf(p.data.feature, p.data.labelPoint));
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<kml xmlns="http://www.opengis.net/kml/2.2">`,
    `<Document>`,
    `<name>${esc(name)}</name>`,
    ...colors.map(polygonStyle),
    ...colors.map(pinStyle),
    `<Folder><name>Ubicaciones de Parcelas</name>`,
    ...parcels.map((p, i) => pinPlacemark(p, pins[i])),
    `</Folder>`,
    `<Folder><name>Polígonos de Parcelas</name>`,
    ...parcels.map((p, i) => polygonPlacemark(p, pins[i])),
    `</Folder>`,
    `</Document>`,
    `</kml>`,
  ].join("\n");
}
