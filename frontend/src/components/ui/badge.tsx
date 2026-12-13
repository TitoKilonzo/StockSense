import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone = "neutral" | "good" | "warn" | "bad";

/** Status chips. Colour is never the only signal: every chip carries a word. */
export function Badge({ tone = "neutral", children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold",
        tone === "neutral" && "bg-sand-200 text-cocoa-900",
        tone === "good" && "bg-cocoa-900 text-tq-300",
        tone === "warn" && "bg-warn-400 text-cocoa-950",
        tone === "bad" && "bg-danger-700 text-sand-50",
        className,
      )}
    >
      {children}
    </span>
  );
}
