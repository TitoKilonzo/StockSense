"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Loading } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import { SHOP_NAME } from "@/lib/config";
import { ROLE_LABEL, fullName } from "@/lib/format";
import { MANAGER_ROLES, TEAM_ROLES, hasRole, useSession } from "@/lib/session";
import type { Role } from "@/lib/types";

const NAV: { href: string; label: string; roles: Role[] }[] = [
  { href: "/admin", label: "Dashboard", roles: TEAM_ROLES },
  { href: "/admin/products", label: "Products", roles: TEAM_ROLES },
  { href: "/admin/stock", label: "Stock ledger", roles: TEAM_ROLES },
  { href: "/admin/orders", label: "Orders", roles: TEAM_ROLES },
  { href: "/admin/payments", label: "Payments", roles: MANAGER_ROLES },
  { href: "/admin/users", label: "Users", roles: ["admin"] },
  { href: "/admin/audit", label: "Audit log", roles: ["admin"] },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useSession();
  const path = usePathname();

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
      <aside className="bg-cocoa-950 text-sand-50 md:sticky md:top-0 md:h-dvh md:w-60 md:shrink-0">
        <div className="flex items-center justify-between gap-3 px-4 pt-4 md:flex-col md:items-start md:pb-4">
          <Link href="/admin" className="font-display text-xl font-extrabold">
            {SHOP_NAME}
          </Link>
          <p className="text-sm text-latte">
            {fullName(user)} <span className="text-sand-50">({ROLE_LABEL[user.role]})</span>
          </p>
        </div>
        <nav aria-label="Dashboard" className="flex gap-1 overflow-x-auto px-2 py-2 md:flex-col md:overflow-visible">
          {items.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              className={cn(
                "flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-lg border-b-4 px-3 font-semibold md:border-b-0 md:border-l-4",
                active(n.href) ? "border-tq-400 bg-cocoa-800" : "border-transparent hover:bg-cocoa-900",
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex gap-4 px-4 pb-3 text-sm md:absolute md:bottom-0 md:flex-col md:gap-1 md:pb-5">
          <Link href="/" className="font-semibold underline underline-offset-4">
            View the shop
          </Link>
          <button type="button" onClick={() => logout()} className="text-left font-semibold underline underline-offset-4">
            Sign out
          </button>
        </div>
      </aside>
      <main id="main" className="min-w-0 flex-1 px-4 py-6 text-sand-50 md:px-8">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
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
