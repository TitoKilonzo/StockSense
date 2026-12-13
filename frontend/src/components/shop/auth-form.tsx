"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { ErrorNote } from "@/components/ui/states";
import { ApiError, errorText } from "@/lib/api";
import { useSession } from "@/lib/session";

function safeNext(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const { login, register } = useSession();
  const [values, setValues] = useState({ username: "", password: "", first_name: "", last_name: "", email: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [key]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    try {
      if (mode === "login") await login(values.username.trim(), values.password);
      else await register({ ...values, username: values.username.trim() });
      router.push(next);
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setFields(e.fields);
      else setError(errorText(e));
      setBusy(false);
    }
  }

  const register_ = mode === "register";
  return (
    <form onSubmit={submit} className="flex max-w-md flex-col gap-4">
      {register_ && (
        <div className="grid grid-cols-2 gap-3">
          <Input tone="cocoa" label="First name" value={values.first_name} onChange={set("first_name")} error={fields.first_name} autoComplete="given-name" required />
          <Input tone="cocoa" label="Last name" value={values.last_name} onChange={set("last_name")} error={fields.last_name} autoComplete="family-name" required />
        </div>
      )}
      <Input tone="cocoa" label="Username" value={values.username} onChange={set("username")} error={fields.username} autoComplete="username" autoCapitalize="none" required />
      {register_ && (
        <>
          <Input tone="cocoa" label="Email" type="email" value={values.email} onChange={set("email")} error={fields.email} autoComplete="email" required />
          <Input tone="cocoa" label="M-Pesa phone number" hint="Used to prefill checkout." inputMode="tel" value={values.phone} onChange={set("phone")} error={fields.phone} autoComplete="tel" />
        </>
      )}
      <Input
        tone="cocoa"
        label="Password"
        type="password"
        value={values.password}
        onChange={set("password")}
        error={fields.password}
        hint={register_ ? "At least 10 characters. Avoid common words." : undefined}
        autoComplete={register_ ? "new-password" : "current-password"}
        required
      />
      {error && <ErrorNote message={error} />}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" busy={busy}>
          {register_ ? "Create account" : "Sign in"}
        </Button>
        <Link href={register_ ? `/login?next=${encodeURIComponent(next)}` : `/register?next=${encodeURIComponent(next)}`} className="text-sm font-semibold underline underline-offset-4">
          {register_ ? "I already have an account" : "Create an account"}
        </Link>
      </div>
    </form>
  );
}
