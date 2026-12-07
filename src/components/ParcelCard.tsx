import type { ReactNode } from "react";
import { directionsUrl, displayName, placeName } from "@/lib/kml";
import { autoCrop, sentenceCase } from "@/lib/parcelInfo";
import { sedeUrl } from "@/lib/refcat";
import type { LoadedParcel, ParcelInfo } from "@/lib/types";

const fmt = (n: number, d: number) =>
  n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
const ha = (m2: number) => `${fmt(m2 / 10_000, 4)} ha`;

/** Máximo de construcciones listadas antes de resumir el resto. */
const MAX_BUILDINGS = 5;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-slate-900">{children}</dd>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-2.5 border-t border-slate-200 pt-2">
      <h4 className="mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
        {title}
      </h4>
      {children}
    </section>
  );
}

/**
 * Lo que el Catastro sabe de la parcela: municipio, paraje, polígono y
 * parcela, clase, uso, superficies, cultivos y construcciones. Se usa en la
 * ficha del visor y en la del mapa compartido.
 */
export function ParcelFacts({
  refcat,
  areaHa,
  info,
}: {
  refcat: string;
  areaHa: number;
  info: ParcelInfo | null | undefined;
}) {
  const place = placeName(info);
  const buildings = info?.buildings ?? [];
  return (
    <>
      {place && (
        <p className="mt-0.5 text-slate-600">
          {place}
          {info?.postalCode && (
            <>
              {" · "}
              <span
                title={
                  info.postalCodeApprox ? "Código postal de la dirección más cercana" : undefined
                }
              >
                C.P. {info.postalCode}
                {info.postalCodeApprox && " (aprox.)"}
              </span>
            </>
          )}
        </p>
      )}

      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <Row label="Ref. catastral">
          <span className="font-mono">{refcat}</span>
        </Row>
        {info?.paraje && <Row label="Paraje">{info.paraje}</Row>}
        {info?.polygon && info.parcel && (
          <Row label="Polígono / parcela">
            Pol. {info.polygon} · Parc. {info.parcel}
          </Row>
        )}
        {info?.address && <Row label="Dirección">{info.address}</Row>}
        {info?.kind && <Row label="Clase">{info.kind}</Row>}
        {info && info.uses.length > 0 && <Row label="Uso">{info.uses.join(", ")}</Row>}
        {info && info.units > 1 && <Row label="Inmuebles">{info.units}</Row>}
        <Row label="Superficie">
          <span className="font-mono">{fmt(areaHa, 4)} ha</span>
        </Row>
        {info?.landM2 != null && (
          <Row label="Sup. catastral">
            <span className="font-mono">{fmt(info.landM2, 0)} m²</span>
          </Row>
        )}
        {info?.builtM2 != null && (
          <Row label="Construido">
            <span className="font-mono">{fmt(info.builtM2, 0)} m²</span>
            {info.year ? ` · año ${info.year}` : ""}
          </Row>
        )}
        {info?.ineCode && (
          <Row label="Cód. INE">
            <span className="font-mono">{info.ineCode}</span>
          </Row>
        )}
      </dl>

      {info && info.crops.length > 0 && (
        <Section title="Cultivos y aprovechamientos">
          <ul className="space-y-0.5">
            {info.crops.map((c) => (
              <li key={`${c.description}-${c.intensity}`} className="flex justify-between gap-3">
                <span className="text-slate-900">
                  {sentenceCase(c.description)}
                  {c.intensity && <span className="text-slate-500"> · int. {c.intensity}</span>}
                </span>
                {c.areaM2 != null && (
                  <span className="shrink-0 font-mono text-slate-600">{ha(c.areaM2)}</span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {buildings.length > 0 && (
        <Section title="Construcciones">
          <ul className="space-y-0.5">
            {buildings.slice(0, MAX_BUILDINGS).map((b, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="text-slate-900">
                  {sentenceCase(b.use)}
                  {b.type && <span className="text-slate-500"> · {sentenceCase(b.type)}</span>}
                </span>
                {b.areaM2 != null && (
                  <span className="shrink-0 font-mono text-slate-600">{fmt(b.areaM2, 0)} m²</span>
                )}
              </li>
            ))}
            {buildings.length > MAX_BUILDINGS && (
              <li className="text-slate-500">y {buildings.length - MAX_BUILDINGS} más</li>
            )}
          </ul>
        </Section>
      )}
    </>
  );
}

/** Tarjeta de la parcela (popup del mapa): todo lo que se sabe de ella. */
export default function ParcelCard({
  parcel: p,
  onShare,
}: {
  parcel: LoadedParcel;
  /** Abre «Compartir mapa» con esta parcela marcada. */
  onShare?: () => void;
}) {
  const info = p.info;
  // El cultivo de la tabla solo se repite si el usuario lo ha cambiado.
  const ownCrop = p.crop && p.crop !== autoCrop(info) ? p.crop : "";

  return (
    <div className="max-h-[min(440px,60vh)] w-[min(300px,70vw)] overflow-x-hidden overflow-y-auto pr-2 text-[12px] leading-snug">
      <h3 className="text-[14px] font-semibold text-slate-900">{displayName(p)}</h3>
      <ParcelFacts refcat={p.data.refcat} areaHa={p.data.areaHa} info={info} />

      {(ownCrop || p.notes) && (
        <Section title="Tus anotaciones">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            {ownCrop && <Row label="Cultivo">{ownCrop}</Row>}
            {p.notes && <Row label="Notas">{p.notes}</Row>}
          </dl>
        </Section>
      )}

      <p className="mt-2.5 border-t border-slate-200 pt-2 font-mono text-[11px] text-slate-500">
        {p.data.labelPoint[1].toFixed(6)}, {p.data.labelPoint[0].toFixed(6)}
      </p>

      <div className="mt-2 flex items-center gap-3">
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
        {onShare && (
          <button
            type="button"
            onClick={onShare}
            className="ml-auto font-medium text-accent hover:underline"
          >
            Compartir
          </button>
        )}
      </div>
    </div>
  );
}
