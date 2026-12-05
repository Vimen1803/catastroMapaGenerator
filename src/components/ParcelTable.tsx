"use client";

import { useEffect, useRef, useState } from "react";
import { PARCEL_COLORS } from "@/lib/colors";
import { STATUS_LABEL } from "@/lib/excel";
import type { ParcelMeta, ParcelResult } from "@/lib/types";

interface Props {
  rows: ParcelResult[];
  selected: string | null;
  canRetry: boolean;
  onSelect: (id: string) => void;
  onChange: (id: string, meta: Partial<ParcelMeta>) => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
}

const fmtHa = (n: number) =>
  n.toLocaleString("es-ES", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

const STATUS_DOT: Record<ParcelResult["status"], string> = {
  ok: "bg-emerald-600",
  loading: "bg-amber-500 animate-pulse",
  pending: "bg-amber-500",
  error: "bg-red-700",
};

export default function ParcelTable({
  rows,
  selected,
  canRetry,
  onSelect,
  onChange,
  onRemove,
  onRetry,
}: Props) {
  const totalHa = rows.reduce((s, r) => s + (r.data?.areaHa ?? 0), 0);
  const loaded = rows.filter((r) => r.status === "ok").length;

  if (!rows.length) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-ink-2">
        Sin parcelas. Sube un Excel o pega referencias catastrales para empezar.
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[680px] table-fixed border-collapse text-[13px]">
          <colgroup>
            <col className="w-8" />
            <col className="w-[128px]" />
            <col className="w-[21%]" />
            <col className="w-[14%]" />
            <col />
            <col className="w-[76px]" />
            <col className="w-[92px]" />
            <col className="w-7" />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-white">
            <tr className="border-b border-line text-left text-[11px] font-medium tracking-wide text-ink-2 uppercase">
              <th className="py-2 pl-3" aria-label="Color" />
              <th className="py-2 pr-2 font-medium">Ref. catastral</th>
              <th className="px-1 py-2 font-medium">Nombre</th>
              <th className="px-1 py-2 font-medium">Cultivo</th>
              <th className="px-1 py-2 font-medium">Notas</th>
              <th className="py-2 pr-2 text-right font-medium">Sup. (ha)</th>
              <th className="py-2 pr-2 font-medium">Estado</th>
              <th aria-label="Acciones" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Row
                key={r.id}
                row={r}
                selected={r.id === selected}
                canRetry={canRetry}
                onSelect={onSelect}
                onChange={onChange}
                onRemove={onRemove}
                onRetry={onRetry}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex shrink-0 items-center justify-between border-t border-line bg-white px-3 py-2 text-xs text-ink-2">
        <span>
          {rows.length} {rows.length === 1 ? "parcela" : "parcelas"} · {loaded} cargadas
        </span>
        <span>
          Total <span className="font-mono font-medium text-ink tabular-nums">{fmtHa(totalHa)}</span>{" "}
          ha
        </span>
      </div>
    </div>
  );
}

function Row({
  row: r,
  selected,
  canRetry,
  onSelect,
  onChange,
  onRemove,
  onRetry,
}: Omit<Props, "rows" | "selected"> & { row: ParcelResult; selected: boolean }) {
  const cellInput =
    "w-full min-w-0 rounded-sm border border-transparent bg-transparent px-1 py-0.5 text-ink placeholder:text-slate-400 hover:border-line focus:border-accent focus:bg-white focus:outline-none";

  return (
    <tr
      data-id={r.id}
      onClick={() => onSelect(r.id)}
      className={`border-b border-line align-middle ${
        selected ? "bg-green-50 shadow-[inset_2px_0_0_var(--color-accent)]" : "hover:bg-slate-50"
      } ${r.status === "ok" ? "cursor-pointer" : ""}`}
    >
      <td className="py-1.5 pl-3">
        <ColorDot color={r.color} onPick={(color) => onChange(r.id, { color })} />
      </td>
      <td className="truncate py-1.5 pr-2 font-mono text-[12.5px] text-ink" title={r.input}>
        {r.refcat}
      </td>
      <td className="px-1 py-1">
        <input
          className={cellInput}
          value={r.name}
          placeholder={r.refcat}
          aria-label={`Nombre de ${r.refcat}`}
          onChange={(e) => onChange(r.id, { name: e.target.value })}
        />
      </td>
      <td className="px-1 py-1">
        <input
          className={cellInput}
          value={r.crop}
          aria-label={`Cultivo de ${r.refcat}`}
          onChange={(e) => onChange(r.id, { crop: e.target.value })}
        />
      </td>
      <td className="px-1 py-1">
        <input
          className={cellInput}
          value={r.notes}
          aria-label={`Notas de ${r.refcat}`}
          onChange={(e) => onChange(r.id, { notes: e.target.value })}
        />
      </td>
      <td className="py-1.5 pr-2 text-right font-mono text-[12.5px] text-ink tabular-nums">
        {r.data ? fmtHa(r.data.areaHa) : "—"}
      </td>
      <td className="py-1.5 pr-2">
        <span className="flex items-center gap-1.5 text-xs text-ink-2" title={r.error}>
          <span className={`size-1.5 shrink-0 rounded-full ${STATUS_DOT[r.status]}`} />
          <span className={r.status === "error" ? "text-red-700" : ""}>
            {STATUS_LABEL[r.status]}
          </span>
          {r.status === "error" && canRetry && r.refcat.length === 14 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRetry(r.id);
              }}
              className="text-ink-2 underline decoration-slate-300 hover:text-ink"
              title={`Reintentar · ${r.error ?? ""}`}
            >
              ↻
            </button>
          )}
        </span>
      </td>
      <td className="py-1.5 pr-2 text-right">
        <button
          type="button"
          aria-label={`Eliminar ${r.refcat}`}
          title="Eliminar fila"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(r.id);
          }}
          className="px-1 text-slate-400 hover:text-red-700"
        >
          ×
        </button>
      </td>
    </tr>
  );
}

function ColorDot({ color, onPick }: { color: string; onPick: (color: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label="Cambiar color"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="block size-3.5 rounded-full border border-slate-400/60"
        style={{ background: color }}
      />
      {open && (
        <div className="absolute top-5 left-0 z-20 flex gap-1.5 rounded border border-line bg-white p-1.5 shadow-sm">
          {PARCEL_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Color ${c}`}
              onClick={() => {
                onPick(c);
                setOpen(false);
              }}
              className={`size-4 rounded-full border ${
                c.toUpperCase() === color.toUpperCase()
                  ? "border-ink ring-1 ring-ink ring-offset-1"
                  : "border-slate-300"
              }`}
              style={{ background: c }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
