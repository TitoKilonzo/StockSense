"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useCart } from "@/lib/cart";
import { useOnline } from "@/lib/hooks";
import { TEAM_ROLES, hasRole, useSession } from "@/lib/session";
import { Logo } from "@/components/brand/logo";
import { Assistant } from "@/components/assistant/assistant-lazy";
import { SiteFooter } from "./site-footer";
import { Container } from "./container";
import { LayoutDashboard, LogIn, LogOut, Menu, ReceiptText, ShoppingCart, Store, UserRound, X } from "lucide-react";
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
  const router = useRouter();
  const online = useOnline();
  const [menu, setMenu] = useState(false);
  const close = () => setMenu(false);
  const signOut = async () => {
    close();
    await logout();
    router.replace("/login");
  };
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menu]);
  const ROW = "flex min-h-12 items-center gap-3 rounded-lg px-3 text-base font-semibold hover:bg-cocoa-800";
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-cocoa-700 bg-cocoa-900/95 text-sand-50 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 pt-2">
          <Link href="/" aria-label="StockSense home" className="pb-2">
            <Logo className="text-xl sm:text-2xl" markClassName="h-8 w-8" />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-6 sm:flex">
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
              <button type="button" onClick={signOut} className="mb-1 flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline underline-offset-4">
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
          <div className="flex items-center gap-1 sm:hidden">
            <Link href="/cart" aria-label={`Cart, ${count} items`} className="relative grid h-11 w-11 place-items-center rounded-lg hover:bg-cocoa-800">
              <ShoppingCart className="h-6 w-6" aria-hidden />
              {count > 0 && (
                <span className="absolute right-0.5 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-tq-400 px-1 text-[11px] font-bold leading-none text-cocoa-950">{count}</span>
              )}
            </Link>
            <button type="button" onClick={() => setMenu((o) => !o)} aria-label={menu ? "Close the menu" : "Open the menu"} aria-expanded={menu} aria-controls="shop-menu" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-cocoa-800">
              {menu ? <X className="h-6 w-6" aria-hidden /> : <Menu className="h-6 w-6" aria-hidden />}
            </button>
          </div>
        </div>
        {menu && (
          <>
            <div className="fixed inset-0 top-[57px] z-10 bg-cocoa-950/60 sm:hidden" onClick={close} aria-hidden />
            <nav id="shop-menu" aria-label="Menu" className="relative z-20 flex animate-swap flex-col gap-1 border-t border-cocoa-700 bg-cocoa-900 p-2 shadow-2xl sm:hidden">
              <Link href="/" onClick={close} className={ROW}><Store className="h-5 w-5" aria-hidden /> Shop</Link>
              <Link href="/orders" onClick={close} className={ROW}><ReceiptText className="h-5 w-5" aria-hidden /> My orders</Link>
              {user && hasRole(user, TEAM_ROLES) && <Link href="/admin" onClick={close} className={ROW}><LayoutDashboard className="h-5 w-5" aria-hidden /> Dashboard</Link>}
              {user && <Link href="/account" onClick={close} className={ROW}><UserRound className="h-5 w-5" aria-hidden /> My account</Link>}
              {user ? (
                <button type="button" onClick={signOut} className={cn(ROW, "text-left")}><LogOut className="h-5 w-5" aria-hidden /> Sign out</button>
              ) : (
                <Link href="/login" onClick={close} className={cn(ROW, "text-tq-300")}><LogIn className="h-5 w-5" aria-hidden /> Sign in</Link>
              )}
            </nav>
          </>
        )}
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
