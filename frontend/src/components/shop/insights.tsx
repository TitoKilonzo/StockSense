"use client";

import { CheckCircle2, CircleDollarSign, PackageCheck, Receipt, ShoppingBag, XCircle, Clock3, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import useSWR from "swr";
import { BarList, Columns } from "@/components/admin/charts";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { ButtonLink } from "@/components/ui/button";
import { errorText } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateTime, kes } from "@/lib/format";
import type { MyAnalytics } from "@/lib/types";

const RANGES: Record<number, string> = { 30: "30 days", 90: "90 days", 365: "1 year" };

const ACTIVITY: Record<string, { text: string; Icon: LucideIcon; tone: string }> = {
  order_placed: { text: "You placed", Icon: ShoppingBag, tone: "text-cocoa-900" },
  order_paid: { text: "Paid", Icon: CheckCircle2, tone: "text-cocoa-900" },
  order_fulfilled: { text: "Fulfilled", Icon: PackageCheck, tone: "text-cocoa-900" },
  order_cancelled: { text: "Cancelled", Icon: XCircle, tone: "text-danger-700" },
  payment_success: { text: "M-Pesa payment received for", Icon: CircleDollarSign, tone: "text-cocoa-900" },
  payment_pending: { text: "Waiting for your M-Pesa prompt on", Icon: Clock3, tone: "text-warn-700" },
  payment_failed: { text: "M-Pesa payment did not go through for", Icon: XCircle, tone: "text-danger-700" },
};

function Panel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-xl bg-sand-100 p-5 text-cocoa-900", className)}>
      <h2 className="mb-3 font-display text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Tile({ label, value, note, Icon }: { label: string; value: string; note?: ReactNode; Icon: LucideIcon }) {
  return (
    <div className="min-w-0 rounded-xl bg-sand-100 p-4 text-cocoa-900">
      <p className="flex items-center gap-2 text-sm font-semibold text-bark">
        <Icon aria-hidden className="h-4 w-4" /> {label}
      </p>
      <p className="mt-1 truncate font-display text-2xl font-extrabold tabular-nums">{value}</p>
      {note && <p className="mt-0.5 text-sm text-bark">{note}</p>}
    </div>
  );
}

function Change({ pct }: { pct: number | null }) {
  if (pct === null) return <>No spending in the period before</>;
  if (pct === 0) return <>Same as the period before</>;
  return (
    <span>
      {pct > 0 ? "Up" : "Down"} {Math.abs(pct)}% on the period before
    </span>
  );
}

/** A customer's own purchasing dashboard: spending, favourites, order status and a feed of what is happening. */
export function Insights() {
  const [days, setDays] = useState(90);
  const { data, error, isLoading, mutate } = useSWR<MyAnalytics>(`analytics/me?days=${days}`, { keepPreviousData: true });

  if (error && !data) return <ErrorNote message={errorText(error)} onRetry={() => mutate()} />;
  if (isLoading || !data) return <Loading tone="sand" label="Loading your purchase insights" />;

  const k = data.kpis;
  const nothingYet = data.activity.length === 0;

  return (
    <section aria-labelledby="insights-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="insights-title" className="font-display text-2xl font-bold">Your purchases</h2>
        <div role="group" aria-label="Time range" className="flex gap-1 rounded-lg bg-cocoa-800 p-1">
          {Object.entries(RANGES).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={days === Number(value)}
              onClick={() => setDays(Number(value))}
              className={cn("min-h-9 rounded-md px-3 text-sm font-semibold", days === Number(value) ? "bg-sand-100 text-cocoa-900" : "text-sand-100 hover:bg-cocoa-700")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {nothingYet ? (
        <EmptyState title="Your insights start with your first order" action={<ButtonLink href="/">Start shopping</ButtonLink>}>
          Spending, favourite products and the progress of each payment will appear here.
        </EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile Icon={CircleDollarSign} label="Spent" value={kes(k.spent)} note={<Change pct={k.change_pct} />} />
            <Tile Icon={Receipt} label="Paid orders" value={String(k.orders)} note={`${k.units} items`} />
            <Tile Icon={ShoppingBag} label="Average order" value={kes(k.average_order)} />
            <Tile Icon={Clock3} label="Awaiting payment" value={String(k.open_orders)} note={k.open_orders ? `${kes(k.open_total)} to pay` : "Nothing to pay"} />
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Spending by month">
              <Columns rows={data.monthly.map((m) => ({ label: m.label, value: Number(m.spent) }))} format={kes} />
              <p className="mt-2 text-sm text-bark">Paid and fulfilled orders, last six months.</p>
            </Panel>

            <Panel title="Order progress">
              <ul className="grid grid-cols-2 gap-2">
                {data.status.map((s) => (
                  <li key={s.status} className="rounded-lg bg-sand-50 px-3 py-2">
                    <span className="block font-display text-xl font-extrabold tabular-nums">{s.count}</span>
                    <span className="text-sm text-bark">{s.label}</span>
                  </li>
                ))}
              </ul>
              <Link href="/orders" className="mt-3 inline-block text-sm font-semibold underline underline-offset-4">See every order and receipt</Link>
            </Panel>

            <Panel title="What you buy most">
              {data.top_products.length ? (
                <BarList rows={data.top_products.map((p) => ({ key: String(p.product_id), label: p.name, value: Number(p.spent), note: `${p.units} bought` }))} format={kes} />
              ) : (
                <p className="text-sm text-bark">No paid orders in this period.</p>
              )}
            </Panel>

            <Panel title="Where your money goes">
              {data.categories.length ? (
                <BarList rows={data.categories.map((c) => ({ key: c.name, label: c.name, value: Number(c.spent), note: `${c.share_pct}%` }))} format={kes} />
              ) : (
                <p className="text-sm text-bark">No paid orders in this period.</p>
              )}
            </Panel>
          </div>

          <Panel title="Recent activity">
            <ol className="flex flex-col divide-y divide-dotted divide-cocoa-900/40">
              {data.activity.map((e, i) => {
                const a = ACTIVITY[e.kind] ?? ACTIVITY.order_placed;
                return (
                  <li key={`${e.kind}-${e.order_id}-${i}`}>
                    <Link href={`/orders/${e.order_id}`} className="flex items-center gap-3 py-2.5 hover:underline underline-offset-4">
                      <a.Icon aria-hidden className={cn("h-5 w-5 shrink-0", a.tone)} />
                      <span className="min-w-0 flex-1">
                        <span className="block">{a.text} <strong>{e.reference}</strong></span>
                        <span className="text-sm text-bark">{dateTime(e.at)}</span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">{kes(e.amount)}</span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </Panel>
        </>
      )}
    </section>
  );
}
