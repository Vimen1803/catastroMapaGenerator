/**
 * App de escritorio publicada en GitHub Releases. El ejecutable se sube siempre
 * con el mismo nombre (VisorCatastral.exe), así que el enlace `latest/download`
 * apunta a la última versión; al publicar otra, actualiza solo versión y tamaño.
 */
export const RELEASE = {
  version: "1.2.0",
  size: "4,5 MB",
  url: "https://github.com/Vimen1803/catastroMapaGenerator/releases/latest/download/VisorCatastral.exe",
} as const;
