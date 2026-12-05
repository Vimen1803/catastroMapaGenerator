/**
 * Exportación e importación de Excel en el navegador (ExcelJS se carga
 * bajo demanda para no penalizar la carga inicial).
 */
import type { ParcelResult } from "./types";
import { extractRefsFromText, parseRefList, sedeUrl } from "./refcat";

const STATUS_LABEL: Record<ParcelResult["status"], string> = {
  pending: "Pendiente",
  loading: "Consultando",
  ok: "OK",
  error: "Error",
};

export async function buildExcel(results: ParcelResult[]): Promise<Blob> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "Visor catastral";
  wb.created = new Date();

  const ws = wb.addWorksheet("Parcelas", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "Referencia introducida", key: "input", width: 26 },
    { header: "Ref. catastral (14)", key: "refcat", width: 18 },
    { header: "Estado", key: "status", width: 11 },
    { header: "Superficie calculada (ha)", key: "areaHa", width: 15, style: { numFmt: "0.0000" } },
    { header: "Superficie catastral (m²)", key: "areaM2", width: 15, style: { numFmt: "#,##0" } },
    { header: "Centroide lat", key: "cLat", width: 13, style: { numFmt: "0.000000" } },
    { header: "Centroide lon", key: "cLon", width: 13, style: { numFmt: "0.000000" } },
    { header: "Etiqueta lat", key: "lLat", width: 13, style: { numFmt: "0.000000" } },
    { header: "Etiqueta lon", key: "lLon", width: 13, style: { numFmt: "0.000000" } },
    { header: "Polígonos", key: "polys", width: 10 },
    { header: "Huecos", key: "holes", width: 9 },
    { header: "Sede Electrónica", key: "sede", width: 22 },
    { header: "Error", key: "error", width: 50 },
  ];

  for (const r of results) {
    const d = r.data;
    const row = ws.addRow({
      input: r.input,
      refcat: r.refcat,
      status: STATUS_LABEL[r.status],
      areaHa: d?.areaHa,
      areaM2: d?.areaOfficialM2 ?? undefined,
      cLat: d?.centroid[1],
      cLon: d?.centroid[0],
      lLat: d?.labelPoint[1],
      lLon: d?.labelPoint[0],
      polys: d?.polygonCount,
      holes: d?.holeCount,
      sede: { text: "Abrir ficha", hyperlink: sedeUrl(r.refcat) },
      error: r.error ?? "",
    });
    row.getCell("sede").font = { color: { argb: "FF1D4ED8" }, underline: true };
    if (r.status === "error") row.getCell("status").font = { color: { argb: "FFB91C1C" }, bold: true };
  }

  const okRows = results.filter((r) => r.status === "ok").length;
  if (okRows) {
    const total = ws.addRow({
      input: "TOTAL",
      areaHa: results.reduce((s, r) => s + (r.data?.areaHa ?? 0), 0),
      areaM2: results.reduce((s, r) => s + (r.data?.areaOfficialM2 ?? 0), 0),
    });
    total.font = { bold: true };
    total.border = { top: { style: "thin" } };
  }

  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C1917" } };
  header.alignment = { vertical: "middle", wrapText: true };
  header.height = 30;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

/** Lee referencias desde .xlsx, .csv o .txt. Devuelve las cadenas originales. */
export async function readRefsFromFile(file: File): Promise<string[]> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".xlsx")) {
    const { default: ExcelJS } = await import("exceljs");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const refs: string[] = [];
    wb.eachSheet((sheet) => {
      sheet.eachRow((row) => {
        row.eachCell((cell) => {
          const text = cell.text?.trim();
          if (text) refs.push(...extractRefsFromText(text));
        });
      });
    });
    return refs;
  }

  const text = await file.text();
  return parseRefList(text)
    .filter((r) => r.refcat)
    .map((r) => r.input);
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
