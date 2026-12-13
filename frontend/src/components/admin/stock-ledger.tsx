"use client";

import { useState } from "react";
import { DataTable, PageHead, Sheet, Toolbar } from "./sheet";
import { Input, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { errorText } from "@/lib/api";
import { dateTime, MOVEMENT_REASON_LABEL } from "@/lib/format";
import { useDebounced, usePage, usePaged } from "@/lib/hooks";
import type { MovementReason, StockMovement } from "@/lib/types";

const PAGE_SIZE = 25;

export function StockLedgerView() {
  const [text, setText] = useState("");
  const [reason, setReason] = useState("");
  const search = useDebounced(text.trim());
  const [page, setPage] = usePage(`${search}|${reason}`);
  const { rows, count, error, isLoading, mutate } = usePaged<StockMovement>("stock-movements", { search, reason, ordering: "-created_at", page_size: PAGE_SIZE }, page);

  return (
    <>
      <PageHead title="Stock ledger" />
      <Sheet>
        <Toolbar>
          <div className="min-w-48 flex-1">
            <Input label="Search" type="search" placeholder="Product, SKU or reference" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="min-w-44">
            <Select label="What happened?" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">Everything</option>
              {(Object.keys(MOVEMENT_REASON_LABEL) as MovementReason[]).map((r) => (
                <option key={r} value={r}>
                  {MOVEMENT_REASON_LABEL[r]}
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
          <EmptyState tone="sand" title="No movements match">
            Change the search or pick Everything.
          </EmptyState>
        ) : (
          <>
            <DataTable
              caption="Stock movements"
              rows={rows}
              rowKey={(m) => m.id}
              columns={[
                { header: "When", cell: (m) => dateTime(m.created_at) },
                { header: "Product", cell: (m) => m.product_sku },
                { header: "What", cell: (m) => MOVEMENT_REASON_LABEL[m.reason] },
                { header: "Change", right: true, cell: (m) => (m.quantity > 0 ? `+${m.quantity}` : m.quantity) },
                { header: "In stock", right: true, cell: (m) => m.balance_after },
                { header: "Reference", cell: (m) => m.reference || "" },
                { header: "By", cell: (m) => m.created_by_username ?? "System" },
              ]}
            />
            <Pagination page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} />
          </>
        )}
      </Sheet>
    </>
  );
}
