"use client";

import { useState } from "react";
import { DataTable, PageHead, Sheet, Toolbar } from "./sheet";
import { Input } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { errorText } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { useDebounced, usePage, usePaged } from "@/lib/hooks";
import type { AuditEntry } from "@/lib/types";

const PAGE_SIZE = 25;

function summary(meta: Record<string, unknown>): string {
  return Object.entries(meta)
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(", ");
}

export function AuditView() {
  const [text, setText] = useState("");
  const search = useDebounced(text.trim());
  const [page, setPage] = usePage(search);
  const { rows, count, error, isLoading, mutate } = usePaged<AuditEntry>("audit-logs", { search, ordering: "-created_at", page_size: PAGE_SIZE }, page);

  return (
    <>
      <PageHead title="Audit log" />
      <Sheet>
        <Toolbar>
          <div className="min-w-48 flex-1">
            <Input label="Search" type="search" placeholder="Action or record, like stock.adjust" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
        </Toolbar>
        {error ? (
          <ErrorNote message={errorText(error)} onRetry={() => mutate()} />
        ) : isLoading ? (
          <Loading tone="sand" />
        ) : rows.length === 0 ? (
          <EmptyState tone="sand" title="Nothing logged yet">
            Sign-ins, stock changes and order changes will appear here.
          </EmptyState>
        ) : (
          <>
            <DataTable
              caption="Audit log"
              rows={rows}
              rowKey={(a) => a.id}
              columns={[
                { header: "When", cell: (a) => dateTime(a.created_at) },
                { header: "Who", cell: (a) => a.actor_username ?? "System" },
                { header: "Action", cell: (a) => <span className="font-semibold">{a.action}</span> },
                { header: "Record", cell: (a) => `${a.entity} ${a.entity_id}` },
                { header: "Details", cell: (a) => <span className="text-xs text-bark">{summary(a.metadata)}</span> },
                { header: "From", cell: (a) => a.ip_address ?? "" },
              ]}
            />
            <Pagination page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} />
          </>
        )}
      </Sheet>
    </>
  );
}
