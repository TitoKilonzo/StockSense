"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { ApiError, api, errorText } from "@/lib/api";
import { clearCart, useCart } from "@/lib/cart";
import { kes } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Order, Payment } from "@/lib/types";

export function CheckoutView() {
  const router = useRouter();
  const { user, loading } = useSession();
  const { lines, totalCents } = useCart();
  const [phone, setPhone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");

  if (loading) return <Loading />;
  if (!user)
    return (
      <EmptyState title="Sign in to check out" action={<ButtonLink href="/login?next=/checkout">Sign in</ButtonLink>}>
        Your cart is saved on this phone. Sign in or create an account, and it will be here when you come back.
      </EmptyState>
    );
  if (lines.length === 0)
    return (
      <EmptyState title="Nothing to check out" action={<ButtonLink href="/">Browse the shop</ButtonLink>}>
        Your cart is empty.
      </EmptyState>
    );

  const number = phone ?? user.phone ?? "";

  async function pay(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFieldError("");
    let order: Order | null = null;
    try {
      order = await api<Order>("orders", {
        method: "POST",
        body: { items: lines.map((l) => ({ product: l.id, quantity: l.qty })), phone: number },
      });
      clearCart();
      await api<Payment>("payments", { method: "POST", body: { order: order.id, phone: number } });
      router.push(`/orders/${order.id}`);
    } catch (e) {
      if (order) {
        // The order exists; only the M-Pesa prompt failed. Send them to the order, where they can retry.
        router.push(`/orders/${order.id}?prompt=failed`);
        return;
      }
      if (e instanceof ApiError && e.fields.phone) setFieldError(e.fields.phone);
      else setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={pay} className="flex max-w-xl flex-col gap-5">
      <div className="receipt p-5">
        <ul className="flex flex-col gap-1">
          {lines.map((l) => (
            <li key={l.id} className="flex justify-between gap-3 tabular-nums">
              <span>
                {l.qty} × {l.name}
              </span>
              <span>{kes((Number(l.price) * l.qty))}</span>
            </li>
          ))}
        </ul>
        <hr className="rule-dotted my-3" />
        <p className="flex justify-between text-lg font-bold tabular-nums">
          <span>Total</span>
          <span>{kes(totalCents / 100)}</span>
        </p>
      </div>
      <Input
        tone="cocoa"
        label="M-Pesa phone number"
        hint="We send a payment prompt to this number. Enter your PIN on your phone to finish."
        inputMode="tel"
        autoComplete="tel"
        placeholder="0712 345 678"
        value={number}
        onChange={(e) => setPhone(e.target.value)}
        error={fieldError}
        required
      />
      {error && <ErrorNote message={error} />}
      <div>
        <Button type="submit" busy={busy}>
          Pay {kes(totalCents / 100)} with M-Pesa
        </Button>
      </div>
    </form>
  );
}
