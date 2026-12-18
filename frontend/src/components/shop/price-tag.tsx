"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ProductImage } from "./product-image";
import { ShoppingBasket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { addToCart } from "@/lib/cart";
import { kes } from "@/lib/format";
import type { ShopProduct } from "@/lib/types";

export function AvailabilityBadge({ availability }: { availability: ShopProduct["availability"] }) {
  if (availability === "out") return <Badge tone="bad">Sold out</Badge>;
  if (availability === "low") return <Badge tone="warn">Few left</Badge>;
  return <Badge tone="good">In stock</Badge>;
}

export function toCartProduct(p: ShopProduct) {
  return { id: p.id, sku: p.sku, name: p.name, price: p.price, max: p.max_quantity };
}

/** A compact product card with clear price, stock status and purchase action. */
export function PriceTag({ product }: { product: ShopProduct }) {
  const toast = useToast();
  const soldOut = product.availability === "out";
  return (
    <li className="flex flex-col gap-3 overflow-hidden rounded-2xl border border-sand-300/80 bg-sand-50 p-3 text-cocoa-900 transition-shadow hover:shadow-md [contain-intrinsic-size:auto_22rem] [content-visibility:auto]">
      <Link href={`/products/${product.id}`} tabIndex={-1} aria-hidden className="block overflow-hidden rounded-xl bg-white">
        <ProductImage src={product.image_url} sku={product.sku} alt="" category={product.category_name} className="aspect-[4/3] w-full rounded-xl" />
      </Link>
      <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-bark">{product.category_name}</p>
          <h3 className="text-base font-bold leading-snug">
            <Link href={`/products/${product.id}`} className="underline-offset-4 hover:underline">
              {product.name}
            </Link>
          </h3>
      </div>
      <div className="mt-auto flex items-end justify-between gap-2 border-t border-sand-200 pt-3">
        <p className="font-display text-xl font-bold tabular-nums">{kes(product.price)}</p>
        <AvailabilityBadge availability={product.availability} />
      </div>
      <Button
        variant="dark"
        size="sm"
        disabled={soldOut}
        onClick={() => {
          addToCart(toCartProduct(product));
          toast.ok(`${product.name} added to your cart.`);
        }}
      >
        {!soldOut && <ShoppingBasket className="h-4 w-4" aria-hidden />}
        {soldOut ? "Sold out" : "Add to cart"}
      </Button>
    </li>
  );
}
