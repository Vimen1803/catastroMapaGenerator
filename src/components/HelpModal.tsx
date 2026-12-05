"use client";

import { useEffect, useRef } from "react";

interface Props {
  open: boolean;
  onClose: () => void;
}

const STEPS: { title: string; body: React.ReactNode }[] = [
  {
    title: "Descarga el KML",
    body: (
      <>
        Pulsa <b>Descargar KML</b> en el panel de parcelas. Se guardará el archivo{" "}
        <code className="font-mono text-[12px]">parcelas_catastro.kml</code>.
      </>
    ),
  },
  {
    title: "Abre Google My Maps",
    body: (
      <>
        Entra en{" "}
        <a
          href="https://www.google.com/maps/d/"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-accent underline decoration-green-700/30 hover:decoration-green-700"
        >
          google.com/mymaps
        </a>{" "}
        con tu cuenta de Google y pulsa <b>Crear un mapa nuevo</b>.
      </>
    ),
  },
  {
    title: "Importa el archivo",
    body: (
      <>
        En la capa vacía del panel izquierdo pulsa <b>Importar</b> y sube el KML. Se crean las capas{" "}
        <i>Polígonos de Parcelas</i> y <i>Etiquetas de Parcelas</i>.
      </>
    ),
  },
  {
    title: "Muestra los nombres encima de cada parcela",
    body: (
      <>
        En la capa <i>Etiquetas de Parcelas</i> abre el estilo (icono del rodillo o{" "}
        <b>Estilo uniforme</b>) y en <b>Establecer etiquetas</b> elige <b>Nombre</b>.
      </>
    ),
  },
  {
    title: "Consúltalo en el móvil",
    body: (
      <>
        Ponle un título al mapa. En la app de Google Maps lo encontrarás en{" "}
        <b>Guardados → Mapas</b>.
      </>
    ),
  },
];

export default function HelpModal({ open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        // Clic en el fondo (fuera de la caja) cierra el modal.
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="help-title"
      className="m-auto w-[min(560px,calc(100vw-32px))] rounded-md border border-line bg-white p-0 text-ink backdrop:bg-slate-900/40"
    >
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 id="help-title" className="text-base font-semibold tracking-tight">
            Cómo subir las parcelas a Google Maps
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">
            Se hace con Google My Maps, que muestra tus capas en Google Maps.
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

      <ol className="space-y-3.5 px-5 py-4">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-3">
            <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full border border-accent font-mono text-[11px] font-medium text-accent">
              {i + 1}
            </span>
            <div className="text-[13px] leading-relaxed text-ink-2">
              <p className="font-medium text-ink">{step.title}</p>
              <p>{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex justify-end border-t border-line px-5 py-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover"
        >
          Entendido
        </button>
      </div>
    </dialog>
  );
}
