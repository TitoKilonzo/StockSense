"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { AdjustStockModal, CategoriesModal, MovementsModal, ProductFormModal } from "./product-modals-lazy";
import { DataTable, PageHead, Sheet, Toolbar } from "./sheet";
import { ProductImage } from "@/components/shop/product-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { errorText } from "@/lib/api";
import { kes, number } from "@/lib/format";
import { useDebounced, usePage, usePaged } from "@/lib/hooks";
import { MANAGER_ROLES, hasRole, useSession } from "@/lib/session";
import type { Category, Page, Product } from "@/lib/types";

const PAGE_SIZE = 20;

export function ProductsView() {
  const { user } = useSession();
  const canEdit = hasRole(user, MANAGER_ROLES);
  const fromAddress = (key: string) => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(key));
  const [text, setText] = useState(() => fromAddress("q") ?? "");
  const [category, setCategory] = useState("");
  const [lowOnly, setLowOnly] = useState(() => !!fromAddress("low"));
  const search = useDebounced(text.trim());

  // The dashboard's search box and alert links arrive as ?q= and ?low=1 (read above), or as an event when this page is already open.
  useEffect(() => {
    const onSearch = (e: Event) => setText((e as CustomEvent<string>).detail);
    window.addEventListener("stocksense:product-search", onSearch);
    return () => window.removeEventListener("stocksense:product-search", onSearch);
  }, []);

  const categories = useSWR<Page<Category>>("categories?page_size=100");
  const [page, setPage] = usePage(`${search}|${category}|${lowOnly}`);
  const { rows, count, error, isLoading, mutate } = usePaged<Product>(
    "products",
    { search, category, low_stock: lowOnly, is_active: true, ordering: "name", page_size: PAGE_SIZE },
    page,
  );

  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [history, setHistory] = useState<Product | null>(null);
  const [manageCategories, setManageCategories] = useState(false);

  return (
    <>
      <PageHead
        title="Products"
        action={
          canEdit && (
            <div className="flex gap-3">
              <Button variant="secondary" onClick={() => setManageCategories(true)}>
                Categories
              </Button>
              <Button onClick={() => setEditing("new")}>Add a product</Button>
            </div>
          )
        }
      />
      <Sheet>
        <Toolbar>
          <div className="min-w-48 flex-1">
            <Input label="Search" type="search" placeholder="Name or SKU" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="min-w-44">
            <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {(categories.data?.results ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <Checkbox label="Running low only" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
        </Toolbar>
        {error ? (
          <ErrorNote message={errorText(error)} onRetry={() => mutate()} />
        ) : isLoading ? (
          <Loading tone="sand" />
        ) : rows.length === 0 ? (
          <EmptyState tone="sand" title="No products found">
            Try a different search or clear the filters.
          </EmptyState>
        ) : (
          <>
            <DataTable
              caption="Products"
              rows={rows}
              rowKey={(p) => p.id}
              columns={[
                {
                  header: "Product",
                  cell: (p) => (
                    <span className="flex min-w-0 items-center gap-3">
                      <ProductImage src={p.image_url} sku={p.sku} alt={p.name} category={p.category_name} className="h-12 w-12 shrink-0 rounded-lg border border-sand-200" />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{p.name}</span>
                        <span className="text-xs text-bark">
                          {p.sku}, {p.category_name}
                        </span>
                      </span>
                    </span>
                  ),
                },
                { header: "Price", right: true, cell: (p) => kes(p.price) },
                { header: "Cost", right: true, cell: (p) => (p.cost_price ? kes(p.cost_price) : "") },
                {
                  header: "In stock",
                  right: true,
                  cell: (p) => (
                    <span className="inline-flex items-center justify-end gap-2">
                      {p.stock_on_hand === 0 ? <Badge tone="bad">Sold out</Badge> : p.is_low_stock ? <Badge tone="warn">Low</Badge> : null}
                      {number(p.stock_on_hand)}
                    </span>
                  ),
                },
                {
                  header: "Actions",
                  cell: (p) => (
                    <span className="flex flex-wrap gap-1">
                      <Button size="sm" variant="dark" onClick={() => setAdjusting(p)}>
                        Update stock
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setHistory(p)}>
                        History
                      </Button>
                      {canEdit && (
                        <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>
                          Edit
                        </Button>
                      )}
                    </span>
                  ),
                },
              ]}
            />
            <Pagination page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} />
          </>
        )}
      </Sheet>
      {editing && <ProductFormModal product={editing} onClose={() => setEditing(null)} />}
      {adjusting && <AdjustStockModal product={adjusting} onClose={() => setAdjusting(null)} />}
      {history && <MovementsModal product={history} onClose={() => setHistory(null)} />}
      {manageCategories && <CategoriesModal open onClose={() => setManageCategories(false)} />}
    </>
  );
}
