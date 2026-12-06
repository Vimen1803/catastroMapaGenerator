"use client";

import { useEffect } from "react";
import { revealInFolder } from "@/lib/desktop";

/** Resultado de una descarga: archivo guardado (con su ruta, en escritorio) o fallo. */
export type Download =
  { ok: true; name: string; path: string | null; key: number } | { ok: false; key: number };

/** Tiempo que el aviso sigue visible. */
const VISIBLE_MS = 12_000;

/** «C:\Users\x\Downloads\a.kml» → { name: "a.kml", folder: "Descargas" }. */
export function splitPath(path: string) {
  const parts = path.split(/[\\/]/);
  const name = parts.pop() ?? path;
  const folder = parts.pop() ?? "";
  return { name, folder: folder === "Downloads" ? "Descargas" : folder };
}

/** Aviso tras descargar el KML o el Excel, con el botón para abrir la carpeta. */
export default function DownloadToast({
  download,
  onClose,
}: {
  download: Download | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!download) return;
    const t = setTimeout(onClose, VISIBLE_MS);
    return () => clearTimeout(t);
  }, [download, onClose]);

  if (!download) return null;
  const folder = download.ok && download.path ? splitPath(download.path).folder : "";

  return (
    <div
      role="status"
      className={`flex items-center gap-2 border-t px-3 py-2 text-xs ${
        download.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-red-200 bg-red-50 text-red-800"
      }`}
    >
      <span aria-hidden className="text-sm leading-none">
        {download.ok ? "✓" : "!"}
      </span>
      <span className="min-w-0 flex-1 truncate">
        {download.ok ? (
          <>
            Descargado <b className="font-semibold">{download.name}</b>
            {folder && <> en {folder}</>}
          </>
        ) : (
          "No se pudo guardar el archivo. Vuelve a intentarlo."
        )}
      </span>
      {download.ok && download.path && (
        <button
          type="button"
          onClick={() => void revealInFolder(download.path!)}
          className="shrink-0 rounded border border-emerald-300 bg-white px-2 py-0.5 font-medium hover:border-emerald-500"
        >
          Mostrar en la carpeta
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar aviso"
        className="shrink-0 px-1 text-base leading-none opacity-60 hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
}
