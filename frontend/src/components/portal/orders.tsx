"use client";

import Link from "next/link";
import { useState } from "react";
import { DataTable, PageHead, Sheet, Toolbar } from "@/components/admin/sheet";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { errorText } from "@/lib/api";
import { dateTime, kes, ORDER_STATUS_LABEL } from "@/lib/format";
import { usePage, usePaged } from "@/lib/hooks";
import type { Order } from "@/lib/types";

const PAGE_SIZE = 15;
const tone = (s: Order["status"]) => (s === "cancelled" ? "bad" : s === "pending" ? "warn" : "good");

/** Every order the signed-in person has placed, newest first, with a status filter. */
export function OrdersView() {
  const [status, setStatus] = useState(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("status") ?? ""));
  const [page, setPage] = usePage(status);
  const { rows, count, error, isLoading, mutate } = usePaged<Order>("orders", { status, ordering: "-created_at", page_size: PAGE_SIZE }, page);

  return (
    <>
      <PageHead title="My orders" action={<ButtonLink href="/" variant="secondary">Keep shopping</ButtonLink>} />
      <Sheet>
        <Toolbar>
          <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All orders</option>
            {Object.entries(ORDER_STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Toolbar>
        {error ? (
          <ErrorNote message={errorText(error)} onRetry={() => mutate()} />
        ) : isLoading ? (
          <Loading tone="sand" label="Loading your orders" />
        ) : rows.length === 0 ? (
          <EmptyState title={status ? "No orders with that status" : "No orders yet"} action={<ButtonLink href="/">Start shopping</ButtonLink>}>
            {status ? "Try another status." : "When you place an order it appears here, with its receipt."}
          </EmptyState>
        ) : (
          <>
            <DataTable
              caption="Your orders"
              rows={rows}
              rowKey={(o) => o.id}
              columns={[
                { header: "Order", cell: (o) => <Link href={`/orders/${o.id}`} className="font-bold underline-offset-4 hover:underline">{o.reference}</Link> },
                { header: "Placed", cell: (o) => <span className="text-bark">{dateTime(o.created_at)}</span> },
                { header: "Items", cell: (o) => o.items.reduce((n, i) => n + i.quantity, 0), right: true },
                { header: "Total", cell: (o) => kes(o.total), right: true },
                { header: "Status", cell: (o) => <Badge tone={tone(o.status)}>{ORDER_STATUS_LABEL[o.status]}</Badge> },
              ]}
            />
            <Pagination page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} />
          </>
        )}
      </Sheet>
    </>
  );
}
