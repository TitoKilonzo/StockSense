"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import useSWR from "swr";
import { Assistant } from "@/components/assistant/assistant-lazy";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Loading } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import { Logo } from "@/components/brand/logo";
import { BarChart3, Bell, ChevronDown, ClipboardList, LayoutDashboard, LogOut, Menu, Package, Search, Store, UserRound, Users, X, type LucideIcon } from "lucide-react";
import { Clock } from "./console";
import { ROLE_LABEL, fullName } from "@/lib/format";
import { MANAGER_ROLES, TEAM_ROLES, hasRole, useSession } from "@/lib/session";
import type { Dashboard, Role, User } from "@/lib/types";

interface Leaf {
  href: string;
  label: string;
  roles?: Role[];
}
interface Entry {
  label: string;
  Icon: LucideIcon;
  roles: Role[];
  href?: string;
  items?: Leaf[];
}

const NAV: Entry[] = [
  { label: "Overview", href: "/admin", Icon: LayoutDashboard, roles: TEAM_ROLES },
  {
    label: "Products",
    Icon: Package,
    roles: TEAM_ROLES,
    items: [
      { href: "/admin/products", label: "All products" },
      { href: "/admin/stock", label: "Stock ledger" },
    ],
  },
  {
    label: "Orders",
    Icon: ClipboardList,
    roles: TEAM_ROLES,
    items: [
      { href: "/admin/orders", label: "All orders" },
      { href: "/admin/orders?status=pending", label: "Waiting for payment" },
      { href: "/admin/payments", label: "M-Pesa payments", roles: MANAGER_ROLES },
    ],
  },
  { label: "Analytics", href: "/admin/analytics", Icon: BarChart3, roles: MANAGER_ROLES },
  {
    label: "People",
    Icon: Users,
    roles: ["admin"],
    items: [
      { href: "/admin/users", label: "Users" },
      { href: "/admin/audit", label: "Audit log" },
    ],
  },
];

const KEY = "key flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-cocoa-700/70 bg-cocoa-950/70 px-3 text-left text-sm font-semibold text-sand-50 hover:bg-cocoa-900";

function initials(user: User) {
  const letters = `${user.first_name[0] ?? ""}${user.last_name[0] ?? ""}` || user.username.slice(0, 2);
  return letters.toUpperCase();
}

