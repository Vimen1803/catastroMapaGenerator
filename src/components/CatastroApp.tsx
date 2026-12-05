"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useRef, useState } from "react";
import { buildExcel, downloadBlob, readRefsFromFile } from "@/lib/excel";
import { buildKml } from "@/lib/kml";
import { runQueue } from "@/lib/queue";
import { cleanRef, normalizeRefcat, parseRefList, sedeUrl } from "@/lib/refcat";
import type { CatastroErrorBody, ParcelData, ParcelResult } from "@/lib/types";
import type { FocusRequest } from "./ParcelMap";

const ParcelMap = dynamic(() => import("./ParcelMap"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-stone-200 text-sm text-stone-500">
      Cargando mapa…
    </div>
  ),
});

const CONCURRENCY = 4;
const EXAMPLE = "50900A00100001\n9872023VH5797S0001WX\n38023A00100001";

async function fetchParcel(refcat: string, signal: AbortSignal): Promise<ParcelData> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`/api/catastro?refcat=${encodeURIComponent(refcat)}`, { signal });
    const body = (await res.json().catch(() => null)) as ParcelData | CatastroErrorBody | null;
    if (res.ok && body && "feature" in body) return body;
    const message = (body && "error" in body && body.error) || `HTTP ${res.status}`;
    // Un reintento para fallos transitorios del servicio (5xx).
    if (res.status >= 500 && attempt === 0) {
      await new Promise((r) => setTimeout(r, 800));
      continue;
    }
    throw new Error(message);
  }
}

const fmtHa = (n: number) =>
  n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

