"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { AvailabilityBadge, toCartProduct } from "./price-tag";
import { CategoryIcon } from "@/lib/category-icons";
import { ProductImage } from "./product-image";
import { ArrowLeft } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { ErrorNote, Loading } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { ApiError, errorText } from "@/lib/api";
import { addToCart } from "@/lib/cart";
import { kes } from "@/lib/format";
import type { ShopProduct } from "@/lib/types";

export function ProductDetail({ id }: { id: string }) {
  const toast = useToast();
  const [qty, setQty] = useState(1);
  const { data, error, isLoading, mutate } = useSWR<ShopProduct>(`shop/products/${id}`);

  if (isLoading) return <Loading label="Loading product" />;
  if (error instanceof ApiError && error.status === 404)
    return (
      <ErrorNote message="This product is no longer sold. Go back to the shop to see what is available." />
    );
  if (error || !data) return <ErrorNote message={errorText(error)} onRetry={() => mutate()} />;

  const soldOut = data.availability === "out";
  return (
    <div className="flex max-w-xl flex-col gap-5">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-4">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to the shop
      </Link>
      <div className="flex flex-col gap-4 rounded-2xl border border-sand-300 bg-sand-50 p-4 text-cocoa-900 sm:p-6">
        <div className="overflow-hidden rounded-xl bg-white">
          <ProductImage src={data.image_url} sku={data.sku} alt={data.name} category={data.category_name} eager className="aspect-[4/3] w-full rounded-xl" />
        </div>
        <p className="flex items-center gap-2 text-sm text-bark">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-cocoa-800 text-sand-100">
            <CategoryIcon name={data.category_name} className="h-5 w-5" />
          </span>
          {data.category_name}
        </p>
        <h1 className="text-3xl font-extrabold leading-tight">{data.name}</h1>
        {data.description && <p className="max-w-prose text-bark">{data.description}</p>}
        <div className="flex items-center justify-between">
          <p className="font-display text-3xl font-extrabold tabular-nums">{kes(data.price)}</p>
          <AvailabilityBadge availability={data.availability} />
        </div>
        {!soldOut && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-cocoa-900">
              Quantity
              <input
                type="number"
                min={1}
                max={data.max_quantity}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Math.min(data.max_quantity, Number(e.target.value) || 1)))}
                className="min-h-11 w-24 rounded-lg border-2 border-sand-300 bg-sand-50 px-3 text-base"
              />
            </label>
            <Button
              onClick={() => {
                addToCart(toCartProduct(data), qty);
                toast.ok(`${qty} × ${data.name} added to your cart.`);
              }}
            >
              Add to cart
            </Button>
            <ButtonLink href="/cart" variant="secondary">
              View cart
            </ButtonLink>
          </div>
        )}
      </div>
    </div>
  );
}
