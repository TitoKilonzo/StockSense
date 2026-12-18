"use client";

import { useState } from "react";
import { CategoryIcon } from "@/lib/category-icons";
import { cn } from "@/lib/cn";

/** A product photo that loads lazily and falls back to the category icon if it is missing or the link breaks. */
export function ProductImage({ src, alt, category, className, eager = false }: { src?: string; alt: string; category: string; className?: string; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <span className={cn("grid place-items-center bg-cocoa-800 text-sand-100", className)}>
        <CategoryIcon name={category} className="h-1/3 w-1/3 min-h-6 min-w-6" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- hosted anywhere by the shop owner, so Next's image optimiser can't be pinned to a domain list
    <img
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={cn("bg-sand-200 object-cover", className)}
    />
  );
}
