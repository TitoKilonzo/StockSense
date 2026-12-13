"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "ok" | "error";
interface ToastItem {
  id: number;
  tone: Tone;
  text: string;
}
interface ToastApi {
  ok: (text: string) => void;
  error: (text: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const push = useCallback((tone: Tone, text: string) => {
    const id = ++counter.current;
    setItems((current) => [...current.slice(-2), { id, tone, text }]);
    setTimeout(() => setItems((current) => current.filter((t) => t.id !== id)), tone === "error" ? 8000 : 4000);
  }, []);

  const api = useMemo<ToastApi>(() => ({ ok: (t) => push("ok", t), error: (t) => push("error", t) }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4"
      >
        {items.map((t) => (
          <p
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto max-w-md rounded-lg border-l-[6px] bg-sand-100 px-4 py-3 text-sm font-medium text-cocoa-900 shadow-lg shadow-black/40",
              t.tone === "ok" ? "border-tq-500" : "border-danger-700",
            )}
          >
            {t.text}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used inside <ToastProvider>.");
  return value;
}
