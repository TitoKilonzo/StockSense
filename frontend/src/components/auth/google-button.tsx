"use client";

import { LogIn } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
const SCRIPT = "https://accounts.google.com/gsi/client";

interface GoogleIdentity {
  accounts: {
    id: {
      initialize: (config: { client_id: string; callback: (response: { credential: string }) => void; ux_mode?: string }) => void;
      renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
    };
  };
}
declare global {
  interface Window {
    google?: GoogleIdentity;
  }
}

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts) return resolve();
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
    const script = existing ?? Object.assign(document.createElement("script"), { src: SCRIPT, async: true, defer: true });
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error("Google's sign-in couldn't load.")), { once: true });
    if (!existing) document.head.appendChild(script);
  });
}

/**
 * With NEXT_PUBLIC_GOOGLE_CLIENT_ID set this shows Google's own button. Without it, a plain button explains
 * that Google sign-in isn't switched on yet, so nobody is left clicking something that silently does nothing.
 */
export function GoogleButton({ onCredential, onError }: { onCredential: (credential: string) => void; onError: (message: string) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onCredential, onError });
  const [hint, setHint] = useState(false);

  useEffect(() => {
    callbacks.current = { onCredential, onError };
  });

  useEffect(() => {
    if (!CLIENT_ID || !holder.current) return;
    const el = holder.current;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !window.google) return;
        window.google.accounts.id.initialize({ client_id: CLIENT_ID, callback: (r) => callbacks.current.onCredential(r.credential) });
        window.google.accounts.id.renderButton(el, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with",
          shape: "pill",
          width: Math.min(400, Math.max(200, Math.round(el.getBoundingClientRect().width))),
        });
      })
      .catch((e: Error) => callbacks.current.onError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  if (CLIENT_ID) return <div ref={holder} className="flex min-h-11 w-full justify-center" />;

  return (
    <div>
      <button
        type="button"
        onClick={() => setHint((h) => !h)}
        aria-expanded={hint}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-sand-50 px-4 font-semibold text-cocoa-900 hover:bg-sand-100"
      >
        <LogIn aria-hidden className="h-4 w-4" />
        Continue with Google
      </button>
      {hint && (
        <p role="status" className="mt-2 text-sm text-latte">
          Google sign-in is off until the shop adds a Google client ID. Use your email or phone number for now.
        </p>
      )}
    </div>
  );
}
