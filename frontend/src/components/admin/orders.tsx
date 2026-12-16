"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { DataTable, PageHead, Sheet, Toolbar } from "./sheet";
import { Receipt } from "@/components/shop/receipt";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { api, errorText, withQuery } from "@/lib/api";
import { dateTime, kes, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from "@/lib/format";
import { useDebounced, useInvalidate, usePage, usePaged } from "@/lib/hooks";
import type { Order, OrderStatus, Page, Payment } from "@/lib/types";

const PAGE_SIZE = 20;
export const statusTone = (s: OrderStatus) => (s === "cancelled" ? "bad" : s === "pending" ? "warn" : "good");

export function OrdersView() {
  const initial = useSearchParams().get("status") ?? "";
  const [text, setText] = useState("");
  const [status, setStatus] = useState(initial);
  const search = useDebounced(text.trim());
  const [page, setPage] = usePage(`${search}|${status}`);
  const { rows, count, error, isLoading, mutate } = usePaged<Order>("orders", { search, status, ordering: "-created_at", page_size: PAGE_SIZE }, page);

  return (
    <>
      <PageHead title="Orders" />
      <Sheet>
        <Toolbar>
          <div className="min-w-48 flex-1">
            <Input label="Search" type="search" placeholder="Customer or phone" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="min-w-44">
            <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All orders</option>
              {(Object.keys(ORDER_STATUS_LABEL) as OrderStatus[]).map((s) => (
                <option key={s} value={s}>
                  {ORDER_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </div>
        </Toolbar>
        {error ? (
          <ErrorNote message={errorText(error)} onRetry={() => mutate()} />
        ) : isLoading ? (
          <Loading tone="sand" />
        ) : rows.length === 0 ? (
          <EmptyState tone="sand" title="No orders match">
            Change the search or choose All orders.
          </EmptyState>
        ) : (
          <>
            <DataTable
              caption="Orders"
              rows={rows}
              rowKey={(o) => o.id}
              columns={[
                {
                  header: "Order",
                  cell: (o) => (
                    <Link href={`/admin/orders/${o.id}`} className="font-bold underline underline-offset-4">
                      {o.reference}
                    </Link>
                  ),
                },
                { header: "Customer", cell: (o) => o.customer_username },
                { header: "Placed", cell: (o) => dateTime(o.created_at) },
                { header: "Total", right: true, cell: (o) => kes(o.total) },
                { header: "Status", cell: (o) => <Badge tone={statusTone(o.status)}>{ORDER_STATUS_LABEL[o.status]}</Badge> },
              ]}
            />
            <Pagination page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} />
          </>
        )}
      </Sheet>
    </>
  );
}

export function OrderAdminDetail({ id }: { id: string }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const [busy, setBusy] = useState("");
  const order = useSWR<Order>(`orders/${id}`);
  const payments = useSWR<Page<Payment>>(withQuery("payments", { order: id, ordering: "-created_at" }));

  if (order.isLoading) return <Loading />;
  if (order.error || !order.data) return <ErrorNote message={errorText(order.error)} onRetry={() => order.mutate()} />;
  const o = order.data;

  async function run(name: string, path: string, body: unknown, done: string, next: Order["status"]) {
    setBusy(name);
    try {
      // The badge and buttons change at once; if the server refuses, SWR puts the old order back.
      await order.mutate(() => api<Order>(path, { method: "POST", body }), {
        optimisticData: { ...o, status: next },
        rollbackOnError: true,
        revalidate: false,
      });
      await invalidate("orders", "products", "dashboard", "stock-movements");
      toast.ok(done);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <PageHead title={o.reference} action={<Link href="/admin/orders" className="font-semibold underline underline-offset-4">Back to orders</Link>} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,32rem)_1fr]">
        <Receipt order={o} />
        <div className="flex flex-col gap-4">
          <Sheet title="Customer">
            <p className="font-semibold">{o.customer_username}</p>
            <p className="text-bark">M-Pesa number: {o.phone || "not given"}</p>
            {o.note && <p className="mt-2">Note: {o.note}</p>}
          </Sheet>
          <Sheet title="Next step">
            {o.status === "cancelled" || o.status === "fulfilled" ? (
              <p className="text-bark">This order is closed.</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {o.status === "pending" && (
                  <Button variant="dark" busy={busy === "paid"} onClick={() => run("paid", `orders/${o.id}/set-status`, { status: "paid" }, "Marked as paid.", "paid")}>
                    Mark as paid
                  </Button>
                )}
                {o.status === "paid" && (
                  <Button busy={busy === "fulfilled"} onClick={() => run("fulfilled", `orders/${o.id}/set-status`, { status: "fulfilled" }, "Marked as handed over.", "fulfilled")}>
                    Mark as handed over
                  </Button>
                )}
                <Button variant="secondary" busy={busy === "cancel"} onClick={() => { if (window.confirm("Cancel this order? The items go back into stock.")) run("cancel", `orders/${o.id}/cancel`, undefined, "Order cancelled and stock returned.", "cancelled"); }}>
                  Cancel order
                </Button>
              </div>
            )}
          </Sheet>
          <Sheet title="M-Pesa payments">
            {!payments.data ? (
              <Loading tone="sand" />
            ) : payments.data.results.length === 0 ? (
              <p className="text-bark">No M-Pesa prompt has been sent for this order.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-dotted divide-cocoa-900/40">
                {payments.data.results.map((p) => (
                  <li key={p.id} className="py-2">
                    <p className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{kes(p.amount)}</span>
                      <Badge tone={p.status === "success" ? "good" : p.status === "pending" || p.status === "initiated" ? "warn" : "bad"}>{PAYMENT_STATUS_LABEL[p.status]}</Badge>
                    </p>
                    <p className="text-sm text-bark">
                      {dateTime(p.created_at)}
                      {p.mpesa_receipt ? `, receipt ${p.mpesa_receipt}` : ""}
                    </p>
                    {p.needs_review && <p className="mt-1 text-sm font-semibold text-warn-700">Money arrived that doesn’t match this order. Check it by hand.</p>}
                  </li>
                ))}
              </ul>
            )}
          </Sheet>
        </div>
      </div>
    </>
  );
}
