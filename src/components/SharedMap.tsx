"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  CircleMarker,
  GeoJSON,
  MapContainer,
  ScaleControl,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { getParcel } from "@/lib/catastro";
import { CatastroServiceError } from "@/lib/gml";
import { directionsUrl, placeUrl } from "@/lib/kml";
import { runQueue } from "@/lib/queue";
import { decodeShare, SITE_URL, type SharedParcel } from "@/lib/share";
import { BASE_LAYERS, type BaseLayer } from "@/lib/tiles";
import type { LonLat, ParcelData } from "@/lib/types";

/**
 * Mapa compartido por enlace (`/mapa#…`), pensado para el móvil de quien lo
 * recibe: sus parcelas sobre el satélite y, al tocar cualquier punto de una,
 * una ficha con un botón grande «Cómo llegar» que abre la ruta en Google Maps.
 * Las parcelas vienen en el enlace (ver share.ts) y su forma se pide al
 * Catastro desde el navegador.
 */

interface Item extends SharedParcel {
  status: "loading" | "ok" | "error";
  data?: ParcelData;
}

type Phase = "reading" | "invalid" | "empty" | "ready";

interface Focus {
  ref: string | null;
  token: number;
}

interface Me {
  pos: L.LatLngTuple;
  accuracy: number;
}

const CONCURRENCY = 4;
const SPAIN_CENTER: L.LatLngTuple = [40.2, -3.6];
/** Por debajo de este zoom los nombres se solaparían: se ocultan. */
const LABEL_MIN_ZOOM = 14;

const fmtHa = (ha: number) =>
  ha.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const nameOf = (p: SharedParcel) => p.name || p.ref;

const boundsOf = (data: ParcelData[]) => L.geoJSON(data.map((d) => d.feature)).getBounds();

/** Distancia en línea recta, en texto: «a 350 m», «a 2,3 km». */
function distance([lat, lon]: L.LatLngTuple, [plon, plat]: LonLat): string {
  const m = L.latLng(lat, lon).distanceTo([plat, plon]);
  if (m < 1000) return `a ${Math.round(m / 10) * 10} m`;
  return `a ${(m / 1000).toLocaleString("es-ES", { maximumFractionDigits: m < 10_000 ? 1 : 0 })} km`;
}

/** Geometría de una parcela, con dos reintentos si el Catastro falla. */
async function load(ref: string, signal: AbortSignal): Promise<ParcelData> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await getParcel(ref, signal);
    } catch (err) {
      if (signal.aborted) throw err;
      const status = err instanceof CatastroServiceError ? err.status : 500;
      if (status >= 500 && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
}

/** Encuadra las parcelas según se cargan, hasta que el usuario mueve el mapa. */
function AutoFit({ data }: { data: ParcelData[] }) {
  const map = useMap();
  const touched = useRef(false);
  const fitting = useRef(false);
  useMapEvents({
    dragstart: () => {
      touched.current = true;
    },
    zoomstart: () => {
      if (!fitting.current) touched.current = true;
    },
  });

  useEffect(() => {
    if (touched.current || !data.length) return;
    const b = boundsOf(data);
    if (!b.isValid()) return;
    fitting.current = true;
    map.fitBounds(b, { padding: [40, 40], maxZoom: 17, animate: false });
    fitting.current = false;
  }, [data, map]);

  return null;
}

/** Vuela a la parcela elegida en la lista, dejando sitio a la ficha de abajo. */
function FlyTo({ focus, items }: { focus: Focus; items: Item[] }) {
  const map = useMap();
  const done = useRef(0);
  useEffect(() => {
    if (focus.token === done.current) return;
    const item = items.find((i) => i.ref === focus.ref);
    if (!item?.data) return;
    done.current = focus.token;
    map.flyToBounds(boundsOf([item.data]), {
      paddingTopLeft: [40, 40],
      paddingBottomRight: [40, 200],
      maxZoom: 18,
      duration: 0.7,
    });
  }, [focus, items, map]);
  return null;
}

/** Centra el mapa en tu posición cuando la pides. */
function FlyToMe({ me, token }: { me: Me | null; token: number }) {
  const map = useMap();
  const done = useRef(0);
  useEffect(() => {
    if (!me || token === done.current) return;
    done.current = token;
    map.flyTo(me.pos, Math.max(map.getZoom(), 16), { duration: 0.7 });
  }, [me, token, map]);
  return null;
}

function Labels({ items }: { items: Item[] }) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  if (zoom < LABEL_MIN_ZOOM) return null;
  return items.map(
    (p) =>
      p.data && (
        <CircleMarker
          key={`label-${p.ref}`}
          center={[p.data.labelPoint[1], p.data.labelPoint[0]]}
          radius={0}
          interactive={false}
        >
          <Tooltip permanent direction="center" className="parcel-label">
            {nameOf(p)}
          </Tooltip>
        </CircleMarker>
      ),
  );
}

