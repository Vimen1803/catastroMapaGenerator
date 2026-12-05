import type { Position } from "geojson";
import type { ParcelData } from "./types";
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

const fmt = (n: number, d: number) =>
  n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });

function placemark(p: ParcelData): string {
  const g = p.feature.geometry;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const desc = [
    `<b>Referencia:</b> ${p.refcat}`,
    `<b>Superficie calculada:</b> ${fmt(p.areaHa, 4)} ha`,
    p.areaOfficialM2 !== null
      ? `<b>Superficie catastral:</b> ${fmt(p.areaOfficialM2, 0)} m²`
      : null,
    `<a href="${sedeUrl(p.refcat)}">Ver en la Sede Electrónica del Catastro</a>`,
  ]
    .filter(Boolean)
    .join("<br/>");

  const data = [
    ["refcat", p.refcat],
    ["superficie_ha", p.areaHa.toFixed(4)],
    ["superficie_catastral_m2", p.areaOfficialM2 ?? ""],
    ["centroide_lat", p.centroid[1]],
    ["centroide_lon", p.centroid[0]],
  ]
    .map(([k, v]) => `<Data name="${k}"><value>${esc(String(v))}</value></Data>`)
    .join("");

  return [
    `<Placemark id="${esc(p.refcat)}">`,
    `<name>${esc(p.refcat)}</name>`,
    `<description><![CDATA[${desc}]]></description>`,
    `<styleUrl>#parcela</styleUrl>`,
    `<ExtendedData>${data}</ExtendedData>`,
    `<MultiGeometry>`,
    `<Point><coordinates>${p.labelPoint[0]},${p.labelPoint[1]},0</coordinates></Point>`,
    ...polys.map(polygonKml),
    `</MultiGeometry>`,
    `</Placemark>`,
  ].join("");
}

export function buildKml(parcels: ParcelData[], name = "Parcelas catastrales"): string {
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<kml xmlns="http://www.opengis.net/kml/2.2">`,
    `<Document>`,
    `<name>${esc(name)}</name>`,
    // Colores KML en formato aabbggrr (ámbar #f59e0b)
    `<Style id="parcela">`,
    `<LineStyle><color>ff0b9ef5</color><width>2.5</width></LineStyle>`,
    `<PolyStyle><color>550b9ef5</color></PolyStyle>`,
    `<IconStyle><scale>0</scale></IconStyle>`,
    `<LabelStyle><scale>0.9</scale></LabelStyle>`,
    `</Style>`,
    `<Folder><name>${esc(name)}</name>`,
    ...parcels.map(placemark),
    `</Folder>`,
    `</Document>`,
    `</kml>`,
  ].join("\n");
}
