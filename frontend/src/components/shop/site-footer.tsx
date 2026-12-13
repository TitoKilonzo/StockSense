import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { MapPin, ReceiptText, ShieldCheck, Smartphone, WifiOff } from "lucide-react";
import { SHOP_TAGLINE } from "@/lib/config";

const COLUMN_TITLE = "font-display text-lg font-bold text-sand-50";
const LINK = "inline-flex min-h-9 items-center text-latte underline-offset-4 hover:text-sand-50 hover:underline";

export function SiteFooter() {
  return (
    <footer className="border-t border-cocoa-700 bg-cocoa-950 text-sm text-latte">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr]">
        <div className="flex flex-col gap-3">
          <Logo className="text-sand-50" />
          <p className="max-w-xs">{SHOP_TAGLINE}</p>
          <p className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0" aria-hidden /> Built in Nairobi, Kenya
          </p>
        </div>

        <nav aria-label="Shop" className="flex flex-col">
          <h2 className={COLUMN_TITLE}>Shop</h2>
          <Link href="/" className={LINK}>All products</Link>
          <Link href="/cart" className={LINK}>Your cart</Link>
          <Link href="/orders" className={LINK}>My orders</Link>
        </nav>

        <nav aria-label="Account" className="flex flex-col">
          <h2 className={COLUMN_TITLE}>Account</h2>
          <Link href="/login" className={LINK}>Sign in</Link>
          <Link href="/register" className={LINK}>Create an account</Link>
          <Link href="/admin" className={LINK}>Shop team dashboard</Link>
        </nav>

        <div className="flex flex-col gap-2.5">
          <h2 className={COLUMN_TITLE}>How it works</h2>
          <p className="flex items-start gap-2.5">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-sand-50" aria-hidden /> Pay with an M-Pesa prompt on your phone.
          </p>
          <p className="flex items-start gap-2.5">
            <ReceiptText className="mt-0.5 h-4 w-4 shrink-0 text-sand-50" aria-hidden /> Every order keeps a receipt in your account.
          </p>
          <p className="flex items-start gap-2.5">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-sand-50" aria-hidden /> Install it on your phone and browse offline.
          </p>
        </div>
      </div>
      <div className="border-t border-cocoa-800">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs">
          <p>StockSense: inventory and demand forecasting for Kenyan retail.</p>
          <p className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" aria-hidden /> Sign-in tokens stay in secure cookies, never in your browser storage.
          </p>
        </div>
      </div>
    </footer>
  );
}
