"use client";

import Link from "next/link";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { clearCart, removeFromCart, updateQty, useCart } from "@/lib/cart";
import { kes } from "@/lib/format";

export function CartView() {
  const { lines, totalCents } = useCart();
  if (lines.length === 0)
    return (
      <EmptyState title="Your cart is empty" action={<ButtonLink href="/">Browse the shop</ButtonLink>}>
        Add something from the shop and it will wait for you here.
      </EmptyState>
    );
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <ul className="flex flex-col divide-y-2 divide-dotted divide-cocoa-700">
        {lines.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div>
              <Link href={`/products/${l.id}`} className="font-bold underline-offset-4 hover:underline">
                {l.name}
              </Link>
              <p className="text-sm text-latte tabular-nums">{kes(l.price)} each</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" aria-label={`One fewer ${l.name}`} onClick={() => updateQty(l.id, l.qty - 1)} className="h-11 w-11 rounded-lg border-2 border-cocoa-600 text-xl font-bold">
                −
              </button>
              <span className="w-8 text-center font-semibold tabular-nums" aria-live="polite">
                {l.qty}
              </span>
              <button type="button" aria-label={`One more ${l.name}`} disabled={l.qty >= l.max} onClick={() => updateQty(l.id, l.qty + 1)} className="h-11 w-11 rounded-lg border-2 border-cocoa-600 text-xl font-bold disabled:opacity-40">
                +
              </button>
              <button type="button" onClick={() => removeFromCart(l.id)} className="ml-2 min-h-11 text-sm font-semibold underline underline-offset-4">
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t-2 border-sand-50 pt-4">
        <span className="text-lg font-bold">Total</span>
        <span className="font-display text-3xl font-extrabold tabular-nums">{kes(totalCents / 100)}</span>
      </div>
      <div className="flex flex-wrap gap-3">
        <ButtonLink href="/checkout">Go to checkout</ButtonLink>
        <Button variant="quiet" onClick={() => clearCart()}>
          Empty cart
        </Button>
      </div>
    </div>
  );
}
