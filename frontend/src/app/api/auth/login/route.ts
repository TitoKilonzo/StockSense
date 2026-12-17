import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, clientIp, isSameOrigin, readJson, setAuthCookies } from "@/lib/server/bff";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ detail: "Cross-site request blocked." }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { username?: unknown; password?: unknown; remember?: unknown } | null;
  if (!body || typeof body.username !== "string" || typeof body.password !== "string") {
    return NextResponse.json({ detail: "Enter your username and password." }, { status: 400 });
  }

  const ip = clientIp(request);
  try {
    const login = await backendFetch("/api/v1/auth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ username: body.username, password: body.password }),
      ip,
    });
    if (login.status === 401) {
      return NextResponse.json({ detail: "Wrong username or password." }, { status: 401 });
    }
    if (login.status === 429) {
      return NextResponse.json({ detail: "Too many attempts. Wait a minute, then try again." }, { status: 429 });
    }
    if (!login.ok) {
      return NextResponse.json({ detail: "Sign-in is unavailable right now. Please try again." }, { status: 502 });
    }
    const tokens = (await readJson(login)) as { access: string; refresh: string };
    const me = await backendFetch("/api/v1/auth/me/", {
      headers: { Authorization: `Bearer ${tokens.access}`, Accept: "application/json" },
      ip,
    });
    const user = await readJson(me);
    const response = NextResponse.json(user, { headers: { "Cache-Control": "no-store" } });
    setAuthCookies(response, tokens.access, tokens.refresh, body.remember !== false);
    return response;
  } catch {
    return NextResponse.json({ detail: "The server can't be reached right now. Please try again." }, { status: 502 });
  }
}
