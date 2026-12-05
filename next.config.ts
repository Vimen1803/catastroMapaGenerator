import type { NextConfig } from "next";

/**
 * DESKTOP_BUILD=1 genera la versión para la app de escritorio (Electron):
 * servidor autónomo en .next/standalone y sin optimizador de imágenes (evita
 * depender del binario nativo de sharp dentro del ejecutable portable).
 */
const desktop = process.env.DESKTOP_BUILD === "1";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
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

export default nextConfig;
