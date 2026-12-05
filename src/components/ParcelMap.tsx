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
import { displayName } from "@/lib/kml";
import ParcelCard from "./ParcelCard";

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
              <Popup maxWidth={340} autoPanPaddingTopLeft={[12, 56]}>
                <ParcelCard parcel={p} />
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
