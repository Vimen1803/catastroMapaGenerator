"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getParcel } from "@/lib/catastro";
import { DEFAULT_COLOR } from "@/lib/colors";
import { NetworkError, useConnection } from "@/lib/connection";
import { guardDesktopClose, isDesktop, onDesktopDownload } from "@/lib/desktop";
import { buildExcel, downloadBlob, readImportFile } from "@/lib/excel";
import { CatastroServiceError } from "@/lib/gml";
import { autoCrop, autoName, getParcelInfo, getPostalCode } from "@/lib/parcelInfo";
import { buildKml } from "@/lib/kml";
import { runQueue } from "@/lib/queue";
import { cleanRef, normalizeRefcat, parseRefList } from "@/lib/refcat";
import type {
  ImportRow,
  LoadedParcel,
  ParcelData,
  ParcelInfo,
  ParcelMeta,
  ParcelResult,
} from "@/lib/types";
import type { FocusRequest } from "./ParcelMap";
import ConnectionBanner from "./ConnectionBanner";
import DownloadToast, { type Download, splitPath } from "./DownloadToast";
import HelpModal from "./HelpModal";
import ParcelTable, { fmtHa } from "./ParcelTable";
import ShareModal from "./ShareModal";

const ParcelMap = dynamic(() => import("./ParcelMap"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-slate-100 text-sm text-ink-2">
      Cargando mapa…
    </div>
  ),
});

const CONCURRENCY = 4;
const EXAMPLE = "50900A00100001, 9872023VH5797S0001WX, 38023A00100001";

