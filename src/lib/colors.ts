/** Paleta de colores para polígonos, legible sobre satélite y mapa base. */
export const PARCEL_COLORS = [
  "#FACC15", // amarillo
  "#15803D", // verde bosque
  "#2563EB", // azul
  "#DC2626", // carmesí
  "#EA580C", // naranja
  "#9333EA", // violeta
  "#0891B2", // cian
  "#FFFFFF", // blanco
] as const;

export const DEFAULT_COLOR = PARCEL_COLORS[0];

const NAMED: Record<string, string> = {
  amarillo: "#FACC15",
  verde: "#15803D",
  azul: "#2563EB",
  rojo: "#DC2626",
  naranja: "#EA580C",
  violeta: "#9333EA",
  morado: "#9333EA",
  cian: "#0891B2",
  blanco: "#FFFFFF",
};

/** Acepta #RGB, #RRGGBB, RRGGBB, AARRGGBB (Excel) o un nombre en español. */
export function normalizeColor(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (NAMED[v]) return NAMED[v];
  const hex = v.replace(/^#/, "");
  if (/^[0-9a-f]{3}$/.test(hex)) {
    return `#${hex
      .split("")
      .map((c) => c + c)
      .join("")}`.toUpperCase();
  }
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`.toUpperCase();
  if (/^[0-9a-f]{8}$/.test(hex)) return `#${hex.slice(2)}`.toUpperCase();
  return null;
}

/** #RRGGBB → aabbggrr (formato de color de KML). */
export function kmlColor(hex: string, alpha: number): string {
  const h = (normalizeColor(hex) ?? DEFAULT_COLOR).slice(1);
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${a}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toLowerCase();
}
