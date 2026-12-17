"use client";

import { Check, Eye, EyeOff, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ClipboardEvent, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const STREAKS = [
  { place: { left: "-20%", top: "18%" }, h: 96, via: "via-tq-400/45", delay: "0s" },
  { place: { left: "-10%", top: "34%" }, h: 3, via: "via-tq-300/80", delay: "-5s" },
  { place: { right: "-20%", bottom: "22%" }, h: 112, via: "via-sand-300/40", delay: "-3s" },
  { place: { right: "-12%", bottom: "10%" }, h: 3, via: "via-sand-200/80", delay: "-8s" },
] as const;

/** Full-screen backdrop: deep cocoa with slow diagonal light streaks, turquoise and warm sand. Decorative only. */
export function GlassBackdrop() {
  return (
    <div aria-hidden className="fixed inset-0 -z-10 overflow-hidden bg-cocoa-950">
      <div className="absolute inset-0 bg-[radial-gradient(60rem_40rem_at_15%_10%,rgb(37_220_205/0.10),transparent_60%),radial-gradient(50rem_36rem_at_90%_95%,rgb(211_185_140/0.14),transparent_60%)]" />
      <div className="absolute -left-48 top-8 h-[34rem] w-[34rem] rotate-45 rounded-[4rem] border border-sand-50/[0.07]" />
      <div className="absolute -right-40 bottom-0 h-[30rem] w-[30rem] rotate-45 rounded-[4rem] border border-sand-50/[0.07]" />
      {STREAKS.map((st, i) => (
        <div key={i} className="absolute w-[140%] -rotate-[32deg]" style={st.place}>
          <div style={{ animationDelay: st.delay, height: st.h }} className={cn("w-full bg-gradient-to-r from-transparent to-transparent blur-[2px] animate-streak motion-reduce:animate-none", st.via)} />
        </div>
      ))}
    </div>
  );
}

/** The glass tile. Its height follows the content, so switching views grows and shrinks smoothly. */
export function GlassCard({ viewKey, children }: { viewKey: string; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => setHeight(entry.target.getBoundingClientRect().height));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return (
    <div className="relative w-full max-w-[26rem]">
      <div className="chamfer bg-gradient-to-br from-sand-50/40 via-sand-50/10 to-sand-50/25 p-px shadow-[0_30px_80px_-20px_rgb(0_0_0/0.7)]">
        <div className="chamfer bg-gradient-to-br from-cocoa-800/80 via-cocoa-900/80 to-cocoa-950/85 backdrop-blur-xl transition-[height] duration-300 ease-out" style={{ height }}>
          <div ref={inner} key="measure" className="px-7 pb-7 pt-9 sm:px-8">
            <div key={viewKey} className="animate-glass">
              {children}
            </div>
          </div>
        </div>
      </div>
      <span aria-hidden className="chamfer-tab-tl absolute -left-2 -top-2 h-11 w-11 bg-gradient-to-br from-tq-300/60 to-tq-500/25" />
      <span aria-hidden className="chamfer-tab-br absolute -bottom-2 -right-2 h-11 w-11 bg-gradient-to-tl from-tq-300/60 to-tq-500/25" />
    </div>
  );
}

export function Heading({ plain, accent, intro }: { plain: string; accent: string; intro?: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-tight text-sand-50">
        {plain} <span className="text-tq-400">{accent}</span>
      </h1>
      {intro && <p className="mt-1.5 text-sm leading-relaxed text-latte">{intro}</p>}
    </div>
  );
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "className"> {
  label: string;
  icon: LucideIcon;
  error?: string;
  hint?: string;
  /** Adds a show/hide button. Only for password fields. */
  reveal?: boolean;
}

export function GlassField({ label, icon: Icon, error, hint, reveal, type = "text", ...rest }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const note = error ?? hint;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-sand-100">
        {label}
      </label>
      <span
        className={cn(
          "relative flex items-center rounded-lg border bg-cocoa-950/50 transition focus-within:border-tq-400 focus-within:shadow-[0_0_0_3px_rgb(37_220_205/0.2)]",
          error ? "border-danger-400" : "border-sand-50/15",
        )}
      >
        <Icon aria-hidden className="pointer-events-none absolute left-3 h-4 w-4 text-latte" />
        <input
          id={id}
          type={reveal && shown ? "text" : type}
          aria-invalid={!!error}
          aria-describedby={note ? `${id}-note` : undefined}
          className="min-h-11 w-full bg-transparent pl-10 pr-3 text-base text-sand-50 outline-none placeholder:text-latte/70"
          style={reveal ? { paddingRight: "2.75rem" } : undefined}
          {...rest}
        />
        {reveal && (
          <button type="button" onClick={() => setShown((s) => !s)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} className="absolute right-1 grid h-9 w-9 place-items-center rounded-md text-latte hover:text-sand-50">
            {shown ? <EyeOff aria-hidden className="h-4 w-4" /> : <Eye aria-hidden className="h-4 w-4" />}
          </button>
        )}
      </span>
      {note && (
        <p id={`${id}-note`} className={cn("text-sm", error ? "font-medium text-danger-400" : "text-latte")}>
          {note}
        </p>
      )}
    </div>
  );
}

export function GlassButton({ busy, children, className, disabled, type = "submit", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button
      type={type}
      {...rest}
      disabled={disabled || busy}
      className={cn(
        "group flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-tq-300 to-tq-500 px-5 font-bold text-cocoa-950 shadow-[0_8px_24px_-8px_rgb(37_220_205/0.7)] transition hover:brightness-105 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
    >
      {busy ? <span aria-hidden className="h-4 w-4 animate-spin-slow rounded-full border-2 border-cocoa-950/30 border-t-cocoa-950" /> : null}
      <span>{busy ? "One moment" : children}</span>
      {!busy && <span aria-hidden className="transition-transform group-hover:translate-x-0.5">{"\u2192"}</span>}
    </button>
  );
}

export function Alert({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mb-4 rounded-lg border border-danger-400/40 bg-danger-700/25 px-3 py-2 text-sm text-sand-50">
      {message}
    </p>
  );
}

export function Divider({ children }: { children: ReactNode }) {
  return <p className="flex items-center gap-3 text-xs text-latte before:h-px before:flex-1 before:bg-sand-50/15 after:h-px after:flex-1 after:bg-sand-50/15">{children}</p>;
}

/** Link-style text button used for "Forgot password?", "Sign up" and similar. */
export function TextButton({ children, onClick, strong }: { children: ReactNode; onClick: () => void; strong?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("underline-offset-4 hover:underline", strong ? "font-bold text-sand-50" : "text-latte hover:text-sand-50")}>
      {children}
    </button>
  );
}

/** One box per digit. Typing moves forward, Backspace moves back, and pasting a whole code fills every box. */
export function OtpInput({ value, onChange, length = 6, label }: { value: string; onChange: (v: string) => void; length?: number; label: string }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");
  const focus = (i: number) => refs.current[Math.max(0, Math.min(length - 1, i))]?.focus();

  function type(i: number, raw: string) {
    const clean = raw.replace(/\D/g, "");
    if (!clean) return;
    const next = (value.slice(0, i) + clean + value.slice(i + 1)).slice(0, length);
    onChange(next);
    focus(i + clean.length);
  }
  function key(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (digits[i]) onChange(value.slice(0, i) + value.slice(i + 1));
      else if (i > 0) {
        onChange(value.slice(0, i - 1) + value.slice(i));
        focus(i - 1);
      }
    } else if (e.key === "ArrowLeft") focus(i - 1);
    else if (e.key === "ArrowRight") focus(i + 1);
  }
  function paste(e: ClipboardEvent) {
    const clean = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!clean) return;
    e.preventDefault();
    onChange(clean);
    focus(clean.length);
  }

  return (
    <div role="group" aria-label={label} className="flex justify-between gap-2" onPaste={paste}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1} of ${length}`}
          maxLength={length}
          onChange={(e) => type(i, e.target.value)}
          onKeyDown={(e) => key(i, e)}
          onFocus={(e) => e.target.select()}
          className={cn(
            "h-12 w-full min-w-0 rounded-lg border bg-cocoa-950/50 text-center font-display text-xl font-bold text-sand-50 outline-none transition focus:border-tq-400 focus:shadow-[0_0_0_3px_rgb(37_220_205/0.2)]",
            d ? "border-tq-400/70" : "border-sand-50/15",
          )}
        />
      ))}
    </div>
  );
}

export function Rule({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className={cn("flex items-center gap-1.5 text-sm", ok ? "text-tq-300" : "text-latte")}>
      <Check aria-hidden className={cn("h-3.5 w-3.5", ok ? "opacity-100" : "opacity-30")} />
      {children}
      <span className="sr-only">{ok ? " (met)" : " (not met yet)"}</span>
    </li>
  );
}
