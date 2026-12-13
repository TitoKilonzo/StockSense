"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { errorText } from "@/lib/api";
import { dateTime, kes, ORDER_STATUS_LABEL } from "@/lib/format";
import { usePaged } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Order } from "@/lib/types";

const PAGE_SIZE = 20;

function List() {
  const [page, setPage] = useState(1);
  const { rows, count, error, isLoading, mutate } = usePaged<Order>("orders", { ordering: "-created_at", page_size: PAGE_SIZE }, page);
  if (error) return <ErrorNote message={errorText(error)} onRetry={() => mutate()} />;
  if (isLoading) return <Loading label="Loading your orders" />;
  if (rows.length === 0)
    return (
      <EmptyState title="No orders yet" action={<ButtonLink href="/">Start shopping</ButtonLink>}>
        When you place an order it appears here, with its receipt.
      </EmptyState>
    );
  return (
    <>
      <ul className="flex max-w-xl flex-col gap-3">
        {rows.map((o) => (
          <li key={o.id}>
            <Link href={`/orders/${o.id}`} className="flex items-center justify-between gap-3 rounded-lg bg-sand-100 px-4 py-3 text-cocoa-900 hover:bg-sand-50">
              <span>
                <span className="block font-bold">{o.reference}</span>
                <span className="text-sm text-bark">{dateTime(o.created_at)}</span>
              </span>
              <span className="flex items-center gap-3">
                <span className="font-semibold tabular-nums">{kes(o.total)}</span>
                <Badge tone={o.status === "cancelled" ? "bad" : o.status === "pending" ? "warn" : "good"}>{ORDER_STATUS_LABEL[o.status]}</Badge>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Pagination page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} />
    </>
  );
}

export function OrdersList() {
  const { user, loading } = useSession();
  if (loading) return <Loading />;
  if (!user)
    return (
      <EmptyState title="Sign in to see your orders" action={<ButtonLink href="/login?next=/orders">Sign in</ButtonLink>}>
        Your orders and receipts are kept with your account.
      </EmptyState>
    );
  return <List />;
}
