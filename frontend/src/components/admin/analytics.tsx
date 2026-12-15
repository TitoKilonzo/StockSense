"use client";

import { Download, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { BarList, Columns, Legend, SERIES, SalesChart, type Point } from "./charts";
import { DataTable, PageHead, Sheet } from "./sheet";
import { Badge } from "@/components/ui/badge";
import { ErrorNote, Loading } from "@/components/ui/states";
import { errorText } from "@/lib/api";
import { cn } from "@/lib/cn";
import { kes, number } from "@/lib/format";
import type { AnalyticsOverview, Kpi, StockCover } from "@/lib/types";

const RANGES = [7, 30, 90, 365] as const;
const RANGE_LABEL: Record<number, string> = { 7: "7 days", 30: "30 days", 90: "90 days", 365: "1 year" };

function Change({ kpi }: { kpi: Kpi }) {
  if (kpi.change_pct === null) return <p className="text-sm text-bark">Period before: {kpi.previous}%</p>;
  const up = kpi.change_pct >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <div className="text-sm">
      <p className="flex items-center gap-1 font-semibold tabular-nums">
        <Icon aria-hidden className="h-4 w-4" />
        {up ? "Up" : "Down"} {Math.abs(kpi.change_pct)}%
      </p>
      <p className="text-bark">on the period before</p>
    </div>
  );
}

function KpiTile({ label, value, kpi }: { label: string; value: string; kpi: Kpi }) {
  return (
    <div className="rounded-xl bg-sand-100 p-4 text-cocoa-900">
      <p className="text-sm font-medium text-bark">{label}</p>
      <p className="my-1 font-display text-3xl font-extrabold tabular-nums">{value}</p>
      <Change kpi={kpi} />
    </div>
  );
}

function CoverTable({ rows, caption, empty }: { rows: StockCover[]; caption: string; empty: string }) {
  if (rows.length === 0) return <p className="py-4 text-bark">{empty}</p>;
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(r) => r.product_id}
      columns={[
        { header: "Product", cell: (r) => <span className="font-semibold">{r.name}</span> },
        { header: "On hand", right: true, cell: (r) => number(r.stock_on_hand) },
        { header: "Sells per day", right: true, cell: (r) => r.units_per_day },
        { header: "Days of cover", right: true, cell: (r) => (r.days_of_cover === null ? "No sales" : r.days_of_cover) },
        { header: "Cash tied up", right: true, cell: (r) => kes(r.stock_value_at_cost) },
      ]}
    />
  );
}