/** Consulta directa al WFS del Catastro, con un reintento para fallos transitorios. */
async function fetchParcel(refcat: string, signal: AbortSignal): Promise<ParcelData> {
  const ref = normalizeRefcat(refcat);
  if (!ref.refcat) throw new Error(ref.error ?? "Referencia no válida");
  for (let attempt = 0; ; attempt++) {
    try {
      return await getParcel(ref.refcat, signal);
    } catch (err) {
      if (signal.aborted) throw err;
      const status = err instanceof CatastroServiceError ? err.status : 500;
      if (status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      // 504: no se pudo llegar al Catastro (sin red o tiempo agotado).
      if (status === 504) throw new NetworkError(err instanceof Error ? err.message : undefined);
      throw err;
    }
  }
}

/**
 * Datos descriptivos (municipio, paraje, cultivos, código postal…). Son
 * complementarios: si fallan, la parcela se carga igual sin ellos.
 */
async function fetchInfo(
  pending: Promise<ParcelInfo | null>,
  data: ParcelData,
  signal: AbortSignal,
): Promise<ParcelInfo | null> {
  const info = await pending;
  if (!info || info.postalCode) return info;
  // Las rústicas no traen código postal: el de la dirección más cercana.
  const postalCode = await getPostalCode(data.labelPoint, signal).catch(() => null);
  return postalCode ? { ...info, postalCode, postalCodeApprox: true } : info;
}

/** Rellena solo los metadatos vacíos con los importados. */
function mergeMeta(row: ParcelResult, incoming: ImportRow): ParcelResult {
  return {
    ...row,
    name: row.name || incoming.name || "",
    crop: row.crop || incoming.crop || "",
    notes: row.notes || incoming.notes || "",
    color: incoming.color && row.color === DEFAULT_COLOR ? incoming.color : row.color,
  };
}

export default function CatastroApp() {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<ParcelResult[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<FocusRequest>({ id: null, token: 0 });
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [download, setDownload] = useState<Download | null>(null);
  const closeDownload = useCallback(() => setDownload(null), []);
  const [helpOpen, setHelpOpen] = useState(false);
  /** «Compartir mapa»: abierto o no, y la parcela que el enlace abre marcada. */
  const [share, setShare] = useState<{ open: boolean; focus: string | null; key: number }>({
    open: false,
    focus: null,
    key: 0,
  });
  const openShare = useCallback(
    (focus: string | null) => setShare((s) => ({ open: true, focus, key: s.key + 1 })),
    [],
  );
  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const connection = useConnection();
  const { report: reportNetwork, reconnects } = connection;

  const parcels = useMemo<LoadedParcel[]>(
    () =>
      rows.flatMap((r) =>
        r.status === "ok" && r.data
          ? [
              {
                id: r.id,
                data: r.data,
                info: r.info,
                name: r.name,
                crop: r.crop,
                notes: r.notes,
                color: r.color,
              },
            ]
          : [],
      ),
    [rows],
  );

  // Aviso al cerrar la pestaña con trabajo sin exportar.
  useEffect(() => {
    if (!rows.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [rows.length]);

  const patch = useCallback((id: string, update: Partial<ParcelResult>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...update } : r)));
  }, []);

  /** Selecciona una parcela y vuela hasta ella (clic en fila o carga automática). */
  const selectRow = useCallback((id: string) => {
    setSelected(id);
    setFocus((f) => ({ id, token: f.token + 1 }));
  }, []);

  const query = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      const controller = new AbortController();
      abortRef.current = controller;
      setRunning(true);
      setProgress({ done: 0, total: ids.length });

      // Vuelo automático a la primera parcela del lote (en orden de lista) en cuanto
      // se carga, sin esperar al resto. Si la primera falla, se pasa a la siguiente.
      const outcome = new Map<string, "ok" | "error">();
      let focused = false;
      const focusFirstLoaded = () => {
        if (focused) return;
        for (const id of ids) {
          const o = outcome.get(id);
          if (o === undefined) return; // aún sin respuesta: esperar
          if (o === "ok") {
            focused = true;
            selectRow(id);
            return;
          }
        }
      };

      await runQueue(
        ids,
        async (id) => {
          patch(id, { status: "loading", error: undefined, network: false });
          try {
            const ref = normalizeRefcat(id).refcat;
            // En paralelo a la geometría: datos descriptivos del Catastro.
            const pendingInfo = ref
              ? getParcelInfo(ref, controller.signal).catch(() => null)
              : Promise.resolve(null);
            const data = await fetchParcel(id, controller.signal);
            const info = await fetchInfo(pendingInfo, data, controller.signal);
            if (controller.signal.aborted) throw new DOMException("Cancelado", "AbortError");
            // Nombre y cultivo automáticos, sin pisar lo que ya haya escrito o importado.
            setRows((prev) =>
              prev.map((r) =>
                r.id === id
                  ? {
                      ...r,
                      status: "ok",
                      data,
                      info,
                      error: undefined,
                      name: r.name || autoName(info),
                      crop: r.crop || autoCrop(info),
                    }
                  : r,
              ),
            );
            outcome.set(id, "ok");
          } catch (err) {
            const aborted = controller.signal.aborted;
            const network = !aborted && err instanceof NetworkError;
            if (network) reportNetwork();
            outcome.set(id, "error");
            patch(id, {
              status: aborted ? "pending" : "error",
              error: aborted ? undefined : err instanceof Error ? err.message : String(err),
              network,
            });
          } finally {
            if (!controller.signal.aborted) {
              setProgress((p) => ({ ...p, done: p.done + 1 }));
              focusFirstLoaded();
            }
          }
        },
        { concurrency: CONCURRENCY, signal: controller.signal },
      );

      setRunning(false);
      abortRef.current = null;
    },
    [patch, selectRow, reportNetwork],
  );

  // Al volver internet se repiten solas las consultas que fallaron por la conexión.
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  useEffect(() => {
    if (!reconnects) return;
    const ids = rowsRef.current.filter((r) => r.status === "error" && r.network).map((r) => r.id);
    void query(ids);
  }, [reconnects, query]);
  const networkPending = rows.filter((r) => r.status === "error" && r.network).length;

  // App de escritorio: cerrar la ventana no dispara beforeunload; se pregunta aparte.
  useEffect(() => guardDesktopClose(() => rowsRef.current.length > 0), []);

  // Escritorio: el aviso de «Descargado» espera a que el archivo esté guardado.
  useEffect(
    () =>
      onDesktopDownload((path) =>
        setDownload(
          path
            ? { ok: true, name: splitPath(path).name, path, key: Date.now() }
            : { ok: false, key: Date.now() },
        ),
      ),
    [],
  );

  /** Descarga un archivo; en el navegador el aviso sale al momento (sin ruta). */
  const save = (blob: Blob, filename: string) => {
    downloadBlob(blob, filename);
    if (!isDesktop()) setDownload({ ok: true, name: filename, path: null, key: Date.now() });
  };

  /** Suma filas a la tabla activa sin duplicar y lanza las consultas nuevas. */
  const addRows = useCallback(
    (incoming: ImportRow[], source: string) => {
      const byId = new Map(rows.map((r) => [r.id, r]));
      const added: ParcelResult[] = [];
      const toQuery: string[] = [];
      let duplicates = 0;
      let invalid = 0;

      for (const item of incoming) {
        const n = normalizeRefcat(item.ref);
        const id = n.refcat ?? (cleanRef(n.input) || n.input);
        const existing = byId.get(id);
        if (existing) {
          byId.set(id, mergeMeta(existing, item));
          if (n.refcat && existing.status === "error" && !toQuery.includes(id)) toQuery.push(id);
          else duplicates++;
          continue;
        }
        const row: ParcelResult = {
          id,
          input: n.input,
          refcat: n.refcat ?? id,
          status: n.refcat ? "pending" : "error",
          error: n.refcat ? undefined : n.error,
          name: item.name ?? "",
          crop: item.crop ?? "",
          notes: item.notes ?? "",
          color: item.color ?? DEFAULT_COLOR,
        };
        if (!n.refcat) invalid++;
        byId.set(id, row);
        added.push(row);
        if (n.refcat) toQuery.push(id);
      }

      setRows((prev) => [...prev.map((r) => byId.get(r.id) ?? r), ...added]);

      const parts = [`${source}: ${added.length} añadidas`];
      if (duplicates) parts.push(`${duplicates} duplicadas omitidas`);
      if (invalid) parts.push(`${invalid} no válidas`);
      setNotice({ text: parts.join(" · "), tone: "info" });
      void query(toQuery);
    },
    [rows, query],
  );

  const onAdd = () => {
    const refs = parseRefList(text).map((r) => ({ ref: r.input }));
    if (!refs.length) return;
    addRows(refs, "Referencias");
    setText("");
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const imported = await readImportFile(file);
      if (!imported.length) {
        setNotice({ text: `No se han encontrado referencias en ${file.name}`, tone: "error" });
        return;
      }
      addRows(imported, file.name);
    } catch (err) {
      setNotice({
        text: `No se pudo leer ${file.name}: ${err instanceof Error ? err.message : err}`,
        tone: "error",
      });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  /** Clic en un polígono: selecciona y desplaza la tabla hasta su fila. */
  const selectFromMap = useCallback((id: string) => {
    setSelected(id);
    tableRef.current
      ?.querySelector(`[data-id="${id}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  const changeMeta = useCallback(
    (id: string, meta: Partial<ParcelMeta>) => patch(id, meta),
    [patch],
  );

  const remove = useCallback((id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
    setSelected((s) => (s === id ? null : s));
  }, []);

  const retry = useCallback((id: string) => void query([id]), [query]);

  const exportKml = () => {
    save(
      new Blob([buildKml(parcels)], { type: "application/vnd.google-earth.kml+xml" }),
      "parcelas_catastro.kml",
    );
  };

  const exportExcel = async () => {
    setExporting(true);
    try {
      save(await buildExcel(rows), "parcelas_actualizadas.xlsx");
    } catch (err) {
      setNotice({
        text: `No se pudo generar el Excel: ${err instanceof Error ? err.message : err}`,
        tone: "error",
      });
    } finally {
      setExporting(false);
    }
  };

  const pct = progress.total ? (progress.done / progress.total) * 100 : 0;
  const totalHa = parcels.reduce((s, p) => s + p.data.areaHa, 0);

  return (
    <div className="flex h-dvh flex-col bg-canvas text-ink">
      {/* Barra superior · 56px */}
      <header className="relative z-[1100] flex h-14 shrink-0 items-center gap-4 border-b border-line bg-white px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" width={28} height={28} className="size-7 shrink-0" />
          <h1 className="truncate text-[15px] font-semibold tracking-tight">Visor catastral</h1>
        </div>

        {running && (
          <span className="font-mono text-xs text-ink-2 tabular-nums" aria-live="polite">
            Consultando {progress.done}/{progress.total}
          </span>
        )}
        {running && (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="text-xs text-ink-2 underline decoration-slate-300 hover:text-red-700"
          >
            Detener
          </button>
        )}

        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="ml-auto shrink-0 text-sm font-medium text-accent underline decoration-green-700/30 underline-offset-4 hover:decoration-green-700"
        >
          ¿Cómo subir a Google Maps?
        </button>

        {/* Progreso discreto */}
        <div className="absolute inset-x-0 -bottom-px h-0.5">
          <div
            className={`h-full bg-accent transition-[width,opacity] duration-300 ${running ? "opacity-100" : "opacity-0"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </header>

      <ConnectionBanner
        state={connection.state}
        countdown={connection.countdown}
        checking={connection.checking}
        pending={networkPending}
        onRetry={() => void connection.retryNow()}
      />

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Panel izquierdo: entrada + tabla */}
        <section
          ref={tableRef}
          className="flex min-h-0 flex-col border-line bg-white max-md:h-[55dvh] max-md:border-b md:w-[48%] md:border-r"
        >
          <div className="space-y-2 border-b border-line p-3">
            <div className="flex items-stretch gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="shrink-0 rounded border border-line px-3 text-sm font-medium text-ink hover:border-slate-400"
              >
                Subir Excel
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    onAdd();
                  }
                }}
                rows={1}
                spellCheck={false}
                aria-label="Referencias catastrales"
                placeholder="Pega referencias catastrales (líneas, comas o espacios)"
                className="min-h-9 min-w-0 flex-1 resize-y rounded border border-line bg-canvas px-2.5 py-1.5 font-mono text-[13px] uppercase placeholder:font-sans placeholder:normal-case placeholder:text-slate-400 focus:border-accent focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={onAdd}
                disabled={!text.trim()}
                className="shrink-0 rounded bg-accent px-3 text-sm font-medium text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
              >
                Añadir
              </button>
            </div>
            <div className="flex items-center justify-between gap-3 text-[11px] text-ink-2">
              {notice ? (
                <span className={notice.tone === "error" ? "text-red-700" : ""}>{notice.text}</span>
              ) : (
                <span>
                  Excel (.xlsx) con columna de Referencia Catastral y, opcionalmente, Nombre,
                  Cultivo, Notas y Color.
                </span>
              )}
              {!rows.length && !text && (
                <button
                  type="button"
                  onClick={() => setText(EXAMPLE)}
                  className="shrink-0 underline decoration-slate-300 hover:text-ink"
                >
                  Probar con un ejemplo
                </button>
              )}
            </div>
          </div>

          <ParcelTable
            rows={rows}
            selected={selected}
            canRetry={!running}
            onSelect={selectRow}
            onChange={changeMeta}
            onRemove={remove}
            onRetry={retry}
          />

          <DownloadToast key={download?.key} download={download} onClose={closeDownload} />

          {/* Resumen y descargas */}
          <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-3 py-2.5">
            <span className="text-xs text-ink-2">
              {rows.length} {rows.length === 1 ? "parcela" : "parcelas"} · {parcels.length} cargadas
              · Total{" "}
              <span className="font-mono font-medium text-ink tabular-nums">{fmtHa(totalHa)}</span>{" "}
              ha
            </span>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={exportExcel}
                disabled={!rows.length || exporting}
                className="rounded border border-line bg-white px-3 py-1.5 text-sm font-medium text-ink hover:border-slate-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {exporting ? "Generando…" : "Descargar Excel"}
              </button>
              <button
                type="button"
                onClick={() => openShare(null)}
                disabled={!parcels.length}
                className="rounded border border-accent bg-white px-3 py-1.5 text-sm font-medium text-accent hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Compartir mapa
              </button>
              <button
                type="button"
                onClick={exportKml}
                disabled={!parcels.length}
                className="rounded border border-accent bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
              >
                Descargar KML
              </button>
            </div>
          </div>
        </section>

        {/* Panel derecho: mapa */}
        <main className="relative min-h-0 flex-1 max-md:h-[60dvh]">
          <ParcelMap
            parcels={parcels}
            selected={selected}
            onSelect={selectFromMap}
            focus={focus}
            reloadKey={reconnects}
            onShare={openShare}
          />
        </main>
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      <ShareModal
        key={share.key}
        open={share.open}
        initialFocus={share.focus}
        onClose={() => setShare((s) => ({ ...s, open: false }))}
        parcels={parcels}
      />
    </div>
  );
}
