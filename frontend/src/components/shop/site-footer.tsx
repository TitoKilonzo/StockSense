import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { InstallButton } from "@/components/pwa/install-button";
import { ReceiptText, Smartphone } from "lucide-react";
import { SHOP_NAME, SHOP_TAGLINE } from "@/lib/config";
import { SocialLinks } from "./social-links";

const COLUMN_TITLE = "font-display text-lg font-bold text-sand-50";
const LINK = "inline-flex min-h-8 items-center lg:min-h-9 text-latte underline-offset-4 hover:text-sand-50 hover:underline";

export function SiteFooter() {
  return (
    <footer className="border-t border-cocoa-700 bg-cocoa-950 text-sm text-latte">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-8 px-4 py-10 lg:grid-cols-[1.5fr_1fr_1fr_1.3fr] lg:gap-10 lg:py-12">
        <div className="col-span-2 flex flex-col gap-3 lg:col-span-1">
          <div className="flex items-center justify-between gap-3 lg:flex-col lg:items-start lg:gap-4">
            <Logo className="text-sand-50" />
            <InstallButton />
          </div>
          <p className="max-w-sm leading-relaxed lg:text-base">{SHOP_TAGLINE}</p>
        </div>

        <nav aria-label="Shop" className="flex flex-col">
          <h2 className={COLUMN_TITLE}>Shop</h2>
          <Link href="/" className={LINK}>All products</Link>
          <Link href="/cart" className={LINK}>Your cart</Link>
          <Link href="/orders" className={LINK}>My orders</Link>
        </nav>

        <nav aria-label="Account" className="flex flex-col">
          <h2 className={COLUMN_TITLE}>Account</h2>
          <Link href="/account" className={LINK}>My account</Link>
          <Link href="/login" className={LINK}>Sign in</Link>
          <Link href="/register" className={LINK}>Create an account</Link>
        </nav>

        <div className="col-span-2 flex flex-col gap-2 lg:col-span-1 lg:gap-3">
          <h2 className={COLUMN_TITLE}>How it works</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 lg:gap-3">
            <p className="flex items-start gap-2.5">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-sand-50" aria-hidden /> Pay with an M-Pesa prompt on your phone.
            </p>
            <p className="flex items-start gap-2.5">
              <ReceiptText className="mt-0.5 h-4 w-4 shrink-0 text-sand-50" aria-hidden /> Every order keeps a receipt in your account.
            </p>
          </div>
        </div>
      </div>
      <div className="border-t border-cocoa-800">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pb-20 pt-4 text-xs">
          <p>© {SHOP_NAME}. All rights reserved.</p>
          <SocialLinks />
        </div>
      </div>
    </footer>
  );
}