export function AnalyticsView() {
  const [days, setDays] = useState<number>(90);
  const [table, setTable] = useState(false);
  const { data, error, isLoading, mutate } = useSWR<AnalyticsOverview>(`analytics/overview?days=${days}`, { keepPreviousData: true });

  const head = (
    <PageHead
      title="Analytics"
      action={
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Period" className="flex rounded-lg bg-cocoa-800 p-1">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={days === r}
                onClick={() => setDays(r)}
                className={cn("rounded-md px-3 py-1.5 text-sm font-semibold", days === r ? "bg-sand-100 text-cocoa-900" : "text-sand-100 hover:bg-cocoa-700")}
              >
                {RANGE_LABEL[r]}
              </button>
            ))}
          </div>
          {(["daily", "products"] as const).map((ds) => (
            <a
              key={ds}
              href={`/api/v1/analytics/export?dataset=${ds}&days=${days}`}
              download={`stocksense-${ds}-${days}d.csv`}
              className="flex items-center gap-1.5 rounded-lg border border-latte/50 px-3 py-1.5 text-sm font-semibold hover:bg-cocoa-800"
            >
              <Download aria-hidden className="h-4 w-4" />
              {ds === "daily" ? "Download daily sales" : "Download products"}
            </a>
          ))}
        </div>
      }
    />
  );

  if (error && !data) return (<>{head}<ErrorNote message={errorText(error)} onRetry={() => mutate()} /></>);
  if (!data) return (<>{head}<Loading label="Crunching the numbers" /></>);

  const d = data;
  const sales = d.daily.map((p) => Number(p.revenue));
  const noSales = sales.every((v) => v === 0);
  const points: Point[] = [
    // Today is still in progress, so drawing it would show a false crash to zero.
    ...d.daily.map((p) => (p.date === d.end ? { date: p.date } : { date: p.date, actual: Number(p.revenue), avg: Number(p.revenue_avg7) })),
    ...d.forecast.map((p) => ({ date: p.date, baseline: Number(p.revenue) })),
  ];
  const inv = d.inventory;

  return (
    <div className={cn(isLoading && "opacity-70 transition-opacity")}>
      {head}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile label="Sales" value={kes(d.kpis.revenue.value)} kpi={d.kpis.revenue} />
        <KpiTile label="Orders" value={number(d.kpis.orders.value)} kpi={d.kpis.orders} />
        <KpiTile label="Average order" value={kes(d.kpis.average_order_value.value)} kpi={d.kpis.average_order_value} />
        <KpiTile label="Estimated margin" value={`${d.kpis.estimated_margin_pct.value}%`} kpi={d.kpis.estimated_margin_pct} />
      </div>
      <p className="mb-4 text-sm text-latte">Margin uses today&apos;s cost prices, so treat it as an estimate. Only paid and fulfilled orders count.</p>

      <div className="grid gap-4 lg:grid-cols-2">
        <Sheet
          className="lg:col-span-2"
          title="Sales per day"
          action={
            <button type="button" aria-pressed={table} onClick={() => setTable((t) => !t)} className="rounded-lg border border-cocoa-900/40 px-3 py-1 text-sm font-semibold hover:bg-sand-200">
              {table ? "Show chart" : "Show table"}
            </button>
          }
        >
          {noSales ? (
            <p className="py-6 text-bark">No paid orders in this period yet. Sales will appear here once customers pay.</p>
          ) : table ? (
            <div className="max-h-80 overflow-y-auto">
              <DataTable
                caption="Sales per day"
                rows={[...d.daily].reverse()}
                rowKey={(r) => r.date}
                columns={[
                  { header: "Day", cell: (r) => r.date },
                  { header: "Sales", right: true, cell: (r) => kes(r.revenue) },
                  { header: "7-day average", right: true, cell: (r) => kes(r.revenue_avg7) },
                  { header: "Orders", right: true, cell: (r) => r.orders },
                  { header: "Units", right: true, cell: (r) => r.units },
                ]}
              />
            </div>
          ) : (
            <>
              <Legend
                items={[
                  { label: "Daily sales", color: SERIES.primary, faint: true },
                  { label: "7-day average", color: SERIES.primary },
                  { label: "Next 14 days: baseline, not the ML model", color: SERIES.compare, dashed: true },
                ]}
              />
              <SalesChart points={points} />
              <p className="mt-2 text-sm text-bark">Today is left out until it ends. The baseline repeats each weekday&apos;s average from the last four weeks. The forecasting model has to beat it.</p>
            </>
          )}
        </Sheet>

        <Sheet title="Busiest weekdays">
          <Columns rows={d.weekday.map((w) => ({ label: w.label, value: Math.round(Number(w.average_revenue)) }))} format={kes} />
          <p className="mt-2 text-sm text-bark">Average sales for each weekday in this period.</p>
        </Sheet>

        <Sheet title="Sales by category">
          {d.categories.length === 0 ? <p className="py-4 text-bark">No category sales yet.</p> : (
            <BarList rows={d.categories.map((c) => ({ key: c.name, label: c.name, value: Number(c.revenue), note: `${c.share_pct}%` }))} format={kes} />
          )}
        </Sheet>

        <Sheet title="Best sellers">
          {d.top_products.length === 0 ? <p className="py-4 text-bark">No product sales yet.</p> : (
            <BarList rows={d.top_products.slice(0, 8).map((p) => ({ key: p.sku, label: p.name, value: Number(p.revenue), note: `${p.units} sold` }))} format={kes} />
          )}
        </Sheet>

        <div className="flex min-w-0 flex-col gap-4">
          <Sheet title="Which products carry the shop">
            <p className="mb-3 text-sm text-bark">Class A products make the first 80% of sales. Keep these in stock above all.</p>
            <dl className="grid grid-cols-3 gap-3">
              {d.abc.map((c) => (
                <div key={c.class} className="rounded-lg bg-sand-50 p-3">
                  <dt className="font-bold">Class {c.class}</dt>
                  <dd className="font-display text-2xl font-extrabold tabular-nums">{c.share_pct}%</dd>
                  <dd className="text-sm text-bark">of sales from {c.products} {c.products === 1 ? "product" : "products"}</dd>
                </div>
              ))}
            </dl>
          </Sheet>

          <Sheet title="Stock health">
            <ul className="grid grid-cols-2 gap-3 text-sm">
              {([
                ["stockout_risk", "May run out before restock", "bad"],
                ["healthy", "Healthy", "good"],
                ["overstock", "More than 90 days of stock", "warn"],
                ["no_recent_sales", "No sales in 60 days", "warn"],
              ] as const).map(([k, label, tone]) => (
                <li key={k} className="flex items-center justify-between gap-2 rounded-lg bg-sand-50 p-3">
                  <span>{label}</span>
                  <Badge tone={tone}>{inv.counts[k]}</Badge>
                </li>
              ))}
            </ul>
          </Sheet>

        </div>

        <Sheet className="lg:col-span-2" title="Reorder soon">
          <p className="mb-2 text-sm text-bark">These will sell out before a new delivery could arrive, going by the last 30 days of sales.</p>
          <CoverTable rows={inv.at_risk} caption="Products at risk of selling out" empty="Nothing is at risk of selling out." />
        </Sheet>

        <Sheet className="lg:col-span-2" title="Cash sitting on shelves">
          <p className="mb-2 text-sm text-bark">Slow movers, largest stock value first. Consider a discount or a smaller next order.</p>
          <CoverTable rows={inv.tied_up_cash} caption="Slow-moving stock" empty="No slow-moving stock." />
        </Sheet>
      </div>
    </div>
  );
}
