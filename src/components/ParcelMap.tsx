"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  Popup,
  ScaleControl,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import type { LoadedParcel } from "@/lib/types";
import { directionsUrl, displayName } from "@/lib/kml";
import { sedeUrl } from "@/lib/refcat";

export interface FocusRequest {
  id: string | null;
  token: number;
}

interface Props {
  parcels: LoadedParcel[];
  selected: string | null;
  onSelect: (id: string) => void;
  /** Cambia el token para centrar una parcela concreta. */
  focus: FocusRequest;
  /** Al cambiar, se recargan las teselas (p. ej. al recuperar la conexión). */
  reloadKey?: number;
}

type BaseLayer = "satellite" | "map";

const SPAIN_CENTER: L.LatLngTuple = [40.2, -3.6];

const boundsOf = (parcels: LoadedParcel[]) =>
  L.geoJSON(parcels.map((p) => p.data.feature)).getBounds();

function MapController({ parcels, focus }: Pick<Props, "parcels" | "focus">) {
  const map = useMap();
  const lastFocus = useRef(0);

  useEffect(() => {
    if (focus.token === lastFocus.current || !focus.id) return;
    const parcel = parcels.find((p) => p.id === focus.id);
    if (!parcel) return;
    lastFocus.current = focus.token;
    const b = boundsOf([parcel]);
    if (b.isValid()) map.flyToBounds(b, { padding: [80, 80], maxZoom: 18, duration: 0.7 });
  }, [focus, parcels, map]);

  return null;
}

/** Por debajo de este zoom las etiquetas se solaparían: se ocultan. */
const LABEL_MIN_ZOOM = 12;

function Labels({ parcels }: { parcels: LoadedParcel[] }) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });

  if (zoom < LABEL_MIN_ZOOM) return null;
  return parcels.map((p) => (
    <CircleMarker
      key={`label-${p.id}`}
      center={[p.data.labelPoint[1], p.data.labelPoint[0]]}
      radius={0}
      interactive={false}
    >
      <Tooltip permanent direction="center" className="parcel-label">
        {displayName(p)}
      </Tooltip>
    </CircleMarker>
  ));
}

const fmt = (n: number, d: number) =>
  n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });

export default function ParcelMap({ parcels, selected, onSelect, focus, reloadKey = 0 }: Props) {
  const [base, setBase] = useState<BaseLayer>("satellite");
  const [labels, setLabels] = useState(true);

  return (
    <div className="relative h-full w-full">
      <MapContainer center={SPAIN_CENTER} zoom={6} className="h-full w-full" zoomControl>
        {base === "satellite" ? (
          <TileLayer
            key={`sat-${reloadKey}`}
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            attribution="Imágenes © Esri, Maxar, Earthstar Geographics"
            maxZoom={20}
            maxNativeZoom={19}
          />
        ) : (
          <TileLayer
            key={`osm-${reloadKey}`}
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            maxZoom={20}
            maxNativeZoom={19}
          />
        )}

        <ScaleControl position="bottomleft" imperial={false} />
        <MapController parcels={parcels} focus={focus} />

        {parcels.map((p) => {
          const isSel = p.id === selected;
          const name = displayName(p);
          return (
            <GeoJSON
              key={`${p.id}-${p.color}-${isSel ? 1 : 0}`}
              data={p.data.feature}
              style={{
                color: isSel ? "#FFFFFF" : p.color,
                weight: isSel ? 3.5 : 2,
                fillColor: p.color,
                fillOpacity: isSel ? 0.4 : 0.25,
                dashArray: isSel ? "6 4" : undefined,
              }}
              eventHandlers={{ click: () => onSelect(p.id) }}
            >
              <Popup>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12px] leading-snug text-slate-600">
                  <dt className="col-span-2 mb-1 text-[13px] font-semibold text-slate-900">
                    {name}
                  </dt>
                  <dt>Ref. catastral</dt>
                  <dd className="font-mono text-slate-900">{p.data.refcat}</dd>
                  {p.crop && (
                    <>
                      <dt>Cultivo</dt>
                      <dd className="text-slate-900">{p.crop}</dd>
                    </>
                  )}
                  {p.notes && (
                    <>
                      <dt>Notas</dt>
                      <dd className="max-w-[220px] text-slate-900">{p.notes}</dd>
                    </>
                  )}
                  <dt>Superficie</dt>
                  <dd className="font-mono text-slate-900">{fmt(p.data.areaHa, 4)} ha</dd>
                  {p.data.areaOfficialM2 !== null && (
                    <>
                      <dt>Sup. catastral</dt>
                      <dd className="font-mono text-slate-900">
                        {fmt(p.data.areaOfficialM2, 0)} m²
                      </dd>
                    </>
                  )}
                  <dt>Centroide</dt>
                  <dd className="font-mono text-slate-900">
                    {p.data.centroid[1].toFixed(6)}, {p.data.centroid[0].toFixed(6)}
                  </dd>
                  <dd className="col-span-2 mt-2 flex items-center gap-3">
                    <a
                      href={directionsUrl(p.data.labelPoint)}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded bg-accent px-2.5 py-1 font-medium !text-white no-underline hover:bg-accent-hover"
                    >
                      Cómo llegar
                    </a>
                    <a href={sedeUrl(p.data.refcat)} target="_blank" rel="noreferrer">
                      Ficha del Catastro
                    </a>
                  </dd>
                </dl>
              </Popup>
            </GeoJSON>
          );
        })}

        {labels && <Labels parcels={parcels} />}
      </MapContainer>

      {/* Controles del visor */}
      <div className="absolute top-3 right-3 z-[1000] flex items-center gap-2">
        <div
          role="radiogroup"
          aria-label="Capa base"
          className="flex overflow-hidden rounded border border-line bg-white text-xs font-medium"
        >
          {(
            [
              ["satellite", "Satélite"],
              ["map", "Mapa"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={base === value}
              onClick={() => setBase(value)}
              className={`px-2.5 py-1.5 ${
                base === value ? "bg-ink text-white" : "text-ink-2 hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={labels}
          onClick={() => setLabels((v) => !v)}
          className="flex items-center gap-1.5 rounded border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-ink-2 hover:text-ink"
        >
          <span
            aria-hidden
            className={`relative h-3 w-5 rounded-full transition-colors ${labels ? "bg-accent" : "bg-slate-300"}`}
          >
            <span
              className={`absolute top-0.5 size-2 rounded-full bg-white transition-[left] ${labels ? "left-2.5" : "left-0.5"}`}
            />
          </span>
          Etiquetas
        </button>
      </div>
    </div>
  );
}
