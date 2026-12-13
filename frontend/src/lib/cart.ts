"use client";

import { useSyncExternalStore } from "react";

export interface CartLine {
  id: number;
  sku: string;
  name: string;
  price: string;
  max: number;
  qty: number;
}

export type CartProduct = Omit<CartLine, "qty">;

const STORAGE_KEY = "ss_cart_v1";
const EMPTY: CartLine[] = [];

/* ---- pure logic (unit tested) ---- */

export function normalizeLines(input: unknown): CartLine[] {
  if (!Array.isArray(input)) return [];
  const lines: CartLine[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    if (
      typeof r.id !== "number" ||
      typeof r.sku !== "string" ||
      typeof r.name !== "string" ||
      typeof r.price !== "string" ||
      typeof r.max !== "number" ||
      typeof r.qty !== "number"
    ) {
      continue;
    }
    const max = Math.max(0, Math.floor(r.max));
    const qty = Math.min(Math.max(1, Math.floor(r.qty)), Math.max(max, 1));
    lines.push({ id: r.id, sku: r.sku, name: r.name, price: r.price, max, qty });
  }
  return lines;
}

export function addLine(lines: CartLine[], product: CartProduct, qty = 1): CartLine[] {
  if (product.max <= 0) return lines;
  const existing = lines.find((l) => l.id === product.id);
  if (!existing) return [...lines, { ...product, qty: Math.min(qty, product.max) }];
  return lines.map((l) =>
    l.id === product.id ? { ...l, ...product, qty: Math.min(l.qty + qty, product.max) } : l,
  );
}

export function setLineQty(lines: CartLine[], id: number, qty: number): CartLine[] {
  if (qty <= 0) return lines.filter((l) => l.id !== id);
  return lines.map((l) => (l.id === id ? { ...l, qty: Math.min(Math.floor(qty), Math.max(l.max, 1)) } : l));
}

export function cartCount(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.qty, 0);
}

/** Total in cents, so decimal prices never pick up floating-point noise. */
export function cartTotalCents(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + Math.round(Number(l.price) * 100) * l.qty, 0);
}

/* ---- browser storage + React binding ---- */

let cache: { raw: string | null; lines: CartLine[] } | null = null;
const listeners = new Set<() => void>();

function read(): CartLine[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (cache && cache.raw === raw) return cache.lines;
    const lines = raw ? normalizeLines(JSON.parse(raw)) : EMPTY;
    cache = { raw, lines };
    return lines;
  } catch {
    return cache?.lines ?? EMPTY;
  }
}

function write(lines: CartLine[]): void {
  const raw = lines.length ? JSON.stringify(lines) : null;
  try {
    if (raw) window.localStorage.setItem(STORAGE_KEY, raw);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* private mode or full storage: keep the in-memory copy so the page still works */
  }
  cache = { raw, lines: lines.length ? lines : EMPTY };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const addToCart = (product: CartProduct, qty = 1) => write(addLine(read(), product, qty));
export const updateQty = (id: number, qty: number) => write(setLineQty(read(), id, qty));
export const removeFromCart = (id: number) => write(setLineQty(read(), id, 0));
export const clearCart = () => write([]);

export function useCart() {
  const lines = useSyncExternalStore(subscribe, read, () => EMPTY);
  return { lines, count: cartCount(lines), totalCents: cartTotalCents(lines) };
}