/** Greeting, shop search, alerts and the signed-in person, across the top of every dashboard page. */
function TopBar({ user }: { user: User }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [bell, setBell] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const stats = useSWR<Dashboard>("dashboard");
  const d = stats.data;
  const alerts = d
    ? [
        { n: d.products_low_stock, text: "products running low", href: "/admin/products?low=1" },
        { n: d.payments_needing_review, text: "payments to check by hand", href: "/admin/payments?needs_review=true", manager: true },
        { n: d.orders_pending, text: "orders waiting for payment", href: "/admin/orders?status=pending" },
      ].filter((a) => a.n > 0 && (!a.manager || hasRole(user, MANAGER_ROLES)))
    : [];
  const count = alerts.reduce((sum, a) => sum + a.n, 0);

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

  function search(e: FormEvent) {
    e.preventDefault();
    if (window.location.pathname === "/admin/products") window.dispatchEvent(new CustomEvent("stocksense:product-search", { detail: q.trim() }));
    else router.push(`/admin/products?q=${encodeURIComponent(q.trim())}`);
  }

  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-cocoa-700 bg-cocoa-900 px-4 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="truncate font-display text-lg font-extrabold leading-tight sm:text-xl">Hi, {user.first_name || user.username}! Welcome back.</p>
        <p className="truncate text-sm text-latte">Manage stock, check sales and follow orders with ease.</p>
      </div>
      <form onSubmit={search} role="search" className="relative order-last w-full sm:order-none sm:w-72">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-latte" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search products"
          aria-label="Search products"
          className="min-h-11 w-full rounded-xl border border-cocoa-700 bg-cocoa-950 pl-9 pr-3 text-sm text-sand-50 placeholder:text-latte"
        />
      </form>
      <div className="flex items-center gap-2">
        <div ref={box} className="relative">
          <button
            type="button"
            onClick={() => setBell((o) => !o)}
            aria-label={count ? `${count} things need attention` : "No alerts"}
            aria-expanded={bell}
            className="relative grid h-11 w-11 place-items-center rounded-xl border border-cocoa-700 bg-cocoa-950 hover:bg-cocoa-800"
          >
            <Bell aria-hidden className="h-5 w-5" />
            {count > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-warn-400 ring-2 ring-cocoa-950" />}
          </button>
          {bell && (
            <div role="dialog" aria-label="Alerts" className="absolute right-0 top-13 z-40 w-72 rounded-xl border border-cocoa-600 bg-cocoa-950 p-2 shadow-2xl">
              {alerts.length === 0 ? (
                <p className="px-3 py-3 text-sm text-latte">Nothing needs your attention right now.</p>
              ) : (
                alerts.map((a) => (
                  <Link key={a.text} href={a.href} onClick={() => setBell(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-cocoa-800">
                    <span className="grid h-8 min-w-8 place-items-center rounded-lg bg-warn-400 px-1 font-bold text-cocoa-950 tabular-nums">{a.n}</span>
                    {a.text}
                  </Link>
                ))
              )}
            </div>
          )}
        </div>
        <Link href="/" aria-label="View the shop" title="View the shop" className="grid h-11 w-11 place-items-center rounded-xl border border-cocoa-700 bg-cocoa-950 hover:bg-cocoa-800">
          <Store aria-hidden className="h-5 w-5" />
        </Link>
        <Link href="/account" className="flex items-center gap-2.5 rounded-xl border border-cocoa-700 bg-cocoa-950 py-1 pl-1 pr-3 hover:bg-cocoa-800">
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

export function AdminShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useSession();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  // The drawer closes when a link inside it is used, and on Escape.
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
        <EmptyState title="Sign in to open the dashboard" action={<ButtonLink href={`/login?next=${encodeURIComponent(path)}`}>Sign in</ButtonLink>}>
          This area is for the shop team.
        </EmptyState>
      </div>
    );
  if (!hasRole(user, TEAM_ROLES))
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState title="This area is for the shop team" action={<ButtonLink href="/">Back to the shop</ButtonLink>}>
          You are signed in as a customer. Ask an admin to change your role if you should have access.
        </EmptyState>
      </div>
    );

  const entries = NAV.filter((n) => n.roles.includes(user.role)).map((n) => ({ ...n, items: n.items?.filter((i) => !i.roles || i.roles.includes(user.role)) }));
  const here = (href: string) => !href.includes("?") && (href === "/admin" ? path === "/admin" : path === href || path.startsWith(`${href}/`));
  const close = () => setOpen(false);

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-cocoa-700 bg-cocoa-950 px-4 py-2 text-sand-50 md:hidden">
        <Link href="/admin" aria-label="StockSense dashboard">
          <Logo className="text-xl" markClassName="h-8 w-8" />
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open the dashboard menu"
          aria-expanded={open}
          aria-controls="dashboard-menu"
          className="grid h-11 w-11 place-items-center rounded-lg hover:bg-cocoa-800"
        >
          <Menu className="h-6 w-6" aria-hidden />
        </button>
      </header>
      {open && <div className="fixed inset-0 z-40 bg-cocoa-950/70 md:hidden" onClick={close} aria-hidden />}
      <aside
        id="dashboard-menu"
        className={cn(
          "wood fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto p-3 text-sand-50 shadow-2xl transition-transform duration-200 motion-reduce:transition-none",
          "md:sticky md:top-0 md:z-auto md:h-dvh md:w-64 md:max-w-none md:shrink-0 md:translate-x-0 md:shadow-none",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="key flex items-center justify-between gap-2 rounded-xl border border-cocoa-700/70 bg-cocoa-950/80 px-3 py-2.5">
          <Link href="/admin" onClick={close} aria-label="StockSense dashboard">
            <Logo className="text-xl" markClassName="h-8 w-8" />
          </Link>
          <button type="button" onClick={close} aria-label="Close the dashboard menu" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-cocoa-800 md:hidden">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <p className="mb-2 mt-4 inline-block self-start rounded-md border border-warn-400/60 bg-cocoa-950/60 px-2 py-0.5 text-xs font-bold text-warn-400">Manage</p>
        <nav aria-label="Dashboard" className="flex flex-col gap-2">
          {entries.map((n) => {
            const childActive = !!n.items?.some((i) => here(i.href));
            if (!n.items) {
              const on = here(n.href!);
              return (
                <Link key={n.label} href={n.href!} onClick={close} aria-current={on ? "page" : undefined} className={KEY}>
                  <span aria-hidden className={cn("h-5 w-1 rounded-full", on ? "bg-tq-400" : "bg-cocoa-600")} />
                  <n.Icon className="h-[18px] w-[18px] shrink-0" aria-hidden strokeWidth={1.75} />
                  {n.label}
                </Link>
              );
            }
            const isOpen = toggled[n.label] ?? childActive;
            return (
              <div key={n.label} className="flex flex-col gap-1.5">
                <button type="button" aria-expanded={isOpen} onClick={() => setToggled((t) => ({ ...t, [n.label]: !isOpen }))} className={KEY}>
                  <span aria-hidden className={cn("h-5 w-1 rounded-full", childActive ? "bg-tq-400" : "bg-cocoa-600")} />
                  <n.Icon className="h-[18px] w-[18px] shrink-0" aria-hidden strokeWidth={1.75} />
                  <span className="flex-1">{n.label}</span>
                  <ChevronDown aria-hidden className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", isOpen && "rotate-180")} />
                </button>
                {isOpen && (
                  <ul className="flex flex-col gap-0.5 rounded-xl bg-cocoa-950/60 p-1.5 shadow-[inset_0_2px_6px_rgb(0_0_0/0.5)]">
                    {n.items.map((i) => (
                      <li key={i.href}>
                        <Link
                          href={i.href}
                          onClick={close}
                          aria-current={here(i.href) ? "page" : undefined}
                          className={cn("flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm", here(i.href) ? "font-bold text-tq-300" : "text-sand-100 hover:bg-cocoa-800")}
                        >
                          <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", here(i.href) ? "bg-tq-400" : "bg-cocoa-600")} />
                          {i.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>
        <div className="mt-auto flex flex-col gap-2 pt-5">
          <Clock className="key rounded-xl border border-cocoa-700/70 bg-cocoa-950/80 px-4 py-2.5" />
          <Link href="/account" onClick={close} className={KEY}>
            <UserRound className="h-[18px] w-[18px]" aria-hidden /> My account
          </Link>
          <button type="button" onClick={signOut} className={cn(KEY, "text-danger-400")}>
            <LogOut className="h-[18px] w-[18px]" aria-hidden /> Sign out
          </button>
        </div>
      </aside>
      <main id="main" className="min-w-0 flex-1 px-4 py-5 text-sand-50 md:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <TopBar user={user} />
          {children}
        </div>
      </main>
      <Assistant />
    </div>
  );
}

/** Hides a page from roles that the API would refuse anyway, so people see a reason rather than an error. */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useSession();
  if (!hasRole(user, roles))
    return (
      <EmptyState title="You don’t have access to this page">
        {roles.includes("manager") ? "Managers and admins can open it." : "Only admins can open it."}
      </EmptyState>
    );
  return <>{children}</>;
}
