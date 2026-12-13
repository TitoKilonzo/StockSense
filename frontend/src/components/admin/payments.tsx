"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { DataTable, PageHead, Sheet, Toolbar } from "./sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { api, errorText } from "@/lib/api";
import { dateTime, kes, PAYMENT_STATUS_LABEL } from "@/lib/format";
import { useInvalidate, usePage, usePaged } from "@/lib/hooks";
import type { Payment, PaymentStatus } from "@/lib/types";

const PAGE_SIZE = 20;
const tone = (s: PaymentStatus) => (s === "success" ? "good" : s === "pending" || s === "initiated" ? "warn" : "bad");

export function PaymentsView() {
  const toast = useToast();
  const invalidate = useInvalidate();
  const params = useSearchParams();
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [review, setReview] = useState(params.get("needs_review") === "true");
  const [busy, setBusy] = useState<number | null>(null);
  const [page, setPage] = usePage(`${status}|${review}`);
  const { rows, count, error, isLoading, mutate } = usePaged<Payment>("payments", { status, needs_review: review, ordering: "-created_at", page_size: PAGE_SIZE }, page);

  async function check(p: Payment) {
    setBusy(p.id);
    try {
      await api(`payments/${p.id}/refresh`, { method: "POST" });
      await Promise.all([mutate(), invalidate("orders", "dashboard")]);
      toast.ok("Asked Safaricom for the latest status.");
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHead title="Payments" />
      <Sheet>
        <Toolbar>
          <div className="min-w-44">
            <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All payments</option>
              {(Object.keys(PAYMENT_STATUS_LABEL) as PaymentStatus[]).map((s) => (
                <option key={s} value={s}>
                  {PAYMENT_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </div>
          <Checkbox label="Needs a check by hand" checked={review} onChange={(e) => setReview(e.target.checked)} />
        </Toolbar>
        {error ? (
          <ErrorNote message={errorText(error)} onRetry={() => mutate()} />
        ) : isLoading ? (
          <Loading tone="sand" />
        ) : rows.length === 0 ? (
          <EmptyState tone="sand" title="No payments match">
            Change the filters to see more.
          </EmptyState>
        ) : (
          <>
            <DataTable
              caption="M-Pesa payments"
              rows={rows}
              rowKey={(p) => p.id}
              columns={[
                {
                  header: "Order",
                  cell: (p) => (
                    <Link href={`/admin/orders/${p.order}`} className="font-bold underline underline-offset-4">
                      {p.order_reference}
                    </Link>
                  ),
                },
                { header: "Phone", cell: (p) => p.phone },
                { header: "Amount", right: true, cell: (p) => kes(p.amount) },
                {
                  header: "Status",
                  cell: (p) => (
                    <span className="flex flex-wrap items-center gap-1">
                      <Badge tone={tone(p.status)}>{PAYMENT_STATUS_LABEL[p.status]}</Badge>
                      {p.needs_review && <Badge tone="warn">Check by hand</Badge>}
                    </span>
                  ),
                },
                { header: "M-Pesa receipt", cell: (p) => p.mpesa_receipt || "" },
                { header: "When", cell: (p) => dateTime(p.created_at) },
                {
                  header: "Actions",
                  cell: (p) =>
                    p.status === "pending" || p.status === "initiated" ? (
                      <Button size="sm" variant="secondary" busy={busy === p.id} onClick={() => check(p)}>
                        Check status
                      </Button>
                    ) : null,
                },
              ]}
            />
            <Pagination page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} />
          </>
        )}
      </Sheet>
    </>
  );
}
