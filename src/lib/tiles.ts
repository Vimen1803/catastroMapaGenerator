/** Capas base del mapa (visor y mapa compartido). */

export type BaseLayer = "satellite" | "map";

export const BASE_LAYERS: Record<BaseLayer, { label: string; url: string; attribution: string }> = {
  satellite: {
    label: "Satélite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Imágenes © Esri, Maxar, Earthstar Geographics",
  },
  map: {
    label: "Mapa",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
};
