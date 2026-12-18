"use client";

import { BarChart3, ClipboardList, LayoutDashboard, PackageSearch } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useSWRConfig } from "swr";
import { PageHead, Sheet } from "@/components/admin/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { ApiError, api, errorText } from "@/lib/api";
import { ROLE_LABEL, dateOnly } from "@/lib/format";
import { MANAGER_ROLES, hasRole, useSession } from "@/lib/session";
import type { User } from "@/lib/types";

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
    <Sheet title="Your details">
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
    </Sheet>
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
    <Sheet title="Sign-in and security">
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
    </Sheet>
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
    <Sheet title="Your workspace">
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
    </Sheet>
  );
}

export function ProfileView() {
  const { user } = useSession();
  if (!user) return null;
  const team = hasRole(user, ["staff", "manager", "admin"]);
  return (
    <>
      <PageHead title="Profile and security" />
      <p className="-mt-3 mb-5 text-latte">{ROLE_LABEL[user.role]}, member since {dateOnly(user.date_joined)}</p>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <ProfileCard key={`${user.first_name}|${user.last_name}|${user.phone}`} user={user} />
          {team && <Workspace user={user} />}
        </div>
        <SecurityCard user={user} />
      </div>
    </>
  );
}
