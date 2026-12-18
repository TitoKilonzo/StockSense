"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { Pagination } from "@/components/ui/pagination";
import { Input } from "@/components/ui/field";
import { PriceTag } from "./price-tag";
import { useDebounced, usePage, usePaged } from "@/lib/hooks";
import { errorText, withQuery } from "@/lib/api";
import { cn } from "@/lib/cn";
import { CategoryIcon } from "@/lib/category-icons";
import { LayoutGrid } from "lucide-react";
import type { Category, ShopProduct } from "@/lib/types";

const PAGE_SIZE = 24;

export function Catalogue() {
  const params = useSearchParams();
  const category = params.get("category") ?? "";
  const urlQuery = params.get("q") ?? "";
  const [text, setText] = useState(urlQuery);
  const search = useDebounced(text.trim(), 300);

  // Keep the address in step with the search so a filtered view can be shared or bookmarked.
  // history.replaceState (not router.replace) so this never triggers a server round trip, which fails offline.
  useEffect(() => {
    const next = withQuery("/", { q: search, category });
    if (next !== window.location.pathname + window.location.search) window.history.replaceState(null, "", next);
  }, [search, category]);

  const categories = useSWR<{ results: Category[] }>("shop/categories?page_size=100");
  const [page, setPage] = usePage(`${search}|${category}`);
  const { rows, count, error, isLoading, mutate } = usePaged<ShopProduct>(
    "shop/products",
    { search, category, ordering: "name", page_size: PAGE_SIZE },
    page,
  );

  const chips = [{ id: "", name: "Everything" }, ...(categories.data?.results ?? [])];

  return (
    <div className="flex flex-col gap-5">
      <div className="max-w-xl">
        <Input
          tone="cocoa"
          label="What are you looking for?"
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Sugar, soap, exercise book…"
          autoComplete="off"
        />
      </div>

      <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Categories">
        {chips.map((c) => {
          const active = String(c.id) === category;
          return (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => window.history.replaceState(null, "", withQuery("/", { q: search, category: String(c.id) }))}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors",
                  active ? "border-sand-100 bg-sand-100 text-cocoa-900" : "border-cocoa-700 text-sand-100 hover:border-latte hover:bg-cocoa-800",
                )}
              >
                {c.id === "" ? <LayoutGrid className="h-4 w-4" aria-hidden /> : <CategoryIcon name={c.name} className="h-4 w-4" />}
                {c.name}
              </button>
            </li>
          );
        })}
      </ul>

      {error ? (
        <ErrorNote message={errorText(error)} onRetry={() => mutate()} />
      ) : isLoading ? (
        <Loading label="Loading products" />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing matches that">
          Try a shorter word, or pick Everything to see the whole shop.
        </EmptyState>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {rows.map((p) => (
              <PriceTag key={p.id} product={p} />
            ))}
          </ul>
          <Pagination page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} />
        </>
      )}
    </div>
  );
}
