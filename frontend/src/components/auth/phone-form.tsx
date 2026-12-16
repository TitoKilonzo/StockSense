"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { ErrorNote } from "@/components/ui/states";
import { ApiError, authApi, errorText } from "@/lib/api";
import { useSession } from "@/lib/session";

const RESEND_SECONDS = 60;

/** Phone sign-in: enter the number, get a 6-digit SMS code, enter it. New numbers become customer accounts. */
export function PhoneForm({ onDone }: { onDone: () => void }) {
  const { loginWithPhone } = useSession();
  const [step, setStep] = useState<"number" | "code">("number");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    setFieldError("");
    try {
      await authApi("phone/request", { phone });
      setStep("code");
      setCode("");
      setWait(RESEND_SECONDS);
    } catch (err) {
      if (err instanceof ApiError && err.fields.phone) setFieldError(err.fields.phone);
      else setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await loginWithPhone(phone, code);
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  if (step === "number") {
    return (
      <form onSubmit={send} className="flex flex-col gap-4">
        <Input
          tone="cocoa"
          label="Phone number"
          hint="We will text you a 6-digit code. New numbers get a customer account."
          inputMode="tel"
          autoComplete="tel"
          placeholder="0712 345 678"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={fieldError}
          required
        />
        {error && <ErrorNote message={error} />}
        <div>
          <Button type="submit" busy={busy}>Send code</Button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={verify} className="flex flex-col gap-4">
      <Input
        tone="cocoa"
        label="6-digit code"
        hint={`Sent to ${phone}.`}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        pattern="\d{6}"
        placeholder="123456"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        required
        autoFocus
      />
      {error && <ErrorNote message={error} />}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" busy={busy} disabled={code.length !== 6}>Sign in</Button>
        <button type="button" onClick={() => send()} disabled={wait > 0 || busy} className="text-sm font-semibold underline underline-offset-4 disabled:no-underline disabled:opacity-60">
          {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
        </button>
        <button type="button" onClick={() => { setStep("number"); setError(""); }} className="text-sm font-semibold underline underline-offset-4">
          Change number
        </button>
      </div>
    </form>
  );
}
