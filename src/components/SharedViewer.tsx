"use client";

import dynamic from "next/dynamic";

/** Leaflet lee `window` al importarse: el mapa compartido solo se pinta en el navegador. */
const SharedMap = dynamic(() => import("./SharedMap"), {
  ssr: false,
  loading: () => (
    <div className="grid h-dvh place-items-center bg-canvas text-sm text-ink-2">Cargando mapa…</div>
  ),
});

export default function SharedViewer() {
  return <SharedMap />;
}
