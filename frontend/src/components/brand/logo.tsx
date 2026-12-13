import { SHOP_NAME } from "@/lib/config";
import { cn } from "@/lib/cn";

/** The StockSense mark: a price tag whose bars climb, so stock level and forecast read as one idea. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("h-9 w-9", className)} role="img" aria-label={SHOP_NAME}>
      <path d="M8 4h26l10 10v30H8z" fill="#f0e2c8" />
      <circle cx="16" cy="12" r="3" fill="#2a1912" />
      <rect x="14" y="29" width="6" height="9" rx="1.5" fill="#2a1912" />
      <rect x="23" y="23" width="6" height="15" rx="1.5" fill="#2a1912" />
      <rect x="32" y="16" width="6" height="22" rx="1.5" fill="#12bfb2" />
    </svg>
  );
}

export function Logo({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-display text-2xl font-extrabold tracking-tight", className)}>
      <LogoMark className={markClassName} />
      <span>{SHOP_NAME}</span>
    </span>
  );
}