export default function CatastroApp() {
  const [text, setText] = useState("");
  const [results, setResults] = useState<ParcelResult[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<FocusRequest>({ refcat: null, token: 0 });
  const [fitToken, setFitToken] = useState(0);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [running, setRunning] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const parcels = useMemo(
    () => results.flatMap((r) => (r.status === "ok" && r.data ? [r.data] : [])),
    [results],
  );
  const totalHa = useMemo(() => parcels.reduce((s, p) => s + p.areaHa, 0), [parcels]);
  const errorCount = results.filter((r) => r.status === "error").length;

  const patch = useCallback((id: string, update: Partial<ParcelResult>) => {
    setResults((prev) => prev.map((r) => (r.id === id ? { ...r, ...update } : r)));
  }, []);

  const query = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      const controller = new AbortController();
      abortRef.current = controller;
      setRunning(true);
      setProgress({ done: 0, total: ids.length });

      await runQueue(
        ids,
        async (id) => {
          patch(id, { status: "loading", error: undefined });
          try {
            const data = await fetchParcel(id, controller.signal);
            patch(id, { status: "ok", data, error: undefined });
          } catch (err) {
            const aborted = controller.signal.aborted;
            patch(id, {
              status: aborted ? "pending" : "error",
              error: aborted ? undefined : err instanceof Error ? err.message : String(err),
            });
          } finally {
            if (!controller.signal.aborted) {
              setProgress((p) => ({ ...p, done: p.done + 1 }));
            }
          }
        },
        { concurrency: CONCURRENCY, signal: controller.signal },
      );

      setRunning(false);
      abortRef.current = null;
      setFitToken((t) => t + 1);
    },
    [patch],
  );

  /** Añade referencias a la lista y lanza las nuevas o fallidas. */
  const addRefs = useCallback(
    (inputs: string[]) => {
      const normalized = inputs.map(normalizeRefcat);
      const existing = new Map(results.map((r) => [r.id, r]));
      const toAdd: ParcelResult[] = [];
      const toQuery: string[] = [];
      let duplicates = 0;

      for (const n of normalized) {
        const id = n.refcat ?? (cleanRef(n.input) || n.input);
        const prev = existing.get(id);
        if (prev) {
          if (n.refcat && prev.status === "error" && !toQuery.includes(id)) toQuery.push(id);
          else duplicates++;
          continue;
        }
        const row: ParcelResult = n.refcat
          ? { id, input: n.input, refcat: n.refcat, status: "pending" }
          : { id, input: n.input, refcat: id, status: "error", error: n.error };
        existing.set(id, row);
        toAdd.push(row);
        if (n.refcat) toQuery.push(id);
      }

      if (toAdd.length) setResults((prev) => [...prev, ...toAdd]);
      setNotice(
        duplicates ? `${duplicates} referencia(s) repetida(s) omitida(s)` : null,
      );
      void query(toQuery);
    },
    [results, query],
  );

  const onSubmit = () => {
    const refs = parseRefList(text).map((r) => r.input);
    if (!refs.length) return;
    addRefs(refs);
    setText("");
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const refs = await readRefsFromFile(file);
      if (!refs.length) {
        setNotice(`No se han encontrado referencias en ${file.name}`);
        return;
      }
      addRefs(refs);
    } catch (err) {
      setNotice(`No se pudo leer ${file.name}: ${err instanceof Error ? err.message : err}`);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const select = useCallback((refcat: string, fly = true) => {
    setSelected(refcat);
    if (fly) setFocus((f) => ({ refcat, token: f.token + 1 }));
  }, []);

  const onMapSelect = useCallback(
    (refcat: string) => {
      select(refcat, false);
      listRef.current
        ?.querySelector(`[data-id="${refcat}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    },
    [select],
  );

  const remove = (id: string) => {
    setResults((prev) => prev.filter((r) => r.id !== id));
    if (selected === id) setSelected(null);
  };

  const clearAll = () => {
    abortRef.current?.abort();
    setResults([]);
    setSelected(null);
    setProgress({ done: 0, total: 0 });
    setNotice(null);
  };

  const exportKml = () => {
    const kml = buildKml(parcels, "Parcelas catastrales");
    downloadBlob(
      new Blob([kml], { type: "application/vnd.google-earth.kml+xml" }),
      `parcelas_catastro_${stamp()}.kml`,
    );
  };

  const exportGeoJson = () => {
    const fc = { type: "FeatureCollection", features: parcels.map((p) => p.feature) };
    downloadBlob(
      new Blob([JSON.stringify(fc)], { type: "application/geo+json" }),
      `parcelas_catastro_${stamp()}.geojson`,
    );
  };

  const exportExcel = async () => {
    setExporting(true);
    try {
      downloadBlob(await buildExcel(results), `parcelas_catastro_${stamp()}.xlsx`);
    } finally {
      setExporting(false);
    }
  };

  const pct = progress.total ? (progress.done / progress.total) * 100 : 0;
  const hasData = parcels.length > 0;

  return (
    <div className="flex h-dvh flex-col bg-stone-100 text-stone-900">
      {/* Barra de herramientas */}
      <header className="relative z-[1000] flex h-14 shrink-0 items-center gap-3 border-b border-stone-300 bg-white px-4">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="grid size-7 place-items-center rounded bg-stone-900">
            <span className="size-3 rotate-12 border-2 border-amber-400" />
          </span>
          <div className="leading-tight">
            <h1 className="text-[15px] font-semibold tracking-tight">Visor catastral</h1>
            <p className="text-[11px] text-stone-500">Parcelas INSPIRE · KML · Excel</p>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {progress.total > 0 && (
            <span
              className="mr-2 font-mono text-xs tabular-nums text-stone-500"
              aria-live="polite"
            >
              {running ? "Consultando " : ""}
              {progress.done}/{progress.total}
            </span>
          )}
          <label className="mr-2 flex cursor-pointer select-none items-center gap-1.5 text-xs text-stone-600">
            <input
              type="checkbox"
              className="accent-stone-900"
              checked={showLabels}
              onChange={(e) => setShowLabels(e.target.checked)}
            />
            Etiquetas
          </label>
          <ToolbarButton onClick={exportKml} disabled={!hasData}>
            KML
          </ToolbarButton>
          <ToolbarButton onClick={exportExcel} disabled={!results.length || exporting}>
            {exporting ? "Generando…" : "Excel"}
          </ToolbarButton>
          <ToolbarButton onClick={exportGeoJson} disabled={!hasData}>
            GeoJSON
          </ToolbarButton>
        </div>

        {/* Progreso discreto */}
        <div className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
          <div
            className={`h-full bg-amber-500 transition-[width,opacity] duration-300 ${running ? "opacity-100" : "opacity-0"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Panel lateral */}
        <aside className="flex max-h-[45dvh] w-full shrink-0 flex-col border-b border-stone-300 bg-white md:max-h-none md:w-[380px] md:border-r md:border-b-0">
          <div className="space-y-2 border-b border-stone-200 p-4">
            <label htmlFor="refs" className="text-xs font-medium text-stone-600">
              Referencias catastrales
            </label>
            <textarea
              id="refs"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) onSubmit();
              }}
              rows={4}
              spellCheck={false}
              placeholder={"Una por línea, o separadas por comas\n" + EXAMPLE}
              className="block w-full resize-y rounded border border-stone-300 bg-stone-50 px-2.5 py-2 font-mono text-[13px] uppercase placeholder:normal-case placeholder:text-stone-400 focus:border-stone-900 focus:bg-white focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onSubmit}
                disabled={!text.trim()}
                className="rounded bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Consultar
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="rounded border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-100"
              >
                Importar…
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.csv,.txt"
                className="hidden"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
              {running ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="ml-auto text-sm text-red-700 hover:underline"
                >
                  Detener
                </button>
              ) : (
                !text &&
                !results.length && (
                  <button
                    type="button"
                    onClick={() => setText(EXAMPLE)}
                    className="ml-auto text-sm text-stone-500 hover:text-stone-900 hover:underline"
                  >
                    Ejemplo
                  </button>
                )
              )}
            </div>
            <p className="text-[11px] leading-snug text-stone-500">
              Admite referencias de 14 o 20 caracteres (se usa la parcela). Importa .xlsx, .csv o
              .txt. Ctrl+Enter para consultar.
            </p>
            {notice && <p className="text-xs text-amber-700">{notice}</p>}
          </div>

          {results.length > 0 && (
            <div className="flex items-baseline justify-between border-b border-stone-200 px-4 py-2 text-xs text-stone-600">
              <span>
                <b className="text-stone-900">{parcels.length}</b> parcelas ·{" "}
                <b className="font-mono text-stone-900 tabular-nums">{fmtHa(totalHa)}</b> ha
                {errorCount > 0 && <span className="text-red-700"> · {errorCount} con error</span>}
              </span>
              <button
                type="button"
                onClick={clearAll}
                className="text-stone-500 hover:text-red-700 hover:underline"
              >
                Vaciar
              </button>
            </div>
          )}

          <ul ref={listRef} className="min-h-0 flex-1 divide-y divide-stone-100 overflow-y-auto">
            {results.length === 0 && (
              <li className="px-4 py-10 text-center text-sm text-stone-400">
                Las parcelas consultadas aparecerán aquí.
              </li>
            )}
            {results.map((r) => (
              <ResultRow
                key={r.id}
                result={r}
                selected={r.id === selected}
                onSelect={() => r.status === "ok" && select(r.id)}
                onRetry={() => void query([r.id])}
                onRemove={() => remove(r.id)}
                canRetry={!running && r.status === "error" && !!normalizeRefcat(r.input).refcat}
              />
            ))}
          </ul>

          <footer className="border-t border-stone-200 px-4 py-2 text-[11px] text-stone-400">
            Datos: Dirección General del Catastro (WFS INSPIRE)
          </footer>
        </aside>

        {/* Mapa */}
        <main className="relative min-h-0 flex-1">
          <ParcelMap
            parcels={parcels}
            selected={selected}
            onSelect={onMapSelect}
            fitToken={fitToken}
            focus={focus}
            showLabels={showLabels}
          />
        </main>
      </div>
    </div>
  );
}

