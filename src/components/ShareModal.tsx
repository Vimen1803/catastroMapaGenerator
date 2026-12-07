"use client";

import { useEffect, useRef, useState } from "react";
import { displayName } from "@/lib/kml";
import { shareUrl } from "@/lib/share";
import type { LoadedParcel } from "@/lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  parcels: LoadedParcel[];
  /** Parcela (id) que el enlace abre marcada y con zoom, p. ej. al compartir desde su ficha. */
  initialFocus?: string | null;
}

/** Copia al portapapeles; si el navegador no deja, selecciona y usa execCommand. */
async function copy(text: string, input: HTMLInputElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (!input) return false;
    input.select();
    return document.execCommand("copy");
  }
}

/**
 * «Compartir mapa»: un enlace a la web con las parcelas cargadas, para
 * mandárselo a quien tenga que ir (por WhatsApp, correo…). Quien lo abre ve
 * las parcelas en el móvil y, al tocar una, el botón «Cómo llegar».
 */
export default function ShareModal({ open, onClose, parcels, initialFocus = null }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  // Se monta de nuevo en cada apertura (key): toma la parcela con la que se abre.
  const [focusId, setFocusId] = useState(initialFocus ?? "");
  const focused = parcels.find((p) => p.id === focusId) ?? null;
  const focusRef = focused?.data.refcat ?? null;
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState<"ok" | "error" | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let stale = false;
    void shareUrl(title, parcels, focusRef).then((u) => {
      if (!stale) {
        setUrl(u);
        setCopied(null);
      }
    });
    return () => {
      stale = true;
    };
  }, [open, title, parcels, focusRef]);

  const message = focused
    ? `${displayName(focused)}. Abre el enlace y pulsa «Cómo llegar» para ir: ${url}`
    : `${title || "Mapa de parcelas"}. Toca una parcela para ver cómo llegar: ${url}`;
  const n = parcels.length;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="share-title"
      className="m-auto w-[min(520px,calc(100vw-32px))] rounded-md border border-line bg-white p-0 text-ink backdrop:bg-slate-900/40"
    >
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 id="share-title" className="text-base font-semibold tracking-tight">
            Compartir mapa
          </h2>
          <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">
            Manda este enlace a quien tenga que ir. Verá{" "}
            {n === 1 ? "la parcela" : `las ${n} parcelas`} en el móvil sobre el satélite y, al tocar
            una, el botón <b>Cómo llegar</b>, que abre la ruta en Google Maps. No necesita cuenta ni
            instalar nada.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="-mt-1 -mr-1 px-1.5 text-xl leading-none text-slate-400 hover:text-ink"
        >
          ×
        </button>
      </div>

      <div className="space-y-4 px-5 py-4">
        <label className="block">
          <span className="text-[13px] font-medium">Título del mapa (opcional)</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
            placeholder="Por ejemplo: Fincas de Juan"
            className="mt-1 w-full rounded border border-line bg-canvas px-2.5 py-1.5 text-sm focus:border-accent focus:bg-white focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-[13px] font-medium">Abrir con una parcela marcada</span>
          <select
            value={focused ? focusId : ""}
            onChange={(e) => setFocusId(e.target.value)}
            className="mt-1 w-full rounded border border-line bg-canvas px-2 py-1.5 text-sm focus:border-accent focus:bg-white focus:outline-none"
          >
            <option value="">Ninguna: se ven todas las parcelas</option>
            {parcels.map((p) => (
              <option key={p.id} value={p.id}>
                {displayName(p)}
              </option>
            ))}
          </select>
          {focused && (
            <span className="mt-1 block text-xs text-ink-2">
              El mapa se abrirá con el zoom en esta parcela y su ficha abierta, con el botón{" "}
              <b>Cómo llegar</b>. Las demás parcelas también se verán.
            </span>
          )}
        </label>

        <div>
          <span className="text-[13px] font-medium">Enlace</span>
          <div className="mt-1 flex gap-2">
            <input
              ref={inputRef}
              readOnly
              value={url}
              aria-label="Enlace del mapa"
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded border border-line bg-canvas px-2.5 py-1.5 font-mono text-[12px] text-ink-2"
            />
            <button
              type="button"
              disabled={!url}
              onClick={async () => setCopied((await copy(url, inputRef.current)) ? "ok" : "error")}
              className="shrink-0 rounded bg-accent px-3 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-40"
            >
              {copied === "ok" ? "Copiado ✓" : "Copiar"}
            </button>
          </div>
          {copied === "error" && (
            <p className="mt-1 text-xs text-red-700">
              No se ha podido copiar: selecciona el enlace y pulsa Ctrl+C.
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!url}
            className="rounded border border-line px-3 py-1.5 text-sm font-medium hover:border-slate-400 aria-disabled:pointer-events-none aria-disabled:opacity-40"
          >
            Enviar por WhatsApp
          </a>
          <a
            href={`mailto:?subject=${encodeURIComponent(title || "Mapa de parcelas")}&body=${encodeURIComponent(message)}`}
            aria-disabled={!url}
            className="rounded border border-line px-3 py-1.5 text-sm font-medium hover:border-slate-400 aria-disabled:pointer-events-none aria-disabled:opacity-40"
          >
            Enviar por correo
          </a>
          <a
            href={url || undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!url}
            className="rounded border border-line px-3 py-1.5 text-sm font-medium hover:border-slate-400 aria-disabled:pointer-events-none aria-disabled:opacity-40"
          >
            Ver el mapa
          </a>
        </div>

        <p className="text-xs leading-relaxed text-slate-500">
          El enlace lleva las referencias catastrales, los nombres y los colores (no el cultivo ni
          las notas). No se guarda en ningún servidor: quien tenga el enlace puede ver el mapa. Si
          cambias las parcelas, manda un enlace nuevo.
        </p>
      </div>
    </dialog>
  );
}
