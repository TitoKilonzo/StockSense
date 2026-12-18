"use client";

import { useState } from "react";
import useSWR from "swr";
import { DataTable } from "./sheet";
import { Button } from "@/components/ui/button";
import { ProductImage } from "@/components/shop/product-image";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import { ErrorNote, Loading } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { ApiError, api, errorText } from "@/lib/api";
import { dateTime, MOVEMENT_REASON_LABEL, number } from "@/lib/format";
import { useInvalidate, usePage, usePaged } from "@/lib/hooks";
import type { Category, MovementReason, Page, Product, StockMovement } from "@/lib/types";

const REASONS: MovementReason[] = ["purchase", "return", "adjustment"];

/** Keyed by product so each opening starts with a clean form, with no reset effect. */
export function AdjustStockModal(props: { product: Product | null; initialReason?: MovementReason; onClose: () => void }) {
  return <AdjustStockInner key={props.product?.id ?? "closed"} {...props} />;
}

function AdjustStockInner({ product, initialReason = "purchase", onClose }: { product: Product | null; initialReason?: MovementReason; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const [reason, setReason] = useState<MovementReason>(initialReason);
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});


  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!product) return;
    setBusy(true);
    setError("");
    setFields({});
    try {
      const move = await api<StockMovement>(`products/${product.id}/adjust-stock`, { method: "POST", body: { quantity: Number(quantity), reason, note } });
      await invalidate("products", "stock-movements", "dashboard");
      toast.ok(`${product.name}: ${move.balance_after} in stock.`);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setFields(e.fields);
      else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={!!product} title={product ? `Update stock: ${product.name}` : "Update stock"} onClose={onClose}>
      {product && (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <p className="text-bark">
            Now in stock: <strong className="text-cocoa-900">{number(product.stock_on_hand)}</strong>
          </p>
          <Select label="What happened?" value={reason} onChange={(e) => setReason(e.target.value as MovementReason)} error={fields.reason}>
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {MOVEMENT_REASON_LABEL[r]}
              </option>
            ))}
          </Select>
          <Input
            label="Quantity"
            type="number"
            inputMode="numeric"
            step={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            hint={reason === "adjustment" ? "Use a negative number to remove stock, for example -3 for three damaged items." : "How many units came in."}
            error={fields.quantity}
            required
          />
          <Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} error={fields.note} />
          {error && <ErrorNote message={error} />}
          <div className="flex justify-end gap-3">
            <Button variant="quiet" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              Save stock
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

const blank = { sku: "", name: "", description: "", category: "", price: "", cost_price: "", reorder_level: "10", lead_time_days: "3", image_url: "", is_active: true };

/** product === null means closed; "new" means create. */
export function ProductFormModal(props: { product: Product | "new" | null; onClose: () => void }) {
  const p = props.product;
  return <ProductFormInner key={p === null ? "closed" : p === "new" ? "new" : p.id} {...props} />;
}

function toForm(product: Product | "new" | null): typeof blank {
  if (!product || product === "new") return blank;
  return {
    sku: product.sku,
    name: product.name,
    description: product.description,
    category: String(product.category),
    price: product.price,
    cost_price: product.cost_price ?? "",
    reorder_level: String(product.reorder_level),
    lead_time_days: String(product.lead_time_days),
    image_url: product.image_url ?? "",
    is_active: product.is_active,
  };
}

