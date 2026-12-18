"use client";

import { BarChart3, ClipboardList, LayoutDashboard, PackageSearch, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { Insights } from "./insights";
import { ApiError, api, errorText } from "@/lib/api";
import { dateOnly, dateTime, fullName, kes, ORDER_STATUS_LABEL, ROLE_LABEL } from "@/lib/format";
import { MANAGER_ROLES, TEAM_ROLES, hasRole, useSession } from "@/lib/session";
import type { Order, Page, User } from "@/lib/types";

function Card({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl bg-sand-100 p-5 text-cocoa-900 ${className}`}>
      <h2 className="mb-3 font-display text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

const initials = (u: User) => (fullName(u).split(/\s+/).map((w) => w[0]).slice(0, 2).join("") || "?").toUpperCase();

function ProfileCard({ user }: { user: User }) {
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const [v, setV] = useState({ first_name: user.first_name, last_name: user.last_name, phone: user.phone });
  const [fields, setFields] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const dirty = v.first_name !== user.first_name || v.last_name !== user.last_name || v.phone !== user.phone;

  async function save(e: FormEvent) {
    e.preventDefault();
    setFields({});
    try {
      // The name at the top of the page changes immediately; a rejected number puts everything back.
      await mutate<User>("session", api<User>("auth/me", { method: "PATCH", body: v }), {
        optimisticData: { ...user, ...v },
        rollbackOnError: true,
        populateCache: (updated: User) => updated,
        revalidate: false,
      });
      toast.ok("Profile saved.");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setFields(err.fields);
      else toast.error(errorText(err));
    }
  }

  return (
    <Card title="Your details">
      <form onSubmit={save} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Input label="First name" value={v.first_name} onChange={set("first_name")} error={fields.first_name} autoComplete="given-name" />
          <Input label="Last name" value={v.last_name} onChange={set("last_name")} error={fields.last_name} autoComplete="family-name" />
        </div>
        <Input label="M-Pesa phone number" hint="Used to prefill checkout." inputMode="tel" value={v.phone} onChange={set("phone")} error={fields.phone} autoComplete="tel" />
        <div>
          <Button type="submit" variant="dark" disabled={!dirty}>Save changes</Button>
        </div>
      </form>
    </Card>
  );
}

function SecurityCard({ user }: { user: User }) {
  const toast = useToast();
  const [v, setV] = useState({ old_password: "", new_password: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function change(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFields({});
    try {
      await api("auth/change-password", { method: "POST", body: v });
      setV({ old_password: "", new_password: "" });
      toast.ok("Password changed.");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setFields(err.fields);
      else toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Sign-in and security">
      <ul className="mb-4 flex flex-col gap-1.5 text-sm">
        <li className="flex items-center justify-between gap-3"><span>Email</span><span className="truncate text-bark">{user.email.endsWith("@phone.invalid") ? "Not added" : user.email}</span></li>
        <li className="flex items-center justify-between gap-3"><span>Password</span><Badge tone={user.has_password ? "good" : "warn"}>{user.has_password ? "Set" : "Not set"}</Badge></li>
        <li className="flex items-center justify-between gap-3"><span>Google</span><Badge tone={user.google_linked ? "good" : "warn"}>{user.google_linked ? "Linked" : "Not linked"}</Badge></li>
        <li className="flex items-center justify-between gap-3"><span>Phone</span><span className="text-bark">{user.phone || "Not added"}</span></li>
      </ul>
      {user.has_password ? (
        <form onSubmit={change} className="flex flex-col gap-3">
          <Input label="Current password" type="password" autoComplete="current-password" value={v.old_password} onChange={(e) => setV((s) => ({ ...s, old_password: e.target.value }))} error={fields.old_password} required />
          <Input label="New password" type="password" autoComplete="new-password" hint="At least 10 characters. Avoid common words." value={v.new_password} onChange={(e) => setV((s) => ({ ...s, new_password: e.target.value }))} error={fields.new_password} required />
          <div>
            <Button type="submit" variant="dark" busy={busy}>Change password</Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-bark">You sign in with Google or a phone code, so there is no password to change.</p>
      )}
    </Card>
  );
}

function RecentOrders() {
  const { data, error, isLoading, mutate } = useSWR<Page<Order>>("orders?ordering=-created_at&page_size=4");
  if (error) return <ErrorNote message={errorText(error)} onRetry={() => mutate()} />;
  if (isLoading || !data) return <Loading tone="sand" label="Loading your orders" />;
  if (data.results.length === 0) {
    return (
      <EmptyState title="No orders yet" action={<ButtonLink href="/">Start shopping</ButtonLink>}>
        When you place an order it appears here, with its receipt.
      </EmptyState>
    );
  }
  return (
    <>
      <ul className="flex flex-col divide-y divide-dotted divide-cocoa-900/40">
        {data.results.map((o) => (
          <li key={o.id}>
            <Link href={`/orders/${o.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:underline underline-offset-4">
              <span>
                <span className="block font-bold">{o.reference}</span>
                <span className="text-sm text-bark">{dateTime(o.created_at)}</span>
              </span>
              <span className="flex items-center gap-3">
                <span className="font-semibold tabular-nums">{kes(o.total)}</span>
                <Badge tone={o.status === "cancelled" ? "bad" : o.status === "pending" ? "warn" : "good"}>{ORDER_STATUS_LABEL[o.status]}</Badge>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {data.count > data.results.length && <Link href="/orders" className="mt-3 inline-block text-sm font-semibold underline underline-offset-4">See all {data.count} orders</Link>}
    </>
  );
}

function Workspace({ user }: { user: User }) {
  const links = [
    { href: "/admin", label: "Shop dashboard", Icon: LayoutDashboard, show: true },
    { href: "/admin/products", label: "Products and stock", Icon: PackageSearch, show: true },
    { href: "/admin/orders", label: "Orders to handle", Icon: ClipboardList, show: true },
    { href: "/admin/analytics", label: "Analytics", Icon: BarChart3, show: hasRole(user, MANAGER_ROLES) },
  ].filter((l) => l.show);
  return (
    <Card title="Your workspace">
      <p className="mb-3 text-sm text-bark">You can work in the shop dashboard as {ROLE_LABEL[user.role].toLowerCase()}.</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {links.map(({ href, label, Icon }) => (
          <li key={href}>
            <Link href={href} className="flex min-h-11 items-center gap-2.5 rounded-lg bg-sand-50 px-3 font-semibold hover:bg-white">
              <Icon aria-hidden className="h-4 w-4" /> {label}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function Portal() {
  const { user, loading } = useSession();
  if (loading) return <Loading />;
  if (!user) {
    return (
      <EmptyState title="Sign in to open your account" action={<ButtonLink href="/login?next=/account">Sign in</ButtonLink>}>
        Your details, orders and receipts are kept with your account.
      </EmptyState>
    );
  }
  const team = hasRole(user, TEAM_ROLES);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-4">
        <span aria-hidden className="grid h-16 w-16 place-items-center rounded-full bg-tq-400 font-display text-2xl font-extrabold text-cocoa-950">{initials(user)}</span>
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{fullName(user)}</h1>
          <p className="text-latte">
            {ROLE_LABEL[user.role]}, member since {dateOnly(user.date_joined)}
          </p>
        </div>
      </header>
      <Insights />
      <h2 className="-mb-2 font-display text-2xl font-bold">Your account</h2>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {team && <Workspace user={user} />}
          <ProfileCard key={`${user.first_name}|${user.last_name}|${user.phone}`} user={user} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Recent orders">
            <RecentOrders />
            <p className="mt-3 flex items-center gap-2 text-sm text-bark"><ReceiptText aria-hidden className="h-4 w-4" /> Every order keeps a receipt.</p>
          </Card>
          <SecurityCard user={user} />
        </div>
      </div>
    </div>
  );
}
