"use client";

import { useEffect, type ReactNode } from "react";
import { SWRConfig } from "swr";
import { api } from "@/lib/api";
import { SessionProvider } from "@/lib/session";
import { ToastProvider } from "@/components/ui/toast";

/** Lets the shop open instantly and browse the catalogue offline. Skipped in development to avoid stale code. */
function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
  }, []);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        fetcher: (key: string) => api<unknown>(key),
        shouldRetryOnError: false,
        revalidateOnFocus: false,
        dedupingInterval: 2000,
      }}
    >
      <ToastProvider>
        <SessionProvider>
          {children}
          <ServiceWorker />
        </SessionProvider>
      </ToastProvider>
    </SWRConfig>
  );
}
