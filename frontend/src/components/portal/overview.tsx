"use client";

import { CircleDollarSign, Clock3, PackageCheck, Receipt, ShoppingBag, XCircle, CheckCircle2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Bars, Card, Delta, Gauge, PerformanceChart, Skeleton, StatCard, changePct } from "@/components/admin/console";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorNote } from "@/components/ui/states";
import { errorText } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateTime, kes, number } from "@/lib/format";
import type { MyAnalytics } from "@/lib/types";

const RANGES: Record<number, string> = { 30: "Last 30 days", 90: "Last 90 days", 365: "Last year" };

const ACTIVITY: Record<string, { text: string; Icon: LucideIcon; tone: string }> = {
  order_placed: { text: "You placed", Icon: ShoppingBag, tone: "text-latte" },
  order_paid: { text: "Paid", Icon: CheckCircle2, tone: "text-tq-300" },
  order_fulfilled: { text: "Fulfilled", Icon: PackageCheck, tone: "text-tq-300" },
  order_cancelled: { text: "Cancelled", Icon: XCircle, tone: "text-danger-400" },
  payment_success: { text: "M-Pesa payment received for", Icon: CircleDollarSign, tone: "text-tq-300" },
  payment_pending: { text: "Waiting for your M-Pesa prompt on", Icon: Clock3, tone: "text-warn-400" },
  payment_failed: { text: "M-Pesa payment failed for", Icon: XCircle, tone: "text-danger-400" },
};

function Loading() {
  return (
    <div role="status" aria-label="Loading your overview" className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}</div>
      <div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-72 lg:col-span-2" /><Skeleton className="h-72" /></div>
      <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-56" />)}</div>
    </div>
  );
}

/** A customer's overview: what they spent, what is still unpaid, and what has been happening to their orders. */
export function Overview() {
  const [days, setDays] = useState(90);
  const { data, error, mutate } = useSWR<MyAnalytics>(`analytics/me?days=${days}`, { keepPreviousData: true });

  if (error && !data) return <ErrorNote message={errorText(error)} onRetry={() => mutate()} />;
  if (!data) return <Loading />;

  const k = data.kpis;
  if (data.activity.length === 0) {
    return (
      <EmptyState title="Your overview starts with your first order" action={<ButtonLink href="/">Start shopping</ButtonLink>}>
        Spending, favourite products and the progress of every payment will show up here.
      </EmptyState>
    );
  }

  const count = (s: string) => data.status.find((x) => x.status === s)?.count ?? 0;
  const live = data.status.reduce((sum, x) => sum + (x.status === "cancelled" ? 0 : x.count), 0);
  const settled = count("paid") + count("fulfilled");
  const settledPct = live ? Math.round((settled / live) * 100) : 0;
  const recent = data.activity.slice(0, 6);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-extrabold tracking-tight">Overview</h1>
        <label className="text-sm">
          <span className="sr-only">Period</span>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="min-h-10 rounded-lg border border-cocoa-600 bg-cocoa-800 px-3 text-sm font-semibold text-sand-50">
            {Object.entries(RANGES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Spent" value={kes(k.spent)} Icon={CircleDollarSign} href="/orders">
          <Delta pct={k.change_pct ?? changePct(Number(k.spent), Number(k.previous_spent))} label="on the period before" />
        </StatCard>
        <StatCard label="Paid orders" value={number(k.orders)} Icon={Receipt} href="/orders">
          <p className="text-sm text-latte">{number(k.units)} items bought</p>
        </StatCard>
        <StatCard label="Average order" value={kes(k.average_order)} Icon={ShoppingBag} href="/orders">
          <p className="text-sm text-latte">{k.cancelled_orders} cancelled in this period</p>
        </StatCard>
        <StatCard label="Waiting for payment" value={number(k.open_orders)} Icon={Clock3} href="/orders?status=pending">
          <p className="text-sm text-latte">{k.open_orders ? `${kes(k.open_total)} still to pay` : "Nothing to pay"}</p>
        </StatCard>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card title="Spending by month" className="lg:col-span-2">
          <PerformanceChart label="Spending by month" rows={data.monthly.map((m) => ({ label: m.label, revenue: Number(m.spent), orders: m.orders }))} />
          <p className="mt-1 text-sm text-latte">Paid and fulfilled orders, last six months.</p>
        </Card>
        <Card title="Order progress">
          <Gauge pct={settledPct} label="of your orders are paid" />
          <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
            {data.status.map((s) => (
              <div key={s.status} className="rounded-lg bg-cocoa-800 px-2 py-2">
                <dd className="font-display text-xl font-extrabold tabular-nums">{s.count}</dd>
                <dt className="text-xs text-latte">{s.label}</dt>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card title="What you buy most">
          {data.top_products.length ? (
            <Bars rows={data.top_products.map((p) => ({ key: String(p.product_id), label: p.name, value: Number(p.spent), note: `${p.units} bought` }))} format={kes} />
          ) : (
            <p className="py-4 text-latte">No paid orders in this period.</p>
          )}
        </Card>
        <Card title="Where your money goes">
          {data.categories.length ? (
            <Bars rows={data.categories.map((c) => ({ key: c.name, label: c.name, value: Number(c.spent), note: `${c.share_pct}%` }))} format={kes} />
          ) : (
            <p className="py-4 text-latte">No paid orders in this period.</p>
          )}
        </Card>
        <Card title="Recent activity" action={<Link href="/orders" className="text-sm font-semibold text-sand-100 underline-offset-4 hover:underline">All orders</Link>}>
          <ol className="flex flex-col divide-y divide-cocoa-700/70">
            {recent.map((e, i) => {
              const a = ACTIVITY[e.kind] ?? ACTIVITY.order_placed;
              return (
                <li key={`${e.kind}-${e.order_id}-${i}`}>
                  <Link href={`/orders/${e.order_id}`} className="flex items-center gap-3 py-2.5 text-sm hover:text-tq-300">
                    <a.Icon aria-hidden className={cn("h-[18px] w-[18px] shrink-0", a.tone)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{a.text} <strong>{e.reference}</strong></span>
                      <span className="text-xs text-latte">{dateTime(e.at)}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{kes(e.amount)}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </Card>
      </div>
    </div>
  );
}
