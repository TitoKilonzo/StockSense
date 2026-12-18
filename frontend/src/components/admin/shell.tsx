"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Assistant } from "@/components/assistant/assistant-lazy";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Loading } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import { Logo } from "@/components/brand/logo";
import { BarChart3, ClipboardList, History, LayoutDashboard, LogOut, Menu, Package, ScrollText, Smartphone, Store, UserRound, Users, X, type LucideIcon } from "lucide-react";
import { ROLE_LABEL, fullName } from "@/lib/format";
import { MANAGER_ROLES, TEAM_ROLES, hasRole, useSession } from "@/lib/session";
import type { Role } from "@/lib/types";

const NAV: { href: string; label: string; roles: Role[]; Icon: LucideIcon }[] = [
  { href: "/admin", label: "Dashboard", Icon: LayoutDashboard, roles: TEAM_ROLES },
  { href: "/admin/products", label: "Products", Icon: Package, roles: TEAM_ROLES },
  { href: "/admin/stock", label: "Stock ledger", Icon: History, roles: TEAM_ROLES },
  { href: "/admin/orders", label: "Orders", Icon: ClipboardList, roles: TEAM_ROLES },
  { href: "/admin/analytics", label: "Analytics", Icon: BarChart3, roles: MANAGER_ROLES },
  { href: "/admin/payments", label: "Payments", Icon: Smartphone, roles: MANAGER_ROLES },
  { href: "/admin/users", label: "Users", Icon: Users, roles: ["admin"] },
  { href: "/admin/audit", label: "Audit log", Icon: ScrollText, roles: ["admin"] },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useSession();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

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

  const items = NAV.filter((n) => n.roles.includes(user.role));
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));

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
      {open && <div className="fixed inset-0 z-40 bg-cocoa-950/70 md:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        id="dashboard-menu"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-cocoa-950 text-sand-50 shadow-2xl transition-transform duration-200 motion-reduce:transition-none",
          "md:sticky md:top-0 md:z-auto md:h-dvh md:w-60 md:max-w-none md:shrink-0 md:translate-x-0 md:shadow-none",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-2">
          <div className="flex flex-col gap-3">
            <Link href="/admin" aria-label="StockSense dashboard">
              <Logo className="text-xl" markClassName="h-8 w-8" />
            </Link>
            <p className="text-sm text-latte">
              {fullName(user)} <span className="text-sand-50">({ROLE_LABEL[user.role]})</span>
            </p>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close the dashboard menu" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-cocoa-800 md:hidden">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <nav aria-label="Dashboard" className="flex flex-col gap-1 px-2 py-2">
          {items.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setOpen(false)}
              aria-current={active(n.href) ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center rounded-lg border-l-4 px-3 font-semibold",
                active(n.href) ? "border-tq-400 bg-cocoa-800" : "border-transparent hover:bg-cocoa-900",
              )}
            >
              <n.Icon className="mr-2.5 h-5 w-5 shrink-0" aria-hidden strokeWidth={1.75} />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-1 px-4 pb-5 pt-3 text-sm">
          <Link href="/account" onClick={() => setOpen(false)} className="inline-flex min-h-10 items-center gap-2 font-semibold underline-offset-4 hover:underline">
            <UserRound className="h-4 w-4" aria-hidden /> My account
          </Link>
          <Link href="/" onClick={() => setOpen(false)} className="inline-flex min-h-10 items-center gap-2 font-semibold underline-offset-4 hover:underline">
            <Store className="h-4 w-4" aria-hidden /> View the shop
          </Link>
          <button type="button" onClick={signOut} className="inline-flex min-h-10 items-center gap-2 text-left font-semibold underline-offset-4 hover:underline">
            <LogOut className="h-4 w-4" aria-hidden /> Sign out
          </button>
        </div>
      </aside>
      <main id="main" className="min-w-0 flex-1 px-4 py-6 text-sand-50 md:px-8">
        <div className="mx-auto max-w-5xl">{children}</div>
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
