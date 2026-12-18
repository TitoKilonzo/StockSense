"use client";

import { Download } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** The browser fires beforeinstallprompt once, early. Keep it at module level so a late-mounting button still gets it. */
let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  installed = window.matchMedia("(display-mode: standalone)").matches;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
const snapshot = () => (installed ? "installed" : deferred ? "ready" : "manual");

export function InstallButton({ className }: { className?: string }) {
  const state = useSyncExternalStore(subscribe, snapshot, () => "manual");
  const [hint, setHint] = useState(false);

  if (state === "installed") return null;

  async function install() {
    if (!deferred) {
      setHint((h) => !h);
      return;
    }
    const prompt = deferred;
    deferred = null;
    emit();
    await prompt.prompt();
    await prompt.userChoice;
  }

  const ios = typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);

  return (
    <div className={`relative ${className ?? ""}`}>
      <button
        type="button"
        onClick={install}
        aria-expanded={state === "manual" ? hint : undefined}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-tq-400 px-3.5 text-sm font-semibold text-cocoa-950 hover:bg-tq-300 active:bg-tq-500"
      >
        <Download aria-hidden className="h-4 w-4" />
        Install app
      </button>
      {hint && (
        <p role="status" className="absolute right-0 top-full z-10 mt-2 w-60 rounded-lg bg-cocoa-800 p-3 text-sm text-sand-50 shadow-lg lg:left-0 lg:right-auto">
          {ios
            ? "In Safari, tap the Share button, then choose Add to Home Screen."
            : "Open your browser menu and choose Install app or Add to Home screen."}
        </p>
      )}
    </div>
  );
}
