"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useCart } from "@/lib/cart";
import { useOnline } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { Logo } from "@/components/brand/logo";
import { Assistant } from "@/components/assistant/assistant-lazy";
import { SiteFooter } from "./site-footer";
import { Container } from "./container";
import { LogIn, LogOut, ReceiptText, ShoppingCart, Store, UserRound } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const LINK = "flex min-h-11 items-center gap-2 border-b-4 px-1 text-base font-semibold";

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path.startsWith(href);
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={cn(LINK, active ? "border-tq-400" : "border-transparent hover:border-cocoa-600")}>
      {children}
    </Link>
  );
}

/** usePathname needs a Suspense boundary under Cache Components; the fallback shows the same links, unmarked. */
function MainLinks({ count, active }: { count: number; active: boolean }) {
  const Item = active ? NavLink : PlainLink;
  return (
    <>
      <Item href="/">
        <Store className="h-5 w-5" aria-hidden />
        <span className="hidden sm:inline">Shop</span>
        <span className="sm:hidden sr-only">Shop</span>
      </Item>
      <Item href="/orders">
        <ReceiptText className="h-5 w-5" aria-hidden />
        <span className="hidden sm:inline">My orders</span>
        <span className="sr-only sm:hidden">My orders</span>
      </Item>
      <Item href="/cart">
        <span className="relative inline-flex">
          <ShoppingCart className="h-5 w-5" aria-hidden />
          {count > 0 && (
            <span className="absolute -right-2.5 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-tq-400 px-1 text-[11px] font-bold leading-none text-cocoa-950">
              {count}
            </span>
          )}
        </span>
        <span className="hidden sm:inline">Cart</span>
        <span className="sr-only sm:hidden">Cart, {count} items</span>
      </Item>
    </>
  );
}

function PlainLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={cn(LINK, "border-transparent")}>
      {children}
    </Link>
  );
}

export function ShopShell({ children }: { children: React.ReactNode }) {
  const { count } = useCart();
  const { user, logout } = useSession();
  const online = useOnline();
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-cocoa-700 bg-cocoa-900/95 text-sand-50 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 pt-2">
          <Link href="/" aria-label="StockSense home" className="pb-2">
            <Logo className="text-xl sm:text-2xl" markClassName="h-8 w-8" />
          </Link>
          <nav aria-label="Main" className="flex items-center gap-4 sm:gap-6">
            <Suspense fallback={<MainLinks count={0} active={false} />}>
              <MainLinks count={count} active />
            </Suspense>
            {user && (
              <Link href="/account" className="mb-1 flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline underline-offset-4">
                <UserRound className="h-5 w-5" aria-hidden />
                <span className="hidden sm:inline">Account</span>
                <span className="sr-only sm:hidden">My account</span>
              </Link>
            )}
            {user ? (
              <button type="button" onClick={() => logout()} className="mb-1 flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline underline-offset-4">
                <LogOut className="h-5 w-5" aria-hidden />
                <span className="hidden sm:inline">Sign out</span>
                <span className="sr-only sm:hidden">Sign out</span>
              </button>
            ) : (
              <Link href="/login" className={buttonClasses("secondary", "sm", "mb-1 gap-2")}>
                <LogIn className="h-4 w-4" aria-hidden /> Sign in
              </Link>
            )}
          </nav>
        </div>
        {!online && (
          <p role="status" className="bg-warn-400 px-4 py-1.5 text-center text-sm font-semibold text-cocoa-950">
            You are offline. You can browse products you have already seen, but you can’t place orders.
          </p>
        )}
      </header>
      <main id="main" className="w-full flex-1 text-sand-50">
        <Container>{children}</Container>
      </main>
      <SiteFooter />
      <Assistant />
    </div>
  );
}
