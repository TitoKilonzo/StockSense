"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import useSWR, { useSWRConfig } from "swr";
import type { Page } from "./types";
import { withQuery } from "./api";

export function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/** Current page for a list. It snaps back to 1 whenever the filters change, with no effect needed. */
export function usePage(filterKey: string): [number, (page: number) => void] {
  const [state, setState] = useState({ filterKey, page: 1 });
  const page = state.filterKey === filterKey ? state.page : 1;
  return [page, (next) => setState({ filterKey, page: next })];
}

/** Every list in the app is paginated by the API; this keeps previous rows on screen while the next page loads. */
export function usePaged<T>(path: string | null, params: Record<string, string | number | boolean | undefined>, page: number) {
  const key = path ? withQuery(path, { ...params, page }) : null;
  const result = useSWR<Page<T>>(key, { keepPreviousData: true });
  return { ...result, rows: result.data?.results ?? [], count: result.data?.count ?? 0 };
}

/** After a change, refetch every cached list that starts with one of these API prefixes (e.g. "products", "dashboard"). */
export function useInvalidate() {
  const { mutate } = useSWRConfig();
  return (...prefixes: string[]) =>
    mutate((key) => typeof key === "string" && prefixes.some((p) => key === p || key.startsWith(`${p}?`) || key.startsWith(`${p}/`)));
}
