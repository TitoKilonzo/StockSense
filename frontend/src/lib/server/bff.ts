import "server-only";
import type { NextRequest, NextResponse } from "next/server";

/** Where the Django API lives. Server-side only: browsers never see this address. */
export const BACKEND_URL = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

export const ACCESS_COOKIE = "ss_access";
export const REFRESH_COOKIE = "ss_refresh";
const ACCESS_MAX_AGE = 30 * 60; // matches the backend access-token lifetime
const REFRESH_MAX_AGE = 7 * 24 * 60 * 60; // matches the backend refresh-token lifetime
const SECURE = (process.env.COOKIE_SECURE ?? (process.env.NODE_ENV === "production" ? "1" : "0")) === "1";

/**
 * The visitor's IP, passed on so the API rate-limits per person instead of per server.
 * Behind nginx, set `proxy_set_header X-Real-IP $remote_addr;` (and NUM_PROXIES=1 on the API).
 */
export function clientIp(request: NextRequest): string {
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",").at(-1)!.trim();
  return "127.0.0.1";
}

/** Writes must come from this site itself. Blocks cross-site form posts and fetches riding on the cookies. */
export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function backendFetch(path: string, init: RequestInit & { ip: string }): Promise<Response> {
  const { ip, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set("X-Forwarded-For", ip);
  return fetch(`${BACKEND_URL}${path}`, {
    ...rest,
    headers,
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
}

export function setAuthCookies(response: NextResponse, access?: string, refresh?: string): void {
  const base = { httpOnly: true, sameSite: "lax" as const, secure: SECURE, path: "/api" };
  if (access) response.cookies.set(ACCESS_COOKIE, access, { ...base, maxAge: ACCESS_MAX_AGE });
  if (refresh) response.cookies.set(REFRESH_COOKIE, refresh, { ...base, maxAge: REFRESH_MAX_AGE });
}

export function clearAuthCookies(response: NextResponse): void {
  const base = { httpOnly: true, sameSite: "lax" as const, secure: SECURE, path: "/api", maxAge: 0 };
  response.cookies.set(ACCESS_COOKIE, "", base);
  response.cookies.set(REFRESH_COOKIE, "", base);
}

/** Trade a refresh token for a new access token. Returns null if the session has really ended. */
export async function refreshAccess(refresh: string, ip: string): Promise<string | null> {
  try {
    const response = await backendFetch("/api/v1/auth/token/refresh/", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refresh }),
      ip,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { access?: string };
    return data.access ?? null;
  } catch {
    return null;
  }
}

export async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}
