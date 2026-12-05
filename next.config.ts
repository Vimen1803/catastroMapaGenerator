import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

/**
 * La web pública (Vercel) es solo la landing de descarga. El visor (`/visor`)
 * existe únicamente en la app de escritorio: su página usa la extensión
 * `.desktop.tsx` y solo se compila con DESKTOP_BUILD=1 o en `next dev`.
 *
 * DESKTOP_BUILD=1 exporta el sitio como archivos estáticos en `out/`, que Tauri
 * empaqueta dentro del .exe (no hay servidor: el visor consulta al Catastro
 * directamente). La exportación estática no admite Cache Components ni
 * Partial Prefetching ni el optimizador de imágenes.
 */
export default function config(phase: string): NextConfig {
  const desktop = process.env.DESKTOP_BUILD === "1";
  const withVisor = desktop || phase === PHASE_DEVELOPMENT_SERVER;

  return {
    cacheComponents: !desktop,
    partialPrefetching: !desktop,
    pageExtensions: withVisor ? ["desktop.tsx", "desktop.ts", "tsx", "ts"] : ["tsx", "ts"],
    ...(desktop && {
      output: "export",
      trailingSlash: true,
      images: { unoptimized: true },
    }),
    turbopack: {
      rules: {
        "*.css": {
          loaders: ["@tailwindcss/turbopack"],
          as: "*.css",
        },
      },
    },
  };
}
