/**
 * Importación y exportación de Excel/CSV en el navegador.
 * ExcelJS se carga bajo demanda para no penalizar la carga inicial.
 */
import type { ImportRow, ParcelResult } from "./types";
import { normalizeColor } from "./colors";
import { cleanRef, extractRefsFromText } from "./refcat";

export const STATUS_LABEL: Record<ParcelResult["status"], string> = {
  pending: "Pendiente",
  loading: "Cargando",
  ok: "Cargada",
  error: "Error",
};

/* ------------------------------------------------------------------ */
/* Exportación                                                         */
/* ------------------------------------------------------------------ */
export const EXPORT_COLUMNS = [
  "Referencia Catastral",
  "Nombre",
  "Cultivo",
  "Notas",
  "Color",
  "Superficie_ha",
  "Latitud_Centroide",
  "Longitud_Centroide",
  "Estado",
] as const;

export async function buildExcel(results: ParcelResult[]): Promise<Blob> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "Visor catastral";
  wb.created = new Date();

  const ws = wb.addWorksheet("Parcelas", { views: [{ state: "frozen", ySplit: 1 }] });
  const widths = [20, 24, 16, 36, 10, 13, 17, 18, 11];
  ws.columns = EXPORT_COLUMNS.map((header, i) => ({ header, key: header, width: widths[i] }));
  ws.getColumn("Superficie_ha").numFmt = "0.0000";
  ws.getColumn("Latitud_Centroide").numFmt = "0.000000";
  ws.getColumn("Longitud_Centroide").numFmt = "0.000000";

  for (const r of results) {
    const d = r.data;
    const row = ws.addRow({
      "Referencia Catastral": r.status === "error" && !d ? r.input : r.refcat,
      Nombre: r.name,
      Cultivo: r.crop,
      Notas: r.notes,
      Color: r.color,
      Superficie_ha: d?.areaHa ?? null,
      Latitud_Centroide: d?.centroid[1] ?? null,
      Longitud_Centroide: d?.centroid[0] ?? null,
      Estado: STATUS_LABEL[r.status],
    });
    const color = normalizeColor(r.color);
    if (color) {
      row.getCell("Color").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: `FF${color.slice(1)}` },
      };
    }
  }

  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FF0F172A" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  header.border = { bottom: { style: "thin", color: { argb: "FFCBD5E1" } } };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: EXPORT_COLUMNS.length } };

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

/* ------------------------------------------------------------------ */
/* Importación                                                         */
/* ------------------------------------------------------------------ */
type Field = "ref" | "name" | "crop" | "notes" | "color";

const norm = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Identifica la columna por su cabecera. */
function headerField(text: string): Field | null {
  const h = norm(text);
  if (!h) return null;
  if (/referencia|refcat|catastral|^rc$|^ref$/.test(h)) return "ref";
  if (/^(nombre|name|denominacion|paraje|finca)/.test(h)) return "name";
  if (/^(cultivo|crop|aprovechamiento)/.test(h)) return "crop";
  if (/^(nota|observ|comentario)/.test(h)) return "notes";
  if (/^(color|colour)/.test(h)) return "color";
  return null;
}

/** Convierte una tabla (filas × celdas de texto) en filas de importación. */
export function rowsFromTable(table: string[][]): ImportRow[] {
  // 1) Buscar la fila de cabeceras entre las primeras 20.
  for (let h = 0; h < Math.min(table.length, 20); h++) {
    const map = new Map<Field, number>();
    table[h].forEach((cell, i) => {
      const f = headerField(cell);
      if (f && !map.has(f)) map.set(f, i);
    });
    const refCol = map.get("ref");
    if (refCol === undefined) continue;

    const get = (row: string[], f: Field) => {
      const i = map.get(f);
      return i === undefined ? undefined : (row[i] ?? "").trim();
    };
    const out: ImportRow[] = [];
    for (const row of table.slice(h + 1)) {
      const ref = (row[refCol] ?? "").trim();
      if (!cleanRef(ref)) continue;
      out.push({
        ref,
        name: get(row, "name"),
        crop: get(row, "crop"),
        notes: get(row, "notes"),
        color: normalizeColor(get(row, "color")) ?? undefined,
      });
    }
    return out;
  }

  // 2) Sin cabeceras reconocibles: buscar referencias en cualquier celda.
  return table.flat().flatMap((cell) => extractRefsFromText(cell).map((ref) => ({ ref })));
}

/** Parser CSV mínimo con comillas y detección de separador (; , o tabulador). */
export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = [";", "\t", ","].reduce((best, s) =>
    firstLine.split(s).length > firstLine.split(best).length ? s : best,
  );

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Lee un .xlsx, .csv o .txt y devuelve las filas con sus metadatos. */
export async function readImportFile(file: File): Promise<ImportRow[]> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".xlsx")) {
    const { default: ExcelJS } = await import("exceljs");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const all: ImportRow[] = [];
    wb.eachSheet((sheet) => {
      const table: string[][] = [];
      sheet.eachRow({ includeEmpty: false }, (row) => {
        const cells: string[] = [];
        for (let c = 1; c <= row.cellCount; c++) cells.push(row.getCell(c).text ?? "");
        table.push(cells);
      });
      all.push(...rowsFromTable(table));
    });
    return all;
  }

  let text = await file.text();
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // BOM
  return rowsFromTable(parseCsv(text));
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
