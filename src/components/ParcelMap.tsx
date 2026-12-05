"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import {
  CircleMarker,
  GeoJSON,
  LayersControl,
  MapContainer,
  Popup,
  ScaleControl,
  TileLayer,
  Tooltip,
  useMap,
  WMSTileLayer,
} from "react-leaflet";
import type { ParcelData } from "@/lib/types";
import { sedeUrl } from "@/lib/refcat";

export interface FocusRequest {
  refcat: string | null;
  token: number;
}

interface Props {
  parcels: ParcelData[];
  selected: string | null;
  onSelect: (refcat: string) => void;
  /** Cambia el token para encuadrar todas las parcelas. */
  fitToken: number;
  /** Cambia el token para centrar una parcela concreta. */
  focus: FocusRequest;
  showLabels: boolean;
}

const SPAIN_CENTER: L.LatLngTuple = [40.2, -3.6];

const IGN_WMTS = (service: string, layer: string, format: string) =>
  `https://www.ign.es/wmts/${service}?service=WMTS&request=GetTile&version=1.0.0&Format=${format}&layer=${layer}&style=default&tilematrixset=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}`;

const COLOR = "#f59e0b";
const COLOR_SELECTED = "#ef4444";

const boundsOf = (parcels: ParcelData[]) =>
  L.geoJSON(parcels.map((p) => p.feature)).getBounds();

function MapController({
  parcels,
  fitToken,
  focus,
}: Pick<Props, "parcels" | "fitToken" | "focus">) {
  const map = useMap();
  const lastFit = useRef(0);
  const lastFocus = useRef(0);

  useEffect(() => {
    if (fitToken === lastFit.current || !parcels.length) return;
    lastFit.current = fitToken;
    const b = boundsOf(parcels);
    if (b.isValid()) map.fitBounds(b, { padding: [40, 40], maxZoom: 18 });
  }, [fitToken, parcels, map]);

  useEffect(() => {
    if (focus.token === lastFocus.current || !focus.refcat) return;
    const parcel = parcels.find((p) => p.refcat === focus.refcat);
    if (!parcel) return;
    lastFocus.current = focus.token;
    const b = boundsOf([parcel]);
    if (b.isValid()) map.flyToBounds(b, { padding: [60, 60], maxZoom: 18, duration: 0.6 });
  }, [focus, parcels, map]);

  return null;
}

const fmt = (n: number, d = 2) =>
  n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });

export default function ParcelMap({
  parcels,
  selected,
  onSelect,
  fitToken,
  focus,
  showLabels,
}: Props) {
  return (
    <MapContainer
      center={SPAIN_CENTER}
      zoom={6}
      className="h-full w-full"
      preferCanvas={false}
      zoomControl
    >
      <LayersControl position="topright">
        <LayersControl.BaseLayer checked name="Ortofoto PNOA">
          <TileLayer
            url={IGN_WMTS("pnoa-ma", "OI.OrthoimageCoverage", "image/jpeg")}
            attribution='PNOA © <a href="https://www.scne.es/">SCNE</a> · IGN'
            maxZoom={20}
            maxNativeZoom={19}
          />
        </LayersControl.BaseLayer>
        <LayersControl.BaseLayer name="Mapa base IGN">
          <TileLayer
            url={IGN_WMTS("ign-base", "IGNBaseTodo", "image/png")}
            attribution='© <a href="https://www.ign.es/">IGN</a>'
            maxZoom={20}
            maxNativeZoom={17}
          />
        </LayersControl.BaseLayer>
        <LayersControl.BaseLayer name="OpenStreetMap">
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            maxZoom={20}
            maxNativeZoom={19}
          />
        </LayersControl.BaseLayer>
        <LayersControl.Overlay checked name="Parcelario del Catastro">
          <WMSTileLayer
            url="https://ovc.catastro.meh.es/cartografia/INSPIRE/spadgcwms.aspx"
            params={{
              layers: "CP.CadastralParcel",
              format: "image/png",
              transparent: true,
              version: "1.1.1",
            }}
            opacity={0.7}
            minZoom={15}
            maxZoom={20}
            attribution='© <a href="https://www.sedecatastro.gob.es/">D.G. del Catastro</a>'
          />
        </LayersControl.Overlay>
      </LayersControl>

      <ScaleControl position="bottomleft" imperial={false} />
      <MapController parcels={parcels} fitToken={fitToken} focus={focus} />

      {parcels.map((p) => {
        const isSel = p.refcat === selected;
        return (
          <GeoJSON
            key={`${p.refcat}-${isSel ? 1 : 0}`}
            data={p.feature}
            style={{
              color: isSel ? COLOR_SELECTED : COLOR,
              weight: isSel ? 3.5 : 2.5,
              fillColor: isSel ? COLOR_SELECTED : COLOR,
              fillOpacity: isSel ? 0.3 : 0.18,
            }}
            eventHandlers={{ click: () => onSelect(p.refcat) }}
          >
            <Popup>
              <div className="space-y-1 text-[13px] leading-snug">
                <div className="font-mono font-semibold">{p.refcat}</div>
                <div>
                  Superficie calculada: <b>{fmt(p.areaHa, 4)} ha</b>
                </div>
                {p.areaOfficialM2 !== null && (
                  <div>Superficie catastral: {fmt(p.areaOfficialM2, 0)} m²</div>
                )}
                <div className="text-stone-500">
                  {p.labelPoint[1].toFixed(6)}, {p.labelPoint[0].toFixed(6)}
                </div>
                <a href={sedeUrl(p.refcat)} target="_blank" rel="noreferrer">
                  Ficha en la Sede Electrónica ↗
                </a>
              </div>
            </Popup>
          </GeoJSON>
        );
      })}

      {showLabels &&
        parcels.map((p) => (
          <CircleMarker
            key={`label-${p.refcat}`}
            center={[p.labelPoint[1], p.labelPoint[0]]}
            radius={0}
            interactive={false}
          >
            <Tooltip permanent direction="center" className="parcel-label">
              {p.refcat}
            </Tooltip>
          </CircleMarker>
        ))}
    </MapContainer>
  );
}
