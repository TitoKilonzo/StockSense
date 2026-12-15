"use client";

import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { kes } from "@/lib/format";

/** Series colours, checked with the dataviz validator against the sand sheet: teal is the primary series, rust the comparison. */
export const SERIES = { primary: "#00857a", compare: "#b5522d" } as const;

export interface Point {
  date: string;
  actual?: number;
  avg?: number;
  baseline?: number;
}

const W = 720;
const H = 260;
const PAD = { top: 12, right: 12, bottom: 28, left: 52 };

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-KE", { day: "numeric", month: "short" });

function niceMax(v: number) {
  if (v <= 0) return 100;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

const compact = (n: number) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : `${n}`);

/** Daily sales, their 7-day average and the baseline forecast. One y-axis, hover and arrow-key readout. */
export function SalesChart({ points }: { points: Point[] }) {
  const [active, setActive] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const id = useId();
  const max = niceMax(Math.max(0, ...points.flatMap((p) => [p.actual ?? 0, p.avg ?? 0, p.baseline ?? 0])));
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length <= 1 ? 0 : (i / (points.length - 1)) * iw);
  const y = (v: number) => PAD.top + ih - (v / max) * ih;

  const path = (key: "actual" | "avg" | "baseline") => {
    let d = "";
    points.forEach((p, i) => {
      const v = p[key];
      if (v === undefined) return;
      d += `${d && points[i - 1]?.[key] !== undefined ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    });
    return d;
  };

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || points.length === 0) return;
    const px = ((e.clientX - box.left) / box.width) * W;
    setActive(Math.max(0, Math.min(points.length - 1, Math.round(((px - PAD.left) / iw) * (points.length - 1)))));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") setActive((a) => Math.min(points.length - 1, (a ?? -1) + 1));
    else if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? points.length) - 1));
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  };

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const xTicks = points.length ? [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(t * (points.length - 1))) : [];
  const p = active !== null ? points[active] : null;
  const tipLeft = active !== null ? (x(active) / W) * 100 : 0;

  return (
    <div className="relative">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-pan-y select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cocoa-900"
        role="img"
        tabIndex={0}
        aria-labelledby={`${id}-t`}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setActive(null)}
        onKeyDown={key}
        onBlur={() => setActive(null)}
      >
        <title id={`${id}-t`}>Daily sales with a 7-day average and a baseline forecast. Use the arrow keys to read each day, or open the table view.</title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#2a1912" strokeOpacity={t === 0 ? 0.5 : 0.12} />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6a4a3a">
              {compact(t)}
            </text>
          </g>
        ))}
        {xTicks.map((i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} fontSize="11" fill="#6a4a3a">
            {dayLabel(points[i].date)}
          </text>
        ))}
        <path d={path("actual")} fill="none" stroke={SERIES.primary} strokeOpacity={0.35} strokeWidth={1.5} strokeLinejoin="round" />
        <path d={path("avg")} fill="none" stroke={SERIES.primary} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        <path d={path("baseline")} fill="none" stroke={SERIES.compare} strokeWidth={2} strokeDasharray="6 5" strokeLinecap="round" />
        {active !== null && (
          <g>
            <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + ih} stroke="#2a1912" strokeOpacity={0.45} />
            {p?.avg !== undefined && <circle cx={x(active)} cy={y(p.avg)} r={4.5} fill={SERIES.primary} stroke="#f0e2c8" strokeWidth={2} />}
            {p?.baseline !== undefined && <circle cx={x(active)} cy={y(p.baseline)} r={4.5} fill={SERIES.compare} stroke="#f0e2c8" strokeWidth={2} />}
          </g>
        )}
      </svg>
      <div aria-live="polite" className="sr-only">
        {p ? `${dayLabel(p.date)}: ${p.actual !== undefined ? `sales ${kes(p.actual)}, ` : ""}${p.avg !== undefined ? `7-day average ${kes(p.avg)}` : ""}${p.baseline !== undefined ? `baseline ${kes(p.baseline)}` : ""}` : ""}
      </div>
      {p && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-44 rounded-lg bg-cocoa-950 px-3 py-2 text-sm text-sand-50 shadow-lg"
          style={{ left: `${Math.min(Math.max(tipLeft, 14), 86)}%`, transform: "translateX(-50%)" }}
        >
          <p className="font-semibold">{dayLabel(p.date)}</p>
          {p.actual !== undefined && <p className="tabular-nums">Sales {kes(p.actual)}</p>}
          {p.avg !== undefined && <p className="tabular-nums">7-day average {kes(p.avg)}</p>}
          {p.baseline !== undefined && <p className="tabular-nums">Baseline {kes(p.baseline)}</p>}
        </div>
      )}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean; faint?: boolean }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-2">
          <svg width="22" height="8" aria-hidden>
            <line x1="1" x2="21" y1="4" y2="4" stroke={i.color} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={i.dashed ? "5 4" : undefined} strokeOpacity={i.faint ? 0.4 : 1} />
          </svg>
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Horizontal bars with the name on the left and the value on the right. One colour: length carries the value. */
export function BarList({ rows, format }: { rows: { key: string; label: string; value: number; note?: string }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium">{r.label}</span>
            <span className="shrink-0 tabular-nums">
              {format(r.value)}
              {r.note && <span className="text-bark"> ({r.note})</span>}
            </span>
          </div>
          <div className="mt-1 h-2.5 rounded-full bg-cocoa-900/10" role="presentation">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: SERIES.primary }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Seven columns for the weekday rhythm. The busiest day is labelled, the rest are readable on hover or in the table. */
export function Columns({ rows, format }: { rows: { label: string; value: number }[]; format: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const top = rows.reduce((best, r, i) => (r.value > rows[best].value ? i : best), 0);
  return (
    <div>
      <div className="flex h-40 items-end gap-2" role="list">
        {rows.map((r, i) => (
          <div key={r.label} role="listitem" className="flex h-full flex-1 flex-col justify-end text-center" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <span className="mb-1 text-xs tabular-nums">{hover === i || (hover === null && i === top) ? format(r.value) : " "}</span>
            <div className="rounded-t-md" style={{ height: `${Math.max(2, (r.value / max) * 100)}%`, background: SERIES.primary, opacity: hover === null || hover === i ? 1 : 0.55 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2 text-center text-xs text-bark">
        {rows.map((r) => (
          <span key={r.label} className="flex-1">
            {r.label.slice(0, 3)}
          </span>
        ))}
      </div>
    </div>
  );
}
