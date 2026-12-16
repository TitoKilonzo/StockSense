"use client";

import { useState } from "react";
import { DataTable, PageHead, Sheet, Toolbar } from "./sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorNote, Loading } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { ApiError, api, errorText } from "@/lib/api";
import { dateOnly, fullName, ROLE_LABEL } from "@/lib/format";
import { useDebounced, useInvalidate, usePage, usePaged } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { ManagedUser, Page, Role } from "@/lib/types";

const PAGE_SIZE = 20;
const ROLES = Object.keys(ROLE_LABEL) as Role[];
const blank = { username: "", email: "", first_name: "", last_name: "", phone: "", role: "staff" as Role, is_active: true, password: "" };

function UserModal(props: { user: ManagedUser | "new" | null; onClose: () => void }) {
  const u = props.user;
  return <UserModalInner key={u === null ? "closed" : u === "new" ? "new" : u.id} {...props} />;
}

function UserModalInner({ user, onClose }: { user: ManagedUser | "new" | null; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const [v, setV] = useState(() => (user && user !== "new" ? { ...blank, ...user, password: "" } : blank));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const creating = user === "new";


  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!user) return;
    setBusy(true);
    setError("");
    setFields({});
    const body: Record<string, unknown> = { ...v };
    if (!v.password) delete body.password;
    try {
      if (creating) await api("users", { method: "POST", body });
      else await api(`users/${user.id}`, { method: "PATCH", body });
      await invalidate("users");
      toast.ok(creating ? `${v.username} created.` : `${v.username} saved.`);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setFields(e.fields);
      else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={!!user} title={creating ? "Add a team member" : "Edit user"} onClose={onClose} wide>
      {user && (
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Input label="First name" value={v.first_name} onChange={set("first_name")} error={fields.first_name} />
          <Input label="Last name" value={v.last_name} onChange={set("last_name")} error={fields.last_name} />
          <Input label="Username" value={v.username} onChange={set("username")} error={fields.username} autoCapitalize="none" required />
          <Input label="Email" type="email" value={v.email} onChange={set("email")} error={fields.email} required />
          <Input label="Phone" inputMode="tel" value={v.phone} onChange={set("phone")} error={fields.phone} />
          <Select label="Role" value={v.role} onChange={set("role")} error={fields.role}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
          <Input
            label={creating ? "Password" : "New password (optional)"}
            type="password"
            autoComplete="new-password"
            hint={creating ? "At least 10 characters." : "Leave blank to keep the current password."}
            value={v.password}
            onChange={set("password")}
            error={fields.password}
            required={creating}
          />
          <Checkbox label="Can sign in" checked={v.is_active} onChange={(e) => setV((s) => ({ ...s, is_active: e.target.checked }))} />
          {error && (
            <div className="sm:col-span-2">
              <ErrorNote message={error} />
            </div>
          )}
          <div className="flex justify-end gap-3 sm:col-span-2">
            <Button variant="quiet" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              {creating ? "Add user" : "Save changes"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function UsersView() {
  const [text, setText] = useState("");
  const [role, setRole] = useState("");
  const [editing, setEditing] = useState<ManagedUser | "new" | null>(null);
  const search = useDebounced(text.trim());
  const [page, setPage] = usePage(`${search}|${role}`);
  const { rows, count, error, isLoading, mutate } = usePaged<ManagedUser>("users", { search, role, ordering: "username", page_size: PAGE_SIZE }, page);

  const toast = useToast();
  const { user: me } = useSession();

  /** The row flips to Blocked or Active immediately; a refusal puts it back and explains why. */
  async function toggleAccess(u: ManagedUser) {
    const flip = (cur?: Page<ManagedUser>) => cur && { ...cur, results: cur.results.map((r) => (r.id === u.id ? { ...r, is_active: !u.is_active } : r)) };
    try {
      await mutate(async (cur) => {
        await api(`users/${u.id}`, { method: "PATCH", body: { is_active: !u.is_active } });
        return flip(cur);
      }, { optimisticData: (cur) => flip(cur) ?? { count: 0, next: null, previous: null, results: [] }, rollbackOnError: true, revalidate: true });
      toast.ok(u.is_active ? `${fullName(u)} is blocked.` : `${fullName(u)} can sign in again.`);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <>
      <PageHead title="Users" action={<Button onClick={() => setEditing("new")}>Add a team member</Button>} />
      <Sheet>
        <Toolbar>
          <div className="min-w-48 flex-1">
            <Input label="Search" type="search" placeholder="Name, username, email or phone" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="min-w-44">
            <Select label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">Everyone</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
          </div>
        </Toolbar>
        {error ? (
          <ErrorNote message={errorText(error)} onRetry={() => mutate()} />
        ) : isLoading ? (
          <Loading tone="sand" />
        ) : rows.length === 0 ? (
          <EmptyState tone="sand" title="No users match">
            Change the search or choose Everyone.
          </EmptyState>
        ) : (
          <>
            <DataTable
              caption="Users"
              rows={rows}
              rowKey={(u) => u.id}
              columns={[
                {
                  header: "Person",
                  cell: (u) => (
                    <span>
                      <span className="block font-semibold">{fullName(u)}</span>
                      <span className="text-xs text-bark">{u.email}</span>
                    </span>
                  ),
                },
                { header: "Role", cell: (u) => ROLE_LABEL[u.role] },
                { header: "Joined", cell: (u) => dateOnly(u.date_joined) },
                { header: "Access", cell: (u) => <Badge tone={u.is_active ? "good" : "bad"}>{u.is_active ? "Active" : "Blocked"}</Badge> },
                {
                  header: "Actions",
                  cell: (u) => (
                    <span className="flex gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setEditing(u)}>
                        Edit
                      </Button>
                      {u.id !== me?.id && (
                        <Button size="sm" variant="quiet" onClick={() => toggleAccess(u)}>
                          {u.is_active ? "Block" : "Unblock"}
                        </Button>
                      )}
                    </span>
                  ),
                },
              ]}
            />
            <Pagination page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} />
          </>
        )}
      </Sheet>
      <UserModal user={editing} onClose={() => setEditing(null)} />
    </>
  );
}
