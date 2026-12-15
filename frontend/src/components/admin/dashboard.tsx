"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { AdjustStockModal } from "./product-modals-lazy";
import { PageHead, Sheet } from "./sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorNote, Loading } from "@/components/ui/states";
import { errorText } from "@/lib/api";
import { dateTime, kes, number } from "@/lib/format";
import type { Dashboard, Page, Product } from "@/lib/types";

function Line({ label, value, href, alert }: { label: string; value: string; href?: string; alert?: boolean }) {
  const text = href ? (
    <Link href={href} className="underline underline-offset-4">
      {label}
    </Link>
  ) : (
    label
  );
  return (
    <div className="flex items-baseline gap-2 py-1.5">
      <dt className="font-medium">{text}</dt>
      <span aria-hidden className="mb-1 flex-1 border-b-2 border-dotted border-cocoa-900/40" />
      <dd className={`font-display text-xl font-extrabold tabular-nums ${alert ? "rounded bg-warn-400 px-1.5" : ""}`}>{value}</dd>
    </div>
  );
}

export function DashboardView() {
  const stats = useSWR<Dashboard>("dashboard");
  const low = useSWR<Page<Product>>("products/low-stock?page_size=8");
  const [receiving, setReceiving] = useState<Product | null>(null);

  if (stats.error) return <ErrorNote message={errorText(stats.error)} onRetry={() => stats.mutate()} />;
  if (!stats.data) return <Loading label="Loading figures" />;
  const d = stats.data;
  const top = d.top_products_last_30_days;
  const most = Math.max(1, ...top.map((t) => t.units));

  return (
    <>
      <PageHead title="Dashboard" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Sheet title="Today at the counter">
          <dl>
            <Line label="Orders today" value={number(d.orders_today)} />
            <Line label="Orders waiting for payment" value={number(d.orders_pending)} href="/admin/orders?status=pending" />
            <Line label="Payments to check by hand" value={number(d.payments_needing_review)} href="/admin/payments?needs_review=true" alert={d.payments_needing_review > 0} />
            <Line label="Sales, last 30 days" value={kes(d.revenue_last_30_days)} />
          </dl>
        </Sheet>
        <Sheet title="Stock on the shelves">
          <dl>
            <Line label="Active products" value={number(d.products_active)} href="/admin/products" />
            <Line label="Running low" value={number(d.products_low_stock)} alert={d.products_low_stock > 0} />
            <Line label="Sold out" value={number(d.products_out_of_stock)} alert={d.products_out_of_stock > 0} />
            <Line label="Stock value at cost" value={kes(d.stock_value_at_cost)} />
          </dl>
        </Sheet>
        <Sheet title="Running low">
          {low.data && low.data.results.length === 0 ? (
            <p className="py-4 text-bark">Nothing is below its reorder level.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-dotted divide-cocoa-900/40">
              {(low.data?.results ?? []).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                  <span>
                    <span className="block font-semibold">{p.name}</span>
                    <span className="text-sm text-bark tabular-nums">
                      {p.stock_on_hand} left, reorder at {p.reorder_level}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {p.stock_on_hand === 0 && <Badge tone="bad">Sold out</Badge>}
                    <Button variant="dark" size="sm" onClick={() => setReceiving(p)}>
                      Receive stock
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Sheet>
        <Sheet title="Best sellers, last 30 days">
          {top.length === 0 ? (
            <p className="py-4 text-bark">No sales in the last 30 days yet.</p>
          ) : (
            <ol className="flex flex-col gap-2.5">
              {top.map((t) => (
                <li key={t.sku}>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-semibold">{t.name}</span>
                    <span className="tabular-nums">{number(t.units)} sold</span>
                  </div>
                  <div className="mt-1 h-3 rounded-sm bg-sand-200" role="presentation">
                    <div className="h-3 rounded-sm bg-cocoa-800" style={{ width: `${Math.max(3, (t.units / most) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Sheet>
      </div>
      <p className="mt-3 text-sm text-latte">Figures refresh about once a minute. Last updated {dateTime(d.generated_at)}.</p>
      {receiving && <AdjustStockModal product={receiving} initialReason="purchase" onClose={() => setReceiving(null)} />}
    </>
  );
}
