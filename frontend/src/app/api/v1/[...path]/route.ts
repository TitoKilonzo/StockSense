import { NextResponse, type NextRequest } from "next/server";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  backendFetch,
  clearAuthCookies,
  clientIp,
  isSameOrigin,
  refreshAccess,
  setAuthCookies,
} from "@/lib/server/bff";

/**
 * Forwards /api/v1/* to the Django API and attaches the signed-in user's token from an httpOnly cookie.
 * When the short-lived access token has expired it quietly trades the refresh token for a new one.
 */

// Tokens are only ever issued through /api/auth/*, which sets the cookies. Never hand them to page scripts.
const BLOCKED = [/^auth\/token/, /^auth\/register/];
const SAFE_METHODS = new Set(["GET", "HEAD"]);

type Context = { params: Promise<{ path: string[] }> };

async function handle(request: NextRequest, { params }: Context): Promise<NextResponse> {
  const { path } = await params;
  const sub = path.join("/");

  if (BLOCKED.some((pattern) => pattern.test(sub))) {
    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  }
  const isSafe = SAFE_METHODS.has(request.method);
  if (!isSafe && !isSameOrigin(request)) {
    return NextResponse.json({ detail: "Cross-site request blocked." }, { status: 403 });
  }

  const ip = clientIp(request);
  const isPublic = sub.startsWith("shop/"); // the open catalogue: never send credentials, so it caches cleanly
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  let access = isPublic ? undefined : request.cookies.get(ACCESS_COOKIE)?.value;
  let renewed: string | undefined;
  let refreshTried = false;

  if (!isPublic && !access && refresh) {
    refreshTried = true;
    renewed = (await refreshAccess(refresh, ip)) ?? undefined;
    access = renewed;
  }

  const body = isSafe ? undefined : await request.arrayBuffer();
  const url = `/api/v1/${sub}/${request.nextUrl.search}`;
  const contentType = request.headers.get("content-type");

  const send = (token: string | undefined) => {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (contentType) headers["Content-Type"] = contentType;
    if (token) headers.Authorization = `Bearer ${token}`;
    return backendFetch(url, { method: request.method, headers, body, ip });
  };

  try {
    let upstream = await send(access);
    let sessionEnded = false;

    if (upstream.status === 401 && !isPublic && refresh) {
      if (!refreshTried) {
        renewed = (await refreshAccess(refresh, ip)) ?? undefined;
        if (renewed) upstream = await send(renewed);
      }
      if (!renewed) sessionEnded = true; // the refresh token is no longer valid: sign the browser out
    }

    const headers = new Headers();
    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType) headers.set("Content-Type", upstreamType);
    const cacheable = isPublic && request.method === "GET" && upstream.ok;
    headers.set("Cache-Control", (cacheable && upstream.headers.get("cache-control")) || "private, no-store");

    const noBody = upstream.status === 204 || upstream.status === 304;
    const response = new NextResponse(noBody ? null : await upstream.arrayBuffer(), {
      status: upstream.status,
      headers,
    });
    if (renewed && upstream.status !== 401) setAuthCookies(response, renewed);
    if (sessionEnded) clearAuthCookies(response);
    return response;
  } catch {
    return NextResponse.json(
      { detail: "The server can't be reached right now. Please try again in a moment." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
