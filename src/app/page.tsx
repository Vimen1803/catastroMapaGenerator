import type { Metadata } from "next";
import Image from "next/image";
import tableShot from "@/assets/help/1-descargar-kml.webp";
import mapsShot from "@/assets/help/5-resultado.webp";
import { RELEASE } from "@/lib/release";

export const metadata: Metadata = {
  title: "Visor catastral · Tus parcelas del Catastro en Google Maps",
  description:
    "Programa gratuito para Windows: busca parcelas por referencia catastral, míralas sobre el satélite y llévatelas a Google Maps o a Excel. Sin instalación.",
};

function DownloadButton({ className = "" }: { className?: string }) {
  return (
    <a
      href={RELEASE.url}
      className={`inline-flex items-center gap-3 rounded-md bg-accent px-6 py-3.5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden className="size-5 fill-none stroke-current stroke-2">
        <path d="M12 3v12m0 0-5-5m5 5 5-5M4 19h16" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Descargar para Windows
    </a>
  );
}

const FEATURES = [
  {
    title: "Busca por referencia catastral",
    text: "Pega una o muchas referencias, o sube tu Excel. La parcela aparece sobre el satélite con su superficie en hectáreas.",
  },
  {
    title: "Todos los datos, solos",
    text: "Con solo la referencia saca del Catastro el municipio, el código postal, el paraje, el polígono, la parcela y el cultivo. Puedes cambiar el nombre y elegir un color.",
  },
  {
    title: "Compártelo con un enlace",
    text: "Manda un enlace por WhatsApp: quien lo abra verá tus parcelas en el móvil y, al tocar una, Google Maps le lleva hasta ella. También puedes llevarlas a Google My Maps con un KML.",
  },
  {
    title: "Guárdalo en Excel",
    text: "Exporta la lista con superficies y coordenadas. La próxima vez, sube ese Excel y sigues donde lo dejaste.",
  },
];

const STEPS = [
  {
    title: "Descarga el programa",
    text: `Pulsa «Descargar para Windows». Es un único archivo de ${RELEASE.size}.`,
  },
  {
    title: "Ábrelo con doble clic",
    text: "No hay que instalar ni descomprimir nada: se abre al momento.",
  },
  {
    title: "Guárdalo donde quieras",
    text: "Puedes moverlo al escritorio o llevarlo en un pendrive. Funciona igual desde cualquier sitio.",
  },
];

export default function Landing() {
  return (
    <div className="flex min-h-full flex-col bg-white text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2.5 px-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" width={32} height={32} className="size-8" />
          <span className="text-base font-semibold tracking-tight">Visor catastral</span>
          <a
            href={RELEASE.url}
            className="ml-auto rounded-md border border-line px-3.5 py-1.5 text-sm font-medium hover:border-slate-400"
          >
            Descargar
          </a>
        </div>
      </header>

      <main className="flex-1">
        {/* Portada */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 md:grid-cols-[1fr_1.05fr] md:py-24">
          <div>
            <p className="text-sm font-semibold tracking-wide text-accent uppercase">
              Gratis · Windows · Sin instalación
            </p>
            <h1 className="mt-3 text-4xl leading-[1.1] font-bold tracking-tight text-balance md:text-5xl">
              Tus parcelas del Catastro, en Google Maps
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-2">
              Escribe la referencia catastral, mira la parcela sobre el satélite y llévatela al móvil
              para llegar hasta ella. Todas tus fincas en un mapa, con su nombre y su cultivo.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <DownloadButton />
              <span className="text-sm text-ink-2">
                Versión {RELEASE.version} · {RELEASE.size}
                <br />
                Windows 10 y 11 (64 bits)
              </span>
            </div>
          </div>

          <figure className="overflow-hidden rounded-lg border border-line shadow-[0_12px_40px_-12px_rgb(15_23_42/0.25)]">
            <Image
              src={mapsShot}
              alt="Parcelas La Vega, El Olivar, Huerto Viejo y Las Eras en Google My Maps"
              priority
              sizes="(min-width: 768px) 560px, 100vw"
              className="w-full"
            />
            <figcaption className="border-t border-line bg-canvas px-4 py-2.5 text-xs text-ink-2">
              Así se ven tus parcelas en Google My Maps, en el ordenador y en el móvil.
            </figcaption>
          </figure>
        </section>

        {/* Qué hace */}
        <section className="border-y border-line bg-canvas">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 className="text-2xl font-bold tracking-tight md:text-3xl">Qué puedes hacer</h2>
            <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-center">
              <dl className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
                {FEATURES.map((f) => (
                  <div key={f.title} className="border-l-2 border-accent pl-4">
                    <dt className="font-semibold">{f.title}</dt>
                    <dd className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{f.text}</dd>
                  </div>
                ))}
              </dl>
              <Image
                src={tableShot}
                alt="Tabla de parcelas con nombre, cultivo, superficie y los botones Descargar Excel y Descargar KML"
                sizes="(min-width: 1024px) 560px, 100vw"
                className="w-full max-w-3xl rounded-lg border border-line bg-white"
              />
            </div>
          </div>
        </section>

        {/* Cómo empezar */}
        <section className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-2xl font-bold tracking-tight md:text-3xl">Cómo empezar</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent font-mono text-sm font-semibold text-white">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-10 rounded-lg border border-amber-200 bg-amber-50 p-5 text-[15px] leading-relaxed">
            <p className="font-semibold text-amber-900">¿Sale «Windows protegió su PC»?</p>
            <p className="mt-1 text-amber-900/90">
              Es normal la primera vez, porque el programa no está firmado. Pulsa{" "}
              <strong>Más información</strong> y después <strong>Ejecutar de todas formas</strong>.
            </p>
          </div>

          <div className="mt-12 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
            <DownloadButton />
            <p className="text-sm text-ink-2">
              Necesita conexión a internet.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-canvas">
        <div className="mx-auto grid max-w-6xl gap-6 px-5 py-8 text-sm text-ink-2 md:grid-cols-[1fr_auto]">
          <div className="space-y-1.5">
            <p>
              Datos catastrales: ©{" "}
              <a
                href="https://www.sedecatastro.gob.es/"
                className="underline decoration-slate-300 underline-offset-2 hover:text-ink"
              >
                Dirección General del Catastro
              </a>
              .
            </p>
            <p>
              Imágenes de satélite: © Esri, Maxar, Earthstar Geographics. Mapa: ©{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                className="underline decoration-slate-300 underline-offset-2 hover:text-ink"
              >
                colaboradores de OpenStreetMap
              </a>
              .
            </p>
            <p className="text-xs text-slate-500">
              Visor catastral es una herramienta independiente, no un servicio oficial del Catastro.
              Google Maps y Google My Maps son marcas de Google LLC.
            </p>
          </div>
          <p className="md:self-end md:text-right">
            Desarrollado por <span className="font-semibold text-ink">Victor Menjón</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
