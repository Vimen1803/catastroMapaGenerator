/**
 * Generador KML pensado para Google My Maps.
 *
 * Dos carpetas:
 *  1. "Polígonos de Parcelas": un Placemark por parcela con su color y metadatos.
 *  2. "Etiquetas de Parcelas": un Point por parcela, con icono invisible (scale 0),
 *     para que en My Maps se pueda usar "Establecer etiquetas → Nombre" y ver el
 *     nombre flotando encima de cada parcela.
 */
import type { Position } from "geojson";
import type { LoadedParcel } from "./types";
import { DEFAULT_COLOR, kmlColor, normalizeColor } from "./colors";
import { sedeUrl } from "./refcat";

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

/** KML exige "lon,lat[,alt]" separados por espacios. */
const coords = (ring: Position[]) => ring.map(([lon, lat]) => `${lon},${lat},0`).join(" ");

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

const styleId = (hex: string) => `poly-${hex.slice(1).toLowerCase()}`;

function polygonStyle(hex: string): string {
  return [
    `<Style id="${styleId(hex)}">`,
    `<LineStyle><color>${kmlColor(hex, 1)}</color><width>2</width></LineStyle>`,
    `<PolyStyle><color>${kmlColor(hex, 0.3)}</color><fill>1</fill><outline>1</outline></PolyStyle>`,
    `</Style>`,
  ].join("");
}

const LABEL_STYLE = [
  `<Style id="etiqueta">`,
  `<IconStyle><scale>0</scale><Icon><href>https://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle>`,
  `<LabelStyle><scale>1</scale></LabelStyle>`,
  `</Style>`,
].join("");

function description(p: LoadedParcel): string {
  const row = (k: string, v: string) => `<b>${esc(k)}:</b> ${esc(v)}`;
  return [
    `<a href="${esc(directionsUrl(p.data.labelPoint))}">Cómo llegar</a>`,
    row("Referencia Catastral", p.data.refcat),
    row("Nombre", displayName(p)),
    row("Cultivo", p.crop),
    row("Notas", p.notes),
    row("Superficie (ha)", p.data.areaHa.toFixed(4)),
    `<a href="${sedeUrl(p.data.refcat)}">Sede Electrónica del Catastro</a>`,
  ].join("<br/>");
}

function extendedData(p: LoadedParcel): string {
  const fields: [string, string][] = [
    ["Referencia Catastral", p.data.refcat],
    ["Nombre", displayName(p)],
    ["Cultivo", p.crop],
    ["Notas", p.notes],
    ["Superficie (ha)", p.data.areaHa.toFixed(4)],
  ];
  return `<ExtendedData>${fields
    .map(([k, v]) => `<Data name="${esc(k)}"><value>${esc(v)}</value></Data>`)
    .join("")}</ExtendedData>`;
}

function polygonPlacemark(p: LoadedParcel): string {
  const g = p.data.feature.geometry;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const color = normalizeColor(p.color) ?? DEFAULT_COLOR;
  const geometry =
    polys.length === 1
      ? polygonKml(polys[0])
      : `<MultiGeometry>${polys.map(polygonKml).join("")}</MultiGeometry>`;
  return [
    `<Placemark>`,
    `<name>${esc(displayName(p))}</name>`,
    `<description><![CDATA[${description(p)}]]></description>`,
    `<styleUrl>#${styleId(color)}</styleUrl>`,
    extendedData(p),
    geometry,
    `</Placemark>`,
  ].join("");
}

function labelPlacemark(p: LoadedParcel): string {
  // labelPoint: punto garantizado dentro de la parcela (polylabel / point-on-feature).
  const [lon, lat] = p.data.labelPoint;
  return [
    `<Placemark>`,
    `<name>${esc(displayName(p))}</name>`,
    `<description><![CDATA[<a href="${esc(directionsUrl(p.data.labelPoint))}">Cómo llegar</a>]]></description>`,
    `<styleUrl>#etiqueta</styleUrl>`,
    `<Point><coordinates>${lon},${lat},0</coordinates></Point>`,
    `</Placemark>`,
  ].join("");
}

export function buildKml(parcels: LoadedParcel[], name = "Parcelas catastrales"): string {
  const colors = [
    ...new Set(parcels.map((p) => normalizeColor(p.color) ?? DEFAULT_COLOR)),
  ];
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<kml xmlns="http://www.opengis.net/kml/2.2">`,
    `<Document>`,
    `<name>${esc(name)}</name>`,
    ...colors.map(polygonStyle),
    LABEL_STYLE,
    `<Folder><name>Polígonos de Parcelas</name>`,
    ...parcels.map(polygonPlacemark),
    `</Folder>`,
    `<Folder><name>Etiquetas de Parcelas</name>`,
    ...parcels.map(labelPlacemark),
    `</Folder>`,
    `</Document>`,
    `</kml>`,
  ].join("\n");
}
