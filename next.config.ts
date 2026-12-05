import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

/**
 * La web pública (Vercel) es solo la landing de descarga. El visor (`/visor`) y
 * el proxy al Catastro (`/api/catastro`) existen únicamente en la app de
 * escritorio: sus archivos usan la extensión `.desktop.tsx` / `.desktop.ts` y
 * solo se compilan con DESKTOP_BUILD=1 o en `next dev`.
 *
 * DESKTOP_BUILD=1 genera además el servidor autónomo (.next/standalone) sin
 * optimizador de imágenes, para no depender del binario nativo de sharp dentro
 * del ejecutable portable.
 */
export default function config(phase: string): NextConfig {
  const desktop = process.env.DESKTOP_BUILD === "1";
  const withVisor = desktop || phase === PHASE_DEVELOPMENT_SERVER;

  return {
    cacheComponents: true,
    partialPrefetching: true,
    pageExtensions: withVisor ? ["desktop.tsx", "desktop.ts", "tsx", "ts"] : ["tsx", "ts"],
    ...(desktop && {
      output: "standalone",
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
