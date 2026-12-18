"use client";

import { Bell, ClipboardList, LayoutDashboard, LogOut, Menu, ShoppingCart, Store, UserRound, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import useSWR from "swr";
import { Assistant } from "@/components/assistant/assistant-lazy";
import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Loading } from "@/components/ui/states";
import { Clock } from "@/components/admin/console";
import { useCart } from "@/lib/cart";
import { cn } from "@/lib/cn";
import { ROLE_LABEL, fullName } from "@/lib/format";
import { TEAM_ROLES, hasRole, useSession } from "@/lib/session";
import type { Order, Page, User } from "@/lib/types";

interface Item {
  href: string;
  label: string;
  Icon: LucideIcon;
}

const KEY = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-sand-100 transition-colors hover:bg-cocoa-800";

function initials(user: User) {
  const letters = `${user.first_name[0] ?? ""}${user.last_name[0] ?? ""}` || user.username.slice(0, 2);
  return letters.toUpperCase();
}

function TopBar({ user }: { user: User }) {
  const [bell, setBell] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { count: cartCount } = useCart();
  const waiting = useSWR<Page<Order>>("orders?status=pending&page_size=1").data?.count ?? 0;

  useEffect(() => {
    if (!bell) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setBell(false);
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setBell(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [bell]);

  const ICON = "relative grid h-10 w-10 place-items-center rounded-lg text-latte transition-colors hover:bg-cocoa-800 hover:text-sand-50";
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-cocoa-700 pb-4">
      <div className="min-w-0 flex-1 basis-56">
        <p className="truncate font-display text-lg font-extrabold leading-tight sm:text-xl">Hi, {user.first_name || user.username}! Welcome back.</p>
        <p className="truncate text-sm text-latte">Follow your orders, receipts and what you spend.</p>
      </div>
      <div className="flex items-center gap-1">
        <div ref={box} className="relative">
          <button type="button" onClick={() => setBell((o) => !o)} aria-label={waiting ? `${waiting} orders waiting for payment` : "No alerts"} aria-expanded={bell} className={ICON}>
            <Bell aria-hidden className="h-5 w-5" />
            {waiting > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-warn-400 ring-2 ring-cocoa-950" />}
          </button>
          {bell && (
            <div role="dialog" aria-label="Alerts" className="absolute right-0 top-12 z-40 w-72 rounded-xl border border-cocoa-600 bg-cocoa-950 p-2 shadow-2xl">
              {waiting === 0 ? (
                <p className="px-3 py-3 text-sm text-latte">Nothing is waiting on you right now.</p>
              ) : (
                <Link href="/orders?status=pending" onClick={() => setBell(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-cocoa-800">
                  <span className="grid h-8 min-w-8 place-items-center rounded-lg bg-warn-400 px-1 font-bold text-cocoa-950 tabular-nums">{waiting}</span>
                  {waiting === 1 ? "order waiting for payment" : "orders waiting for payment"}
                </Link>
              )}
            </div>
          )}
        </div>
        <Link href="/cart" aria-label={`Cart, ${cartCount} items`} className={ICON}>
          <ShoppingCart aria-hidden className="h-5 w-5" />
          {cartCount > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-tq-400 px-1 text-[11px] font-bold leading-none text-cocoa-950">{cartCount}</span>}
        </Link>
        <Link href="/" aria-label="Back to the shop" title="Back to the shop" className={ICON}>
          <Store aria-hidden className="h-5 w-5" />
        </Link>
        <Link href="/account/profile" className="ml-1 flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-cocoa-800">
          <span aria-hidden className="grid h-9 w-9 place-items-center rounded-lg bg-tq-400 text-sm font-extrabold text-cocoa-950">{initials(user)}</span>
          <span className="hidden text-left leading-tight sm:block">
            <span className="block max-w-32 truncate text-sm font-semibold">{fullName(user)}</span>
            <span className="text-xs text-latte">{ROLE_LABEL[user.role]}</span>
          </span>
        </Link>
      </div>
    </div>
  );
}

export function PortalShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useSession();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  async function signOut() {
    await logout();
    router.replace("/login");
  }

  if (loading)
    return (
      <div className="px-4">
        <Loading />
      </div>
    );
  if (!user)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState title="Sign in to open your account" action={<ButtonLink href={`/login?next=${encodeURIComponent(path)}`}>Sign in</ButtonLink>}>
          Your orders, receipts and details are kept with your account.
        </EmptyState>
      </div>
    );

  const items: Item[] = [
    { href: "/account", label: "Overview", Icon: LayoutDashboard },
    { href: "/orders", label: "My orders", Icon: ClipboardList },
    { href: "/account/profile", label: "Profile and security", Icon: UserRound },
  ];
  const here = (href: string) => (href === "/account" ? path === "/account" : path === href || path.startsWith(`${href}/`));

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-cocoa-700 bg-cocoa-950 px-4 py-2 text-sand-50 md:hidden">
        <Link href="/account" aria-label="StockSense account">
          <Logo className="text-xl" markClassName="h-8 w-8" />
        </Link>
        <button type="button" onClick={() => setOpen(true)} aria-label="Open the account menu" aria-expanded={open} aria-controls="account-menu" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-cocoa-800">
          <Menu className="h-6 w-6" aria-hidden />
        </button>
      </header>
      {open && <div className="fixed inset-0 z-40 bg-cocoa-950/70 md:hidden" onClick={close} aria-hidden />}
      <aside
        id="account-menu"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-cocoa-800 bg-cocoa-950 p-4 text-sand-50 shadow-xl transition-transform duration-200 motion-reduce:transition-none",
          "md:sticky md:top-0 md:z-auto md:h-dvh md:w-60 md:max-w-none md:shrink-0 md:translate-x-0 md:shadow-none",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-cocoa-800 px-1 pb-4">
          <Link href="/account" onClick={close} aria-label="StockSense account">
            <Logo className="text-xl" markClassName="h-8 w-8" />
          </Link>
          <button type="button" onClick={close} aria-label="Close the account menu" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-cocoa-800 md:hidden">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <p className="mb-2 mt-5 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-latte">My account</p>
        <nav aria-label="Account" className="flex flex-col gap-1">
          {items.map(({ href, label, Icon }) => (
            <Link key={href} href={href} onClick={close} aria-current={here(href) ? "page" : undefined} className={cn(KEY, here(href) && "bg-cocoa-800 text-tq-300")}>
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden strokeWidth={1.75} />
              {label}
            </Link>
          ))}
          <Link href="/" onClick={close} className={KEY}>
            <Store className="h-[18px] w-[18px] shrink-0" aria-hidden strokeWidth={1.75} /> Keep shopping
          </Link>
        </nav>
        {hasRole(user, TEAM_ROLES) && (
          <>
            <p className="mb-2 mt-5 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-latte">Shop team</p>
            <Link href="/admin" onClick={close} className={KEY}>
              <LayoutDashboard className="h-[18px] w-[18px] shrink-0" aria-hidden strokeWidth={1.75} /> Shop dashboard
            </Link>
          </>
        )}
        <div className="mt-auto flex flex-col gap-1 border-t border-cocoa-800 pt-4">
          <Clock className="px-3 py-2" />
          <button type="button" onClick={signOut} className={cn(KEY, "text-danger-400")}>
            <LogOut className="h-[18px] w-[18px]" aria-hidden /> Sign out
          </button>
        </div>
      </aside>
      <main id="main" className="min-w-0 flex-1 px-4 py-6 text-sand-50 md:px-7 lg:px-9">
        <div className="mx-auto max-w-6xl">
          <TopBar user={user} />
          {children}
        </div>
      </main>
      <Assistant />
    </div>
  );
}