/** Tocar fuera de las parcelas cierra la ficha. */
function ClickAway({ onClick }: { onClick: () => void }) {
  useMapEvents({ click: onClick });
  return null;
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid h-dvh place-items-center bg-canvas px-6 text-center">
      <div className="max-w-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="" width={40} height={40} className="mx-auto size-10" />
        <h1 className="mt-4 text-lg font-semibold">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">{children}</p>
      </div>
    </div>
  );
}

export default function SharedMap() {
  const [phase, setPhase] = useState<Phase>("reading");
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus>({ ref: null, token: 0 });
  const [base, setBase] = useState<BaseLayer>("satellite");
  const [listOpen, setListOpen] = useState(false);
  const [hinted, setHinted] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [locate, setLocate] = useState<"off" | "waiting" | "on" | "error">("off");
  const [meToken, setMeToken] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  const watchRef = useRef<number | null>(null);

  const patch = useCallback((ref: string, update: Partial<Item>) => {
    setItems((prev) => prev.map((i) => (i.ref === ref ? { ...i, ...update } : i)));
  }, []);

  const fetchAll = useCallback(
    (refs: string[], signal: AbortSignal) =>
      runQueue(
        refs,
        async (ref) => {
          patch(ref, { status: "loading" });
          try {
            const data = await load(ref, signal);
            if (!signal.aborted) patch(ref, { status: "ok", data });
          } catch {
            if (!signal.aborted) patch(ref, { status: "error" });
          }
        },
        { concurrency: CONCURRENCY, signal },
      ),
    [patch],
  );

  // Las parcelas vienen en el fragmento del enlace (y cambian si cambia).
  useEffect(() => {
    const read = async () => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setPhase("reading");
      let shared;
      try {
        shared = await decodeShare(window.location.hash);
      } catch {
        if (!controller.signal.aborted) {
          setTitle("");
          setPhase("invalid");
        }
        return;
      }
      if (controller.signal.aborted) return;
      setTitle(shared.title);
      setSelected(null);
      setItems(shared.parcels.map((p) => ({ ...p, status: "loading" })));
      setPhase(shared.parcels.length ? "ready" : "empty");
      void fetchAll(
        shared.parcels.map((p) => p.ref),
        controller.signal,
      );
    };
    void read();
    window.addEventListener("hashchange", read);
    return () => {
      window.removeEventListener("hashchange", read);
      controllerRef.current?.abort();
    };
  }, [fetchAll]);

  useEffect(() => {
    document.title = `${title || "Mapa de parcelas"} · Visor catastral`;
  }, [title]);

  // Deja de seguir la posición al salir.
  useEffect(
    () => () => {
      if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    },
    [],
  );

  const loaded = useMemo(() => items.flatMap((i) => (i.data ? [i.data] : [])), [items]);
  const loading = items.filter((i) => i.status === "loading").length;
  const failed = items.filter((i) => i.status === "error");
  const totalHa = loaded.reduce((s, d) => s + d.areaHa, 0);
  const current = items.find((i) => i.ref === selected && i.data);

  const select = useCallback((ref: string) => {
    setSelected(ref);
    setHinted(true);
  }, []);

  const pick = (ref: string) => {
    select(ref);
    setFocus((f) => ({ ref, token: f.token + 1 }));
    setListOpen(false);
  };

  const retry = () => {
    const signal = controllerRef.current?.signal;
    if (signal && !signal.aborted)
      void fetchAll(
        failed.map((i) => i.ref),
        signal,
      );
  };

  const findMe = () => {
    setMeToken((t) => t + 1);
    if (watchRef.current !== null) return; // ya se sigue: solo centra
    if (!("geolocation" in navigator)) {
      setLocate("error");
      return;
    }
    setLocate("waiting");
    watchRef.current = navigator.geolocation.watchPosition(
      (p) => {
        setMe({ pos: [p.coords.latitude, p.coords.longitude], accuracy: p.coords.accuracy });
        setLocate("on");
      },
      () => {
        if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
        setLocate("error");
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
  };

  if (phase === "invalid") {
    return (
      <Message title="Este enlace no funciona">
        Puede que se haya cortado al copiarlo. Pide a quien te lo envió que lo vuelva a mandar.
      </Message>
    );
  }
  if (phase === "empty") {
    return (
      <Message title="No hay parcelas en este enlace">
        Los mapas de parcelas se crean con el{" "}
        <a href={SITE_URL} className="font-medium text-accent underline">
          Visor catastral
        </a>
        , con el botón «Compartir mapa».
      </Message>
    );
  }

  const summary = loading
    ? `Cargando parcelas… ${items.length - loading} de ${items.length}`
    : `${loaded.length} ${loaded.length === 1 ? "parcela" : "parcelas"} · ${fmtHa(totalHa)} ha`;

  return (
    <div className="flex h-dvh flex-col bg-canvas text-ink">
      <header className="relative z-[1100] flex h-14 shrink-0 items-center gap-3 border-b border-line bg-white px-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="" width={28} height={28} className="size-7 shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] leading-tight font-semibold tracking-tight">
            {title || "Mapa de parcelas"}
          </h1>
          <p className="truncate text-xs text-ink-2" aria-live="polite">
            {phase === "reading" ? "Abriendo el mapa…" : summary}
          </p>
        </div>
        {phase === "ready" && (
          <button
            type="button"
            onClick={() => setListOpen((v) => !v)}
            aria-expanded={listOpen}
            className={`shrink-0 rounded-md border px-3 py-2 text-sm font-medium ${
              listOpen
                ? "border-ink bg-ink text-white"
                : "border-line text-ink hover:border-slate-400"
            }`}
          >
            Lista
          </button>
        )}
        <div className="absolute inset-x-0 -bottom-px h-0.5">
          <div
            className={`h-full bg-accent transition-[width,opacity] duration-300 ${loading ? "opacity-100" : "opacity-0"}`}
            style={{
              width: `${items.length ? ((items.length - loading) / items.length) * 100 : 0}%`,
            }}
          />
        </div>
      </header>

      <main className="relative min-h-0 flex-1">
        <MapContainer center={SPAIN_CENTER} zoom={6} className="h-full w-full">
          <TileLayer
            key={base}
            url={BASE_LAYERS[base].url}
            attribution={BASE_LAYERS[base].attribution}
            maxZoom={20}
            maxNativeZoom={19}
          />
          <ScaleControl position="bottomleft" imperial={false} />
          {/* Antes que AutoFit: tiene que escuchar ya el zoom del primer encuadre. */}
          <Labels items={items} />
          <AutoFit data={loaded} />
          <FlyTo focus={focus} items={items} />
          <FlyToMe me={me} token={meToken} />
          <ClickAway onClick={() => setSelected(null)} />

          {items.map((p) => {
            if (!p.data) return null;
            const isSel = p.ref === selected;
            return (
              <GeoJSON
                key={`${p.ref}-${isSel ? 1 : 0}`}
                data={p.data.feature}
                style={{
                  color: isSel ? "#FFFFFF" : p.color,
                  weight: isSel ? 4 : 2.5,
                  fillColor: p.color,
                  fillOpacity: isSel ? 0.45 : 0.3,
                  dashArray: isSel ? "6 4" : undefined,
                }}
                eventHandlers={{
                  click: (e) => {
                    L.DomEvent.stopPropagation(e);
                    select(p.ref);
                  },
                }}
              />
            );
          })}

          {me && (
            <>
              <Circle
                center={me.pos}
                radius={me.accuracy}
                interactive={false}
                pathOptions={{ color: "#2563EB", weight: 1, fillOpacity: 0.12 }}
              />
              <CircleMarker
                center={me.pos}
                radius={7}
                interactive={false}
                pathOptions={{
                  color: "#FFFFFF",
                  weight: 2.5,
                  fillColor: "#2563EB",
                  fillOpacity: 1,
                }}
              />
            </>
          )}
        </MapContainer>

        {/* Capa base y tu ubicación */}
        <div className="absolute top-3 right-3 z-[1000] flex flex-col items-end gap-2">
          <div
            role="radiogroup"
            aria-label="Capa base"
            className="flex overflow-hidden rounded-md border border-line bg-white text-xs font-medium shadow-sm"
          >
            {(Object.keys(BASE_LAYERS) as BaseLayer[]).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={base === value}
                onClick={() => setBase(value)}
                className={`px-3 py-2 ${base === value ? "bg-ink text-white" : "text-ink-2 hover:text-ink"}`}
              >
                {BASE_LAYERS[value].label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={findMe}
            aria-label="Mi ubicación"
            title="Mi ubicación"
            className={`grid size-11 place-items-center rounded-full border border-line bg-white shadow-sm ${
              locate === "on" ? "text-blue-600" : "text-ink-2 hover:text-ink"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden
              className={`size-5 fill-none stroke-current stroke-2 ${locate === "waiting" ? "animate-pulse" : ""}`}
            >
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v3m0 14v3M2 12h3m14 0h3" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Avisos, bajo los controles para no taparlos */}
        <div className="pointer-events-none absolute inset-x-3 top-28 z-[1000] flex flex-col items-center gap-2">
          {locate === "error" && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 shadow-sm">
              No se ha podido saber dónde estás. Revisa el permiso de ubicación.
            </p>
          )}
          {!loading && failed.length > 0 && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 shadow-sm">
              <span>
                {failed.length === 1
                  ? "No se ha podido cargar 1 parcela."
                  : `No se han podido cargar ${failed.length} parcelas.`}
              </span>
              <button type="button" onClick={retry} className="shrink-0 font-semibold underline">
                Reintentar
              </button>
            </div>
          )}
        </div>

        {/* Lista de parcelas */}
        {listOpen && (
          <div className="absolute inset-x-0 top-0 z-[1050] max-h-[70%] overflow-y-auto border-b border-line bg-white shadow-lg md:inset-x-auto md:top-3 md:right-3 md:w-80 md:rounded-md md:border">
            <ul className="divide-y divide-line">
              {items.map((p) => (
                <li key={p.ref}>
                  <button
                    type="button"
                    disabled={!p.data}
                    onClick={() => pick(p.ref)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-canvas disabled:cursor-default"
                  >
                    <span
                      aria-hidden
                      className="size-3.5 shrink-0 rounded-sm border border-slate-300"
                      style={{ background: p.color }}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{nameOf(p)}</span>
                    <span className="shrink-0 font-mono text-xs text-ink-2 tabular-nums">
                      {p.data
                        ? `${fmtHa(p.data.areaHa)} ha`
                        : p.status === "error"
                          ? "sin cargar"
                          : "cargando…"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Ficha de la parcela tocada */}
        {current?.data ? (
          <div className="absolute inset-x-0 bottom-0 z-[1000] p-3 md:right-auto md:w-[26rem]">
            <div className="rounded-lg border border-line bg-white p-4 shadow-lg">
              <div className="flex items-start gap-3">
                <span
                  aria-hidden
                  className="mt-1 size-3.5 shrink-0 rounded-sm border border-slate-300"
                  style={{ background: current.color }}
                />
                <div className="min-w-0 flex-1">
                  <h2 className="text-base leading-snug font-semibold">{nameOf(current)}</h2>
                  <p className="mt-0.5 text-xs text-ink-2">
                    <span className="font-mono">{current.ref}</span> · {fmtHa(current.data.areaHa)}{" "}
                    ha
                    {me && ` · ${distance(me.pos, current.data.labelPoint)}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Cerrar"
                  className="-mt-1 -mr-1 px-1.5 text-2xl leading-none text-slate-400 hover:text-ink"
                >
                  ×
                </button>
              </div>
              <div className="mt-3 flex gap-2">
                <a
                  href={directionsUrl(current.data.labelPoint)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-accent px-4 py-3 text-base font-semibold text-white hover:bg-accent-hover"
                >
                  <svg viewBox="0 0 24 24" aria-hidden className="size-5 fill-current">
                    <path
                      fillRule="evenodd"
                      d="M21.7 11.3 12.7 2.3a1 1 0 0 0-1.4 0l-9 9a1 1 0 0 0 0 1.4l9 9a1 1 0 0 0 1.4 0l9-9a1 1 0 0 0 0-1.4ZM14 14.5V12h-4v3H8v-4a1 1 0 0 1 1-1h5V7.5l3.5 3.5-3.5 3.5Z"
                    />
                  </svg>
                  Cómo llegar
                </a>
                <a
                  href={placeUrl(current.data.labelPoint)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center rounded-md border border-line px-3 text-sm font-medium text-ink hover:border-slate-400"
                >
                  Ver en Maps
                </a>
              </div>
            </div>
          </div>
        ) : (
          phase === "ready" &&
          !hinted &&
          loaded.length > 0 && (
            <p className="pointer-events-none absolute inset-x-0 bottom-8 z-[1000] mx-auto w-fit rounded-full bg-ink/85 px-4 py-2 text-sm font-medium text-white shadow">
              Toca una parcela para ver cómo llegar
            </p>
          )
        )}
      </main>
    </div>
  );
}
