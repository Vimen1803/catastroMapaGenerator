"use client";

import Image, { type StaticImageData } from "next/image";
import { useEffect, useRef } from "react";
import imgDescargar from "@/assets/help/1-descargar-kml.webp";
import imgCrearMapa from "@/assets/help/2-crear-mapa.webp";
import imgAvisoDrive from "@/assets/help/2-aviso-drive.webp";
import imgImportar from "@/assets/help/3-importar.webp";
import imgSubir from "@/assets/help/3-subir.webp";
import imgEtiquetas from "@/assets/help/4-etiquetas.webp";
import imgResultado from "@/assets/help/5-resultado.webp";

interface Props {
  open: boolean;
  onClose: () => void;
}

interface Shot {
  src: StaticImageData;
  alt: string;
}

interface Step {
  title: string;
  body: React.ReactNode;
  shots: Shot[];
}

const LINK =
  "font-medium text-accent underline decoration-green-700/30 hover:decoration-green-700";

const STEPS: Step[] = [
  {
    title: "Descarga el KML",
    body: (
      <>
        Pulsa <b>Descargar KML</b> debajo de la tabla de parcelas. Se guardará
        el archivo{" "}
        <code className="font-mono text-[12px]">parcelas_catastro.kml</code> en
        tu carpeta de descargas.
      </>
    ),
    shots: [
      {
        src: imgDescargar,
        alt: "Botón Descargar KML bajo la tabla de parcelas",
      },
    ],
  },
  {
    title: "Crea un mapa en Google My Maps",
    body: (
      <>
        Entra en{" "}
        <a
          href="https://www.google.com/maps/d/"
          target="_blank"
          rel="noreferrer"
          className={LINK}
        >
          google.com/mymaps
        </a>{" "}
        con tu cuenta de Google y pulsa el botón rojo de abajo a la derecha (
        <b>Crear un mapa nuevo</b>). Si aparece un aviso de Google Drive, pulsa{" "}
        <b>Create</b>.
      </>
    ),
    shots: [
      {
        src: imgCrearMapa,
        alt: "Portada de Google My Maps con el botón rojo de crear mapa",
      },
      { src: imgAvisoDrive, alt: "Aviso de Google Drive con el botón Create" },
    ],
  },
  {
    title: "Importa el archivo",
    body: (
      <>
        En el panel de la izquierda pulsa <b>Importar</b>, luego <b>Examinar</b>{" "}
        y elige{" "}
        <code className="font-mono text-[12px]">parcelas_catastro.kml</code>.
        Aparecerán tus parcelas con sus colores en dos capas:{" "}
        <i>Ubicaciones de Parcelas</i> (un pin en el centro de cada una) y{" "}
        <i>Polígonos de Parcelas</i> (los recintos). Deja la de los pines
        arriba: así, al tocar un pin se abre el pin y no la parcela. Cada pin
        está dentro de un círculo sin relleno: si el dedo cae un poco al lado
        del pin, no se abre nada y basta con volver a tocar.
      </>
    ),
    shots: [
      { src: imgImportar, alt: "Enlace Importar en la capa vacía del mapa" },
      { src: imgSubir, alt: "Ventana de importación con el botón Examinar" },
    ],
  },
  {
    title: "Muestra el nombre encima de cada parcela",
    body: (
      <>
        En la capa <i>Polígonos de Parcelas</i> pulsa{" "}
        <b>Estilos individuales</b> y, en <b>Establecer etiquetas</b>, elige{" "}
        <b>nombre</b>. Deja marcada la capa <i>Ubicaciones de Parcelas</i>: sus
        pines son los que te llevan hasta cada parcela.
      </>
    ),
    shots: [
      {
        src: imgEtiquetas,
        alt: "Menú Establecer etiquetas con la opción nombre marcada",
      },
    ],
  },
  {
    title: "Listo: consúltalo también en el móvil",
    body: (
      <>
        Ponle un título al mapa pulsando en <i>Mapa sin nombre</i>. Se guarda
        solo. En la app de Google Maps del móvil lo encontrarás en{" "}
        <b>Guardados → Mapas</b>. Para ir a una parcela, toca su <b>pin</b> (no
        el recinto) y pulsa <b>Cómo llegar</b>: Google Maps traza la ruta con el
        GPS. Si tocas el recinto, su ficha te recuerda que vayas al pin. El
        enlace de su descripción abre la parcela como un lugar de Google Maps,
        con <b>Cómo llegar</b>, <b>Guardar</b> y <b>Compartir</b>. En{" "}
        <b>Más información</b> tienes todos sus datos.
      </>
    ),
    shots: [
      {
        src: imgResultado,
        alt: "Parcelas importadas en My Maps con su nombre encima y un pin dentro de un círculo en el centro de cada una",
      },
    ],
  },
];

/** Las capturas estrechas (menús) se muestran a su tamaño; las anchas ocupan la columna. */
function Shots({ shots }: { shots: Shot[] }) {
  return (
    <div className="mt-2 flex flex-wrap items-start gap-2">
      {shots.map(({ src, alt }) => {
        const narrow = src.width < 420;
        return (
          <Image
            key={src.src}
            src={src}
            alt={alt}
            sizes={narrow ? `${src.width}px` : "(max-width: 700px) 90vw, 600px"}
            className={`h-auto rounded border border-line bg-canvas ${
              narrow ? "w-auto max-w-[min(100%,260px)]" : "w-full"
            } ${shots.length > 1 && !narrow ? "sm:min-w-0 sm:flex-1" : ""}`}
          />
        );
      })}
    </div>
  );
}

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
      className="m-auto max-h-[calc(100dvh-32px)] w-[min(680px,calc(100vw-32px))] flex-col rounded-md border border-line bg-white p-0 text-ink backdrop:bg-slate-900/40 open:flex"
    >
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2
            id="help-title"
            className="text-base font-semibold tracking-tight"
          >
            Cómo subir las parcelas a Google Maps
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">
            Se hace una sola vez con Google My Maps (gratis). Después verás tus
            parcelas en Google Maps, también en el móvil.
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

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <p className="rounded border border-green-200 bg-green-50 px-3.5 py-2.5 text-[13px] leading-relaxed text-green-900">
          <b>¿Solo quieres mandárselas a alguien?</b> Pulsa{" "}
          <b>Compartir mapa</b>, debajo de la tabla: te da un enlace para enviar
          por WhatsApp. Quien lo abra verá las parcelas en el móvil y, al tocar
          cualquiera, un botón <b>Cómo llegar</b> que abre la ruta en Google
          Maps. No necesita cuenta ni hacer estos pasos.
        </p>
        <ol className="mt-6 space-y-6">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-accent font-mono text-[12px] font-semibold text-white">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1 text-[13px] leading-relaxed text-ink-2">
                <p className="text-[14px] font-medium text-ink">{step.title}</p>
                <p className="mt-0.5">{step.body}</p>
                <Shots shots={step.shots} />
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="flex shrink-0 justify-end border-t border-line px-5 py-3">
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
