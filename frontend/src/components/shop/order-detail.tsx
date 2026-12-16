"use client";

import { useState } from "react";
import useSWR from "swr";
import { Receipt } from "./receipt";
import { Button } from "@/components/ui/button";
import { ErrorNote, Loading } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { api, errorText, withQuery } from "@/lib/api";
import { PAYMENT_STATUS_LABEL } from "@/lib/format";
import type { Order, Page, Payment } from "@/lib/types";

const WAITING = ["initiated", "pending"];

export function OrderDetail({ id, promptFailed }: { id: string; promptFailed: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState("");
  const order = useSWR<Order>(`orders/${id}`, { refreshInterval: (o) => (o?.status === "pending" ? 4000 : 0) });
  const payments = useSWR<Page<Payment>>(withQuery("payments", { order: id, ordering: "-created_at" }), {
    // Safaricom tells us through the callback; poll so the receipt updates without a reload.
    refreshInterval: (p) => (p?.results[0] && WAITING.includes(p.results[0].status) ? 3000 : 0),
  });

  if (order.isLoading) return <Loading label="Loading your receipt" />;
  if (order.error || !order.data) return <ErrorNote message={errorText(order.error)} onRetry={() => order.mutate()} />;

  const o = order.data;
  const latest = payments.data?.results[0];
  const waiting = !!latest && WAITING.includes(latest.status);

  async function run(name: string, action: () => Promise<unknown>, done: string) {
    setBusy(name);
    try {
      await action();
      toast.ok(done);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
      await Promise.all([order.mutate(), payments.mutate()]);
    }
  }

  /** Shows the order as cancelled straight away and restores it if the server says no. */
  async function cancel() {
    setBusy("cancel");
    try {
      await order.mutate(() => api<Order>(`orders/${o.id}/cancel`, { method: "POST" }), {
        optimisticData: { ...o, status: "cancelled" },
        rollbackOnError: true,
        revalidate: false,
      });
      toast.ok("Order cancelled.");
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Receipt order={o} />
      {o.status === "pending" && (
        <div className="flex max-w-xl flex-col gap-3">
          {promptFailed && !latest && (
            <ErrorNote message="Your order is saved, but we couldn’t send the M-Pesa prompt. Press Pay with M-Pesa to try again." />
          )}
          {waiting && (
            <p role="status" className="rounded-lg border-l-[6px] border-tq-500 bg-sand-100 px-4 py-3 font-medium text-cocoa-900">
              Check your phone and enter your M-Pesa PIN. This page updates when the payment arrives.
            </p>
          )}
          {latest && !waiting && latest.status !== "success" && (
            <ErrorNote message={`${PAYMENT_STATUS_LABEL[latest.status]}. ${latest.result_desc || "You were not charged."} Press Pay with M-Pesa to try again.`} />
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              busy={busy === "pay"}
              disabled={waiting}
              onClick={() => run("pay", () => api("payments", { method: "POST", body: { order: o.id, phone: o.phone } }), "Check your phone for the M-Pesa prompt.")}
            >
              Pay with M-Pesa
            </Button>
            {latest && waiting && (
              <Button variant="secondary" busy={busy === "check"} onClick={() => run("check", () => api(`payments/${latest.id}/refresh`, { method: "POST" }), "Payment status updated.")}>
                Check payment status
              </Button>
            )}
            <Button variant="quiet" busy={busy === "cancel"} onClick={() => cancel()}>
              Cancel order
            </Button>
          </div>
        </div>
      )}
      {latest?.mpesa_receipt && (
        <p className="text-sm text-latte">
          M-Pesa receipt: <span className="font-semibold text-sand-50">{latest.mpesa_receipt}</span>
        </p>
      )}
    </div>
  );
}
