"use client";

import { ArrowLeft, Check, Lock, Mail, Smartphone, User as UserIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, Divider, GlassBackdrop, GlassButton, GlassCard, GlassField, Heading, OtpInput, Rule, TextButton } from "./glass";
import { GoogleButton } from "./google-button";
import { ApiError, api, authApi, errorText } from "@/lib/api";
import type { User } from "@/lib/types";
import { TEAM_ROLES, hasRole, useSession } from "@/lib/session";

type View = "signin" | "signup" | "forgot" | "reset-code" | "new-password" | "done" | "phone" | "phone-code";

const RESEND_SECONDS = 60;
const MIN_PASSWORD = 10;

/** Where `?next=` points, or null when it is missing or not a path on this site. */
function safeNext(value: string | null): string | null {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : null;
}

/** Team members land on the dashboard and customers on their portal, unless they were sent here from a page. */
function landing(user: User, next: string | null): string {
  return next ?? (hasRole(user, TEAM_ROLES) ? "/admin" : "/account");
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Counts down once a second. `restart` starts it again from the full wait. */
function useCountdown(seconds: number) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, useCallback(() => setLeft(seconds), [seconds])] as const;
}

/**
 * Sign in, register, reset a password and sign in by phone, all on one glass card.
 * Views swap in place; the address bar follows between /login and /register.
 */
