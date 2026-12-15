"use client";

import { Button } from "./button";
import { cn } from "@/lib/cn";
import { pageWindow } from "@/lib/pagination";

interface PaginationProps {
  page: number;
  count: number;
  pageSize: number;
  onPage: (page: number) => void;
}

export function Pagination({ page, count, pageSize, onPage }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (pages <= 1) return null;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(count, page * pageSize);
  const go = (n: number) => {
    onPage(n);
    // Bring the top of the list back into view so the new page doesn't open halfway down.
    document.getElementById("main")?.scrollIntoView({ block: "start" });
  };
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 pt-4">
      <p className="text-sm tabular-nums">
        Showing {first} to {last} of {count}
      </p>
      <div className="flex items-center gap-1.5">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => go(page - 1)}>
          Previous
        </Button>
        <ul className="hidden items-center gap-1.5 sm:flex">
          {pageWindow(page, pages).map((n, i) => (
            <li key={`${n}-${i}`}>
              {n === "gap" ? (
                <span aria-hidden className="px-1">…</span>
              ) : (
                <button
                  type="button"
                  onClick={() => go(n)}
                  aria-current={n === page ? "page" : undefined}
                  aria-label={`Page ${n}`}
                  className={cn("min-h-9 min-w-9 rounded-lg px-2 text-sm font-semibold tabular-nums", n === page ? "bg-cocoa-900 text-sand-50" : "hover:bg-black/10")}
                >
                  {n}
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="px-2 text-sm font-medium tabular-nums sm:hidden">
          {page} / {pages}
        </p>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => go(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}