function ToolbarButton({
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className="rounded border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:border-stone-900 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-stone-300"
    >
      {children}
    </button>
  );
}

const DOT: Record<ParcelResult["status"], string> = {
  pending: "bg-stone-300",
  loading: "bg-amber-400 animate-pulse",
  ok: "bg-emerald-500",
  error: "bg-red-500",
};

function ResultRow({
  result: r,
  selected,
  onSelect,
  onRetry,
  onRemove,
  canRetry,
}: {
  result: ParcelResult;
  selected: boolean;
  onSelect: () => void;
  onRetry: () => void;
  onRemove: () => void;
  canRetry: boolean;
}) {
  return (
    <li
      data-id={r.id}
      className={`group flex items-start gap-2.5 px-4 py-2 ${
        selected ? "bg-amber-50" : r.status === "ok" ? "hover:bg-stone-50" : ""
      } ${r.status === "ok" ? "cursor-pointer" : ""}`}
      onClick={onSelect}
    >
      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${DOT[r.status]}`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-mono text-[13px] font-medium">{r.refcat}</span>
          {r.data && (
            <span className="shrink-0 font-mono text-xs tabular-nums text-stone-600">
              {fmtHa(r.data.areaHa)} ha
            </span>
          )}
        </div>
        {r.status === "error" && <p className="text-xs text-red-700">{r.error}</p>}
        {r.status === "loading" && <p className="text-xs text-stone-400">Consultando…</p>}
        {r.data && (
          <p className="text-[11px] text-stone-400">
            {r.data.labelPoint[1].toFixed(5)}, {r.data.labelPoint[0].toFixed(5)}
            {r.data.polygonCount > 1 && ` · ${r.data.polygonCount} recintos`}
            {r.data.holeCount > 0 &&
              ` · ${r.data.holeCount} ${r.data.holeCount === 1 ? "hueco" : "huecos"}`}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-xs opacity-60 group-hover:opacity-100">
        {canRetry && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRetry();
            }}
            className="text-stone-600 hover:underline"
          >
            Reintentar
          </button>
        )}
        {r.status === "ok" && (
          <a
            href={sedeUrl(r.refcat)}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-stone-500 hover:text-stone-900"
            title="Ficha en la Sede Electrónica del Catastro"
          >
            ↗
          </a>
        )}
        <button
          type="button"
          aria-label={`Quitar ${r.refcat}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="text-stone-400 hover:text-red-700"
        >
          ✕
        </button>
      </div>
    </li>
  );
}