export function AuthExperience({ initial }: { initial: "signin" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { user, login, register, loginWithGoogle, loginWithPhone } = useSession();

  const [view, setView] = useState<View>(initial);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const [identity, setIdentity] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [confirm, setConfirm] = useState("");
  const [wait, restartWait] = useCountdown(RESEND_SECONDS);

  // Someone who is already signed in has no business here.
  useEffect(() => {
    if (user) router.replace(landing(user, next));
  }, [user, next, router]);

  function go(to: View) {
    setView(to);
    setError("");
    setFields({});
    setCode("");
    setBusy(false);
    if (to === "signin" || to === "signup") {
      const qs = !next ? "" : `?next=${encodeURIComponent(next)}`;
      window.history.replaceState(null, "", `${to === "signin" ? "/login" : "/register"}${qs}`);
    }
  }

  /** Runs one step: shows the spinner, turns API errors into field or card messages, and stops on failure. */
  async function step(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setFields({});
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setFields(e.fields);
      else setError(errorText(e));
      setBusy(false);
      return false;
    }
    setBusy(false);
    return true;
  }

  const finish = (who: User) => router.replace(landing(who, next));

  const signIn = (e: FormEvent) => {
    e.preventDefault();
    void step(async () => {
      finish(await login(identity.trim(), password, remember));
    });
  };

  const signUp = (e: FormEvent) => {
    e.preventDefault();
    void step(async () => {
      const [first, ...rest] = fullName.trim().split(/\s+/);
      finish(await register({ email: email.trim(), password, first_name: first ?? "", last_name: rest.join(" "), phone: "" }));
    });
  };

  const sendResetCode = (e?: FormEvent) => {
    e?.preventDefault();
    void step(async () => {
      await api("auth/password-reset/request", { method: "POST", body: { email: email.trim() } });
      restartWait();
      setView("reset-code");
      setCode("");
    });
  };

  const verifyResetCode = (e: FormEvent) => {
    e.preventDefault();
    void step(async () => {
      const res = await api<{ reset_token: string }>("auth/password-reset/verify", { method: "POST", body: { email: email.trim(), code } });
      setResetToken(res.reset_token);
      setPassword("");
      setConfirm("");
      setView("new-password");
    });
  };

  const setNewPassword = (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setFields({ confirm: "The two passwords don't match." });
    void step(async () => {
      await api("auth/password-reset/confirm", { method: "POST", body: { reset_token: resetToken, new_password: password } });
      setResetToken("");
      setView("done");
    });
  };

  const sendPhoneCode = (e?: FormEvent) => {
    e?.preventDefault();
    void step(async () => {
      await authApi("phone/request", { phone });
      restartWait();
      setView("phone-code");
      setCode("");
    });
  };

  const verifyPhone = (e: FormEvent) => {
    e.preventDefault();
    void step(async () => {
      finish(await loginWithPhone(phone, code));
    });
  };

  const google = (credential: string) => {
    void step(async () => {
      finish(await loginWithGoogle(credential));
    });
  };

  const alternatives = (
    <>
      <Divider>Or continue with</Divider>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <GoogleButton onCredential={google} onError={setError} onNotice={setError} />
        <button
          type="button"
          onClick={() => go("phone")}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-sand-50/20 bg-sand-50/5 px-3 text-sm font-semibold text-sand-50 hover:bg-sand-50/10"
        >
          <Smartphone aria-hidden className="h-4 w-4" />
          Phone
        </button>
      </div>
    </>
  );

  const resend = (action: () => void) => (
    <p className="text-center text-sm text-latte">
      Didn&apos;t get it?{" "}
      {wait > 0 ? (
        <span className="font-bold text-sand-50" aria-live="off">
          Resend in {clock(wait)}
        </span>
      ) : (
        <TextButton strong onClick={action}>
          Send a new code
        </TextButton>
      )}
    </p>
  );

  const body = (() => {
    switch (view) {
      case "signin":
        return (
          <form onSubmit={signIn} className="flex flex-col gap-4" noValidate>
            <Heading plain="Welcome" accent="back!" intro="Sign in to check out, follow your orders and keep your receipts." />
            <Alert message={error} />
            <GlassField label="Email or username" icon={Mail} value={identity} onChange={(e) => setIdentity(e.target.value)} placeholder="you@example.com" autoComplete="username" required error={fields.username} />
            <GlassField label="Password" icon={Lock} reveal type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" required error={fields.password} />
            <div className="flex items-center justify-between text-sm">
              <label className="flex cursor-pointer items-center gap-2 text-sand-100">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-tq-400" />
                Remember me
              </label>
              <TextButton onClick={() => { setEmail(identity.includes("@") ? identity : email); go("forgot"); }}>Forgot password?</TextButton>
            </div>
            <GlassButton busy={busy}>Sign in</GlassButton>
            {alternatives}
            <p className="text-center text-sm text-latte">
              Don&apos;t have an account? <TextButton strong onClick={() => go("signup")}>Sign up</TextButton>
            </p>
          </form>
        );
      case "signup":
        return (
          <form onSubmit={signUp} className="flex flex-col gap-4" noValidate>
            <Heading plain="Create your" accent="account" intro="One account for your cart, your orders and your receipts." />
            <Alert message={error} />
            <GlassField label="Full name" icon={UserIcon} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Amina Hassan" autoComplete="name" required error={fields.first_name ?? fields.last_name} />
            <GlassField label="Email address" icon={Mail} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required error={fields.email} />
            <GlassField label="Password" icon={Lock} reveal type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Choose a password" autoComplete="new-password" required error={fields.password} hint={fields.password ? undefined : "At least 10 characters. Avoid common words."} />
            <GlassButton busy={busy}>Create account</GlassButton>
            {alternatives}
            <p className="text-center text-sm text-latte">
              Already have an account? <TextButton strong onClick={() => go("signin")}>Sign in</TextButton>
            </p>
          </form>
        );
      case "forgot":
        return (
          <form onSubmit={sendResetCode} className="flex flex-col gap-4" noValidate>
            <Heading plain="Forgot" accent="password?" intro="Enter your email and we'll send a 6-digit code to reset it." />
            <Alert message={error} />
            <GlassField label="Email address" icon={Mail} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required autoFocus error={fields.email} />
            <GlassButton busy={busy}>Send code</GlassButton>
            <p className="text-center text-sm text-latte">
              Remembered it? <TextButton strong onClick={() => go("signin")}>Sign in</TextButton>
            </p>
          </form>
        );
      case "reset-code":
        return (
          <form onSubmit={verifyResetCode} className="flex flex-col gap-5">
            <Heading plain="Verify your" accent="email" intro={`If ${email} has an account, we sent it a 6-digit code. Enter it below.`} />
            <Alert message={error} />
            <OtpInput label="Reset code" value={code} onChange={setCode} />
            {resend(() => sendResetCode())}
            <GlassButton busy={busy} disabled={code.length !== 6}>Verify code</GlassButton>
            <p className="text-center text-sm text-latte">
              Wrong email? <TextButton strong onClick={() => go("forgot")}>Change it</TextButton>
            </p>
          </form>
        );
      case "new-password":
        return (
          <form onSubmit={setNewPassword} className="flex flex-col gap-4" noValidate>
            <Heading plain="Create new" accent="password" intro="Choose something you haven't used here before." />
            <Alert message={error} />
            <GlassField label="New password" icon={Lock} reveal type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required autoFocus error={fields.new_password} />
            <GlassField label="Confirm password" icon={Lock} reveal type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required error={fields.confirm} />
            <ul className="flex flex-col gap-1">
              <Rule ok={password.length >= MIN_PASSWORD}>At least {MIN_PASSWORD} characters</Rule>
              <Rule ok={confirm.length > 0 && password === confirm}>Both passwords match</Rule>
            </ul>
            <GlassButton busy={busy}>Reset password</GlassButton>
          </form>
        );
      case "done":
        return (
          <div className="flex flex-col items-center gap-4 pb-1 text-center">
            <span className="grid h-16 w-16 animate-pop place-items-center rounded-full bg-gradient-to-b from-tq-300 to-tq-500 text-cocoa-950 shadow-[0_0_40px_-4px_rgb(37_220_205/0.7)]">
              <Check aria-hidden className="h-8 w-8" strokeWidth={3} />
            </span>
            <div role="status">
              <h1 className="font-display text-[1.75rem] font-extrabold leading-tight text-sand-50">
                Password <span className="text-tq-400">reset!</span>
              </h1>
              <p className="mt-1.5 text-sm text-latte">Your password has been changed. You can now sign in with it.</p>
            </div>
            <GlassButton type="button" onClick={() => { setIdentity(email); setPassword(""); go("signin"); }}>Back to sign in</GlassButton>
          </div>
        );
      case "phone":
        return (
          <form onSubmit={sendPhoneCode} className="flex flex-col gap-4" noValidate>
            <Heading plain="Sign in with your" accent="phone" intro="We'll text you a 6-digit code. New numbers get a customer account." />
            <Alert message={error} />
            <GlassField label="Phone number" icon={Smartphone} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" autoComplete="tel" required autoFocus error={fields.phone} />
            <GlassButton busy={busy}>Send code</GlassButton>
            <p className="text-center text-sm text-latte">
              Prefer email? <TextButton strong onClick={() => go("signin")}>Sign in</TextButton>
            </p>
          </form>
        );
      case "phone-code":
        return (
          <form onSubmit={verifyPhone} className="flex flex-col gap-5">
            <Heading plain="Enter your" accent="code" intro={`We texted a 6-digit code to ${phone}.`} />
            <Alert message={error} />
            <OtpInput label="SMS code" value={code} onChange={setCode} />
            {resend(() => sendPhoneCode())}
            <GlassButton busy={busy} disabled={code.length !== 6}>Verify and sign in</GlassButton>
            <p className="text-center text-sm text-latte">
              Wrong number? <TextButton strong onClick={() => go("phone")}>Change it</TextButton>
            </p>
          </form>
        );
    }
  })();

  return (
    <main className="relative grid min-h-dvh place-items-center px-4 py-24">
      <GlassBackdrop />
      <Link
        href="/"
        className="absolute left-4 top-4 inline-flex min-h-10 items-center gap-2 rounded-full border border-sand-50/20 bg-cocoa-950/40 px-4 text-sm font-semibold text-sand-50 backdrop-blur hover:bg-sand-50/10 sm:left-8 sm:top-6"
      >
        <ArrowLeft aria-hidden className="h-4 w-4" />
        Back home
      </Link>
      <GlassCard viewKey={view}>{body}</GlassCard>
    </main>
  );
}