function ProductFormInner({ product, onClose }: { product: Product | "new" | null; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const categories = useSWR<Page<Category>>(product ? "categories?page_size=100" : null);
  const [v, setV] = useState(() => toForm(product));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});


  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!product) return;
    setBusy(true);
    setError("");
    setFields({});
    const body = { ...v, category: Number(v.category), reorder_level: Number(v.reorder_level), lead_time_days: Number(v.lead_time_days) };
    try {
      if (product === "new") await api("products", { method: "POST", body });
      else await api(`products/${product.id}`, { method: "PATCH", body });
      await invalidate("products", "dashboard", "shop");
      toast.ok(product === "new" ? `${v.name} added.` : `${v.name} saved.`);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setFields(e.fields);
      else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={!!product} title={product === "new" ? "Add a product" : "Edit product"} onClose={onClose} wide>
      {product && (
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Input label="Product name" value={v.name} onChange={set("name")} error={fields.name} required />
          <Input label="SKU" hint="Your short stock code, like SUG-1KG." value={v.sku} onChange={set("sku")} error={fields.sku} required />
          <Select label="Category" value={v.category} onChange={set("category")} error={fields.category} required>
            <option value="">Choose a category</option>
            {(categories.data?.results ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input label="Selling price (KSh)" inputMode="decimal" value={v.price} onChange={set("price")} error={fields.price} required />
          <Input label="Cost price (KSh)" hint="Never shown to customers." inputMode="decimal" value={v.cost_price} onChange={set("cost_price")} error={fields.cost_price} required />
          <Input label="Reorder level" hint="Warn me when stock falls to this number." type="number" min={0} value={v.reorder_level} onChange={set("reorder_level")} error={fields.reorder_level} />
          <Input label="Supplier lead time (days)" type="number" min={0} value={v.lead_time_days} onChange={set("lead_time_days")} error={fields.lead_time_days} />
          <div className="sm:col-span-2 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <Input label="Photo link (optional)" hint="A secure https:// link to the product photo, from your image host or website." type="url" inputMode="url" value={v.image_url} onChange={set("image_url")} error={fields.image_url} />
            </div>
            {v.image_url.startsWith("https://") && (
              <ProductImage key={v.image_url} src={v.image_url} alt="Photo preview" category="" className="mt-7 h-16 w-16 shrink-0 rounded-lg" eager />
            )}
          </div>
          <Checkbox label="Sold in the shop" checked={v.is_active} onChange={(e) => setV((s) => ({ ...s, is_active: e.target.checked }))} />
          <div className="sm:col-span-2">
            <Textarea label="Description (optional)" value={v.description} onChange={set("description")} error={fields.description} />
          </div>
          {error && (
            <div className="sm:col-span-2">
              <ErrorNote message={error} />
            </div>
          )}
          <div className="flex justify-end gap-3 sm:col-span-2">
            <Button variant="quiet" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              {product === "new" ? "Add product" : "Save changes"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function CategoriesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const { data, mutate } = useSWR<Page<Category>>(open ? "categories?page_size=100" : null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("categories", { method: "POST", body: { name: name.trim() } });
      setName("");
      await Promise.all([mutate(), invalidate("shop")]);
      toast.ok("Category added.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} title="Categories" onClose={onClose}>
      <form onSubmit={add} className="flex items-end gap-3">
        <div className="flex-1">
          <Input label="New category" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <Button type="submit" busy={busy}>
          Add
        </Button>
      </form>
      {error && (
        <div className="mt-3">
          <ErrorNote message={error} />
        </div>
      )}
      {!data ? (
        <Loading tone="sand" />
      ) : (
        <ul className="mt-4 flex flex-col divide-y divide-dotted divide-cocoa-900/40">
          {data.results.map((c) => (
            <li key={c.id} className="flex justify-between py-2">
              <span className="font-medium">{c.name}</span>
              <span className="text-sm text-bark tabular-nums">{c.product_count} products</span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export function MovementsModal({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const [page, setPage] = usePage(String(product?.id ?? ""));
  const { rows, count, isLoading, error } = usePaged<StockMovement>(product ? `products/${product.id}/movements` : null, { page_size: 10 }, page);
  return (
    <Modal open={!!product} title={product ? `Stock history: ${product.name}` : "Stock history"} onClose={onClose} wide>
      {error ? (
        <ErrorNote message={errorText(error)} />
      ) : isLoading ? (
        <Loading tone="sand" />
      ) : (
        <>
          <DataTable
            caption="Stock movements"
            rows={rows}
            rowKey={(m) => m.id}
            columns={[
              { header: "When", cell: (m) => dateTime(m.created_at) },
              { header: "What", cell: (m) => MOVEMENT_REASON_LABEL[m.reason] },
              { header: "Change", right: true, cell: (m) => (m.quantity > 0 ? `+${m.quantity}` : m.quantity) },
              { header: "In stock", right: true, cell: (m) => m.balance_after },
              { header: "By", cell: (m) => m.created_by_username ?? "System" },
            ]}
          />
          <Pagination page={page} count={count} pageSize={10} onPage={setPage} />
        </>
      )}
    </Modal>
  );
}
