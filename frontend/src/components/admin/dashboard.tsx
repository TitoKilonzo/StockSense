"use client";

import { Boxes, ShoppingBag, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Card, Delta, Gauge, PerformanceChart, Skeleton, StatCard, changePct } from "./console";
import { AdjustStockModal } from "./product-modals-lazy";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/states";
import { errorText } from "@/lib/api";
import { dateTime, kes, number } from "@/lib/format";
import type { Dashboard, Page, Product } from "@/lib/types";

const RANGES = { 12: "This year", 6: "Last 6 months", 3: "Last 3 months" } as const;

function Row({ label, value, href, alert }: { label: string; value: string; href?: string; alert?: boolean }) {
  return (
    <div className="flex items-baseline gap-2 py-1.5">
      <dt className="text-sand-100">{href ? <Link href={href} className="underline underline-offset-4">{label}</Link> : label}</dt>
      <span aria-hidden className="mb-1 flex-1 border-b border-cocoa-700/70" />
      <dd className={`font-display text-lg font-extrabold tabular-nums ${alert ? "rounded bg-warn-400 px-1.5 text-cocoa-950" : ""}`}>{value}</dd>
    </div>
  );
}

function Bars({ rows, format }: { rows: { key: string; label: string; value: number; note: string }[]; format: (n: number) => string }) {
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

function Loading() {
  return (
    <div role="status" aria-label="Loading figures" className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}</div>
      <div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-72 lg:col-span-2" /><Skeleton className="h-72" /></div>
      <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-56" />)}</div>
    </div>
  );
}

export function DashboardView() {
  const stats = useSWR<Dashboard>("dashboard");
  const low = useSWR<Page<Product>>("products/low-stock?page_size=8");
  const [receiving, setReceiving] = useState<Product | null>(null);
  const [months, setMonths] = useState<keyof typeof RANGES>(12);

  if (stats.error) return <ErrorNote message={errorText(stats.error)} onRetry={() => stats.mutate()} />;
  if (!stats.data) return <Loading />;
  const d = stats.data;
  const revenue = Number(d.revenue_last_30_days);
  const healthy = d.stock_health.healthy;
  const healthPct = d.products_active ? Math.round((healthy / d.products_active) * 100) : 0;
  const rows = d.monthly.slice(-months).map((m) => ({ label: m.label, revenue: Number(m.revenue), orders: m.orders }));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Sales, last 30 days" value={kes(revenue)} Icon={Wallet} href={d.revenue_last_30_days ? "/admin/analytics" : "/admin/orders"}>
          <Delta pct={changePct(revenue, Number(d.previous_revenue_30_days))} label="on the 30 days before" />
        </StatCard>
        <StatCard label="Active products" value={number(d.products_active)} Icon={Boxes} href="/admin/products">
          <p className="text-sm text-latte">{d.products_low_stock} running low, {d.products_out_of_stock} sold out</p>
        </StatCard>
        <StatCard label="Orders, last 30 days" value={number(d.orders_last_30_days)} Icon={ShoppingBag} href="/admin/orders">
          <Delta pct={changePct(d.orders_last_30_days, d.orders_previous_30_days)} label="on the 30 days before" />
        </StatCard>
        <StatCard label="Customers" value={number(d.customers_total)} Icon={Users} href="/admin/users">
          <p className="text-sm text-latte">{d.customers_new_30_days} joined in 30 days</p>
        </StatCard>
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-3">
        <Card
          title="Sales performance"
          className="lg:col-span-2"
          action={
            <label className="text-sm">
              <span className="sr-only">Period</span>
              <select value={months} onChange={(e) => setMonths(Number(e.target.value) as keyof typeof RANGES)} className="min-h-10 rounded-lg border border-cocoa-600 bg-cocoa-800 px-3 text-sm font-semibold text-sand-50">
                {Object.entries(RANGES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          }
        >
          <PerformanceChart rows={rows} />
          <p className="mt-1 text-sm text-latte">Revenue per month from orders that were not cancelled.</p>
        </Card>

        <Card title="Stock health">
          <Gauge pct={healthPct} label="of products are comfortably stocked" />
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[["Healthy", healthy], ["Running low", d.stock_health.low], ["Sold out", d.stock_health.out]].map(([l, v]) => (
              <div key={l} className="rounded-md bg-cocoa-800/70 px-2 py-2">
                <dd className="font-display text-xl font-extrabold tabular-nums">{v}</dd>
                <dt className="text-xs text-latte">{l}</dt>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-3">
        <Card title="Today at the counter">
          <dl>
            <Row label="Orders today" value={number(d.orders_today)} />
            <Row label="Waiting for payment" value={number(d.orders_pending)} href="/admin/orders?status=pending" />
            <Row label="Payments to check" value={number(d.payments_needing_review)} href="/admin/payments?needs_review=true" alert={d.payments_needing_review > 0} />
            <Row label="Stock value at cost" value={kes(d.stock_value_at_cost)} />
          </dl>
        </Card>
        <Card title="Sales by category">
          {d.sales_by_category.length === 0 ? (
            <p className="py-4 text-latte">No sales in the last 30 days yet.</p>
          ) : (
            <Bars rows={d.sales_by_category.map((c) => ({ key: c.name, label: c.name, value: Number(c.revenue), note: `${c.share_pct}%` }))} format={kes} />
          )}
        </Card>
        <Card title="Best sellers">
          {d.top_products_last_30_days.length === 0 ? (
            <p className="py-4 text-latte">No sales in the last 30 days yet.</p>
          ) : (
            <Bars rows={d.top_products_last_30_days.map((t) => ({ key: t.sku, label: t.name, value: t.units, note: "sold" }))} format={number} />
          )}
        </Card>
      </div>

      <Card title="Running low">
        {low.data && low.data.results.length === 0 ? (
          <p className="py-2 text-latte">Nothing is below its reorder level.</p>
        ) : (
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {(low.data?.results ?? []).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 border-b border-cocoa-700/70 py-2.5 last:border-0">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="text-sm text-latte tabular-nums">{p.stock_on_hand} left, reorder at {p.reorder_level}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {p.stock_on_hand === 0 && <Badge tone="bad">Sold out</Badge>}
                  <Button variant="secondary" size="sm" onClick={() => setReceiving(p)}>Receive stock</Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-sm text-latte">Figures refresh about once a minute. Last updated {dateTime(d.generated_at)}.</p>
      {receiving && <AdjustStockModal product={receiving} initialReason="purchase" onClose={() => setReceiving(null)} />}
    </div>
  );
}
