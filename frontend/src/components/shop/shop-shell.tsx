"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useCart } from "@/lib/cart";
import { useOnline } from "@/lib/hooks";
import { useSession, TEAM_ROLES, hasRole } from "@/lib/session";
import { SHOP_NAME, SHOP_TAGLINE } from "@/lib/config";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const LINK = "flex min-h-11 items-center border-b-4 px-1 text-base font-semibold";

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
function MainLinks({ cartLabel, active }: { cartLabel: string; active: boolean }) {
  const Item = active ? NavLink : PlainLink;
  return (
    <>
      <Item href="/">Shop</Item>
      <Item href="/orders">My orders</Item>
      <Item href="/cart">{cartLabel}</Item>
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
    <div className="flex min-h-dvh flex-col">
      <header className="bg-cocoa-900 text-sand-50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 pt-3">
          <Link href="/" className="font-display text-2xl font-extrabold tracking-tight">
            {SHOP_NAME}
          </Link>
          <nav aria-label="Main" className="flex items-center gap-5">
            <Suspense fallback={<MainLinks cartLabel="Cart" active={false} />}>
              <MainLinks cartLabel={count > 0 ? `Cart (${count})` : "Cart"} active />
            </Suspense>
            {user ? (
              <button type="button" onClick={() => logout()} className="min-h-11 text-sm font-semibold underline-offset-4 hover:underline">
                Sign out
              </button>
            ) : (
              <Link href="/login" className={buttonClasses("secondary", "sm")}>
                Sign in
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
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 text-sand-50">
        {children}
      </main>
      <footer className="border-t border-cocoa-700 px-4 py-6 text-sm text-latte">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <p>{SHOP_TAGLINE}</p>
          {hasRole(user, TEAM_ROLES) && (
            <Link href="/admin" className="font-semibold text-sand-50 underline underline-offset-4">
              Open the shop dashboard
            </Link>
          )}
        </div>
      </footer>
    </div>
  );
}
