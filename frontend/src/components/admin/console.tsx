"use client";

import { ArrowUpRight, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { kes } from "@/lib/format";

/** A dark console card: the dashboard's counterpart to the sand sheets used on list pages. */
export function Card({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-xl border border-cocoa-700/80 bg-cocoa-900/70 p-4 text-sand-50 sm:p-5", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="font-display text-lg font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-2xl bg-cocoa-800/70", className)} />;
}

/** Percentage change from `previous` to `current`, or null when there was nothing before to compare with. */
export function changePct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function Delta({ pct, label }: { pct: number | null; label: string }) {
  if (pct === null) return <p className="text-sm text-latte">Nothing to compare yet</p>;
  const up = pct >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-latte">
      <span className={cn("inline-flex items-center gap-1 font-semibold", up ? "text-tq-300" : "text-danger-400")}>
        <Icon aria-hidden className="h-4 w-4" />
        {up ? "Up" : "Down"} {Math.abs(pct)}%
      </span>
      {label}
    </p>
  );
}

export function StatCard({ label, value, Icon, href, children }: { label: string; value: string; Icon: LucideIcon; href: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-cocoa-700/80 bg-cocoa-900/70 p-4 text-sand-50">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-latte">{label}</p>
        <span className="grid h-8 w-8 place-items-center rounded-md bg-cocoa-800 text-tq-300">
          <Icon aria-hidden className="h-[18px] w-[18px]" />
        </span>
      </div>
      <p className="truncate font-display text-[1.7rem] font-extrabold leading-none tabular-nums">{value}</p>
      {children}
      <Link href={href} className="mt-auto inline-flex items-center gap-1 pt-1 text-sm font-semibold text-sand-100 underline-offset-4 hover:underline">
        View more <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${+(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

/** Monthly revenue as bars. One measure, one axis; hover or focus a bar for the month's revenue and orders. */
export function PerformanceChart({ rows, label = "Revenue by month" }: { rows: { label: string; revenue: number; orders: number }[]; label?: string }) {
  const [hot, setHot] = useState<number | null>(null);
  const W = 600, H = 230, LEFT = 44, TOP = 12, BOTTOM = 28;
  const max = Math.max(1, ...rows.map((r) => r.revenue));
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const plotH = H - TOP - BOTTOM;
  const slot = (W - LEFT) / Math.max(1, rows.length);
  const bar = Math.min(26, slot * 0.55);
  const y = (v: number) => TOP + plotH - (v / top) * plotH;
  const active = hot === null ? null : rows[hot];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={LEFT} x2={W} y1={y(top * f)} y2={y(top * f)} stroke="#51352a" strokeDasharray={f === 0 ? undefined : "3 5"} />
            <text x={LEFT - 8} y={y(top * f) + 4} textAnchor="end" fontSize="11" fill="#c9ae86">{compact(top * f)}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const x = LEFT + slot * i + (slot - bar) / 2;
          const h = Math.max(r.revenue > 0 ? 3 : 0, (r.revenue / top) * plotH);
          return (
            <g key={i}>
              <rect x={LEFT + slot * i} y={TOP} width={slot} height={plotH + BOTTOM} fill="transparent" tabIndex={0} role="img" aria-label={`${r.label}: ${kes(r.revenue)}, ${r.orders} orders`}
                onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(i)} onBlur={() => setHot(null)} />
              <rect x={x} y={TOP + plotH - h} width={bar} height={h} rx="4" fill={hot === i ? "#7df0e6" : "#25dccd"} opacity={hot === null || hot === i ? 1 : 0.55} pointerEvents="none" />
              <text x={x + bar / 2} y={H - 8} textAnchor="middle" fontSize="11" fill={hot === i ? "#faf3e4" : "#c9ae86"}>{r.label}</text>
            </g>
          );
        })}
      </svg>
      {active && hot !== null && (
        <div role="status" className="pointer-events-none absolute top-1 rounded-lg border border-cocoa-600 bg-cocoa-950 px-3 py-2 text-sm shadow-xl"
          style={{ left: `${Math.min(70, Math.max(2, ((LEFT + slot * hot) / W) * 100 - 6))}%` }}>
          <p className="font-semibold">{active.label}</p>
          <p className="tabular-nums">{kes(active.revenue)}</p>
          <p className="text-latte">{active.orders} orders</p>
        </div>
      )}
    </div>
  );
}

/** A half-circle of tick marks that fills as the share rises. */
export function Gauge({ pct, label }: { pct: number; label: string }) {
  const id = useId();
  const TICKS = 36;
  const filled = Math.round((Math.min(100, Math.max(0, pct)) / 100) * TICKS);
  const cx = 110, cy = 105, r1 = 62, r2 = 88;
  return (
    <figure className="flex flex-col items-center">
      <svg viewBox="0 0 220 120" role="img" aria-labelledby={id} className="w-full max-w-[16rem]">
        <title id={id}>{`${pct}% ${label}`}</title>
        {Array.from({ length: TICKS }, (_, i) => {
          const a = Math.PI * (1 - i / (TICKS - 1));
          return <line key={i} x1={cx + r1 * Math.cos(a)} y1={cy - r1 * Math.sin(a)} x2={cx + r2 * Math.cos(a)} y2={cy - r2 * Math.sin(a)} strokeWidth="5" strokeLinecap="round" stroke={i < filled ? "#25dccd" : "#51352a"} />;
        })}
        <text x={cx} y={cy - 6} textAnchor="middle" fontSize="30" fontWeight="800" fill="#faf3e4" className="font-display">{pct}%</text>
      </svg>
      <figcaption className="-mt-1 text-center text-sm text-latte">{label}</figcaption>
    </figure>
  );
}

/** The shop's local time, ticking each second. Renders nothing until mounted so server and browser never disagree. */
export function Clock({ className }: { className?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const every = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, []);
  if (!now) return <div className={cn("h-[68px]", className)} />;
  const zone = { timeZone: "Africa/Nairobi" } as const;
  return (
    <div className={className}>
      <p className="font-display text-2xl font-extrabold tabular-nums">{now.toLocaleTimeString("en-GB", { ...zone, hour: "2-digit", minute: "2-digit", second: "2-digit" })}</p>
      <p className="text-xs text-latte">{now.toLocaleDateString("en-GB", { ...zone, weekday: "long", day: "numeric", month: "long" })}</p>
    </div>
  );
}

/** Ranked horizontal bars: a name, a value and a short note, scaled to the largest. */
export function Bars({ rows, format }: { rows: { key: string; label: string; value: number; note: string }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold">{r.label}</span>
            <span className="shrink-0 tabular-nums text-latte">{format(r.value)} · {r.note}</span>
          </div>
          <div className="mt-1.5 h-2 rounded-full bg-cocoa-800" role="presentation">
            <div className="h-2 rounded-full bg-tq-400" style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}
