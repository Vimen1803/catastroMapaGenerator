"use client";

import type { ConnectionState } from "@/lib/connection";

interface Props {
  state: ConnectionState;
  countdown: number;
  checking: boolean;
  /** Parcelas que se volverán a consultar al recuperar la conexión. */
  pending: number;
  onRetry: () => void;
}

const consultas = (n: number) => `${n} ${n === 1 ? "consulta" : "consultas"}`;

/** Franja bajo la cabecera cuando se pierde (o se recupera) internet. */
export default function ConnectionBanner({ state, countdown, checking, pending, onRetry }: Props) {
  if (state === "online") return null;

  if (state === "restored") {
    return (
      <div
        role="status"
        className="flex shrink-0 items-center gap-2.5 border-b border-green-200 bg-green-50 px-4 py-2 text-[13px] text-green-900"
      >
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-accent" />
        <span>
          <b className="font-semibold">Conexión recuperada.</b>{" "}
          {pending ? `Reanudando ${consultas(pending)}…` : "Ya puedes seguir trabajando."}
        </span>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-amber-300 bg-amber-50 px-4 py-2 text-[13px] text-amber-950"
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="size-[18px] shrink-0 text-amber-600"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M2 8.8a15 15 0 0 1 4.2-2.7M10.7 5.1A15 15 0 0 1 22 8.8M5 12.9a10 10 0 0 1 5.2-2.8M16.9 11.1A10 10 0 0 1 19 12.9M12 20h.01" />
      </svg>
      <p className="min-w-0 flex-1 leading-snug">
        <b className="font-semibold">Sin conexión a internet.</b> No se pueden consultar parcelas
        ni cargar el mapa; la tabla se conserva
        {pending ? ` y ${consultas(pending)} se reanudarán al volver la conexión` : ""}.
      </p>
      <span className="font-mono text-[12px] text-amber-800 tabular-nums" aria-live="polite">
        {checking ? "Comprobando…" : `Reintento en ${countdown} s`}
      </span>
      <button
        type="button"
        onClick={onRetry}
        disabled={checking}
        className="shrink-0 rounded border border-amber-400 bg-white px-2.5 py-1 text-[13px] font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-50"
      >
        Reintentar ahora
      </button>
    </div>
  );
}
