/**
 * Normalización de referencias catastrales.
 *
 * Una referencia completa de inmueble tiene 20 caracteres:
 *   14 (parcela) + 4 (cargo / inmueble) + 2 (dígitos de control).
 * El servicio WFS de parcelas trabaja con los 14 primeros.
 */

export interface NormalizedRef {
  input: string;
  refcat: string | null;
  error?: string;
}

const VALID_LENGTHS = new Set([14, 18, 20]);
const REF14 = /^[0-9A-Z]{14}$/;

/** Mayúsculas, sin espacios ni separadores. */
export function cleanRef(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "");
}

export function normalizeRefcat(raw: string): NormalizedRef {
  const input = raw.trim();
  const cleaned = cleanRef(input);

  if (!cleaned) return { input, refcat: null, error: "Referencia vacía" };
  if (!VALID_LENGTHS.has(cleaned.length)) {
    return {
      input,
      refcat: null,
      error: `Longitud ${cleaned.length}: se esperan 14 o 20 caracteres`,
    };
  }

  const refcat = cleaned.slice(0, 14);
  if (!REF14.test(refcat) || !/\d/.test(refcat)) {
    return { input, refcat: null, error: "Formato de referencia no válido" };
  }
  return { input, refcat };
}

/**
 * Convierte un bloque de texto (pegado o leído de CSV/TXT) en una lista de
 * referencias. Cada línea puede contener una referencia con espacios
 * internos ("9872023 VH5797S 0001 WX") o varias separadas por espacios,
 * comas, punto y coma o tabuladores.
 */
export function parseRefList(text: string): NormalizedRef[] {
  const out: NormalizedRef[] = [];

  for (const line of text.split(/\r?\n/)) {
    for (const chunk of line.split(/[,;\t|]+/)) {
      const trimmed = chunk.trim();
      if (!trimmed) continue;

      // ¿El fragmento completo, sin espacios, es una referencia?
      if (VALID_LENGTHS.has(cleanRef(trimmed).length)) {
        out.push(normalizeRefcat(trimmed));
        continue;
      }
      // Si no, varias referencias separadas por espacios.
      for (const token of trimmed.split(/\s+/)) {
        if (token) out.push(normalizeRefcat(token));
      }
    }
  }
  return out;
}

/** Busca referencias dentro de un texto arbitrario (celdas de Excel, etc.). */
export function extractRefsFromText(text: string): string[] {
  const direct = normalizeRefcat(text);
  if (direct.refcat) return [direct.refcat];

  const found: string[] = [];
  const upper = text.toUpperCase();
  const re = /\b[0-9A-Z]{14}(?:[0-9A-Z]{6})?\b/g;
  for (const match of upper.matchAll(re)) {
    const n = normalizeRefcat(match[0]);
    if (n.refcat) found.push(n.refcat);
  }
  return found;
}

/** URL de la ficha de la parcela en la Sede Electrónica del Catastro. */
export function sedeUrl(refcat: string): string {
  return `https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCListaBienes.aspx?rc1=${refcat.slice(0, 7)}&rc2=${refcat.slice(7, 14)}`;
}
