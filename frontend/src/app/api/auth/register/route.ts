import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, clientIp, isSameOrigin, readJson, setAuthCookies } from "@/lib/server/bff";

const FIELDS = ["username", "email", "password", "first_name", "last_name", "phone"] as const;

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ detail: "Cross-site request blocked." }, { status: 403 });
  }
  const input = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!input || typeof input.email !== "string" || typeof input.password !== "string") {
    return NextResponse.json({ detail: "Fill in the form to create your account." }, { status: 400 });
  }
  // Only known fields go through: the role can never be set from the browser.
  const payload: Record<string, unknown> = {};
  for (const field of FIELDS) if (typeof input[field] === "string") payload[field] = input[field];

  const ip = clientIp(request);
  const json = { "Content-Type": "application/json", Accept: "application/json" };
  try {
    const created = await backendFetch("/api/v1/auth/register/", {
      method: "POST",
      headers: json,
      body: JSON.stringify(payload),
      ip,
    });
    if (!created.ok) {
      const data = await readJson(created);
      if (created.status === 429) {
        return NextResponse.json({ detail: "Too many attempts. Wait a minute, then try again." }, { status: 429 });
      }
      return NextResponse.json(data ?? { detail: "Could not create the account." }, { status: created.status });
    }

    const login = await backendFetch("/api/v1/auth/token/", {
      method: "POST",
      headers: json,
      body: JSON.stringify({ username: payload.username || payload.email, password: payload.password }),
      ip,
    });
    if (!login.ok) {
      return NextResponse.json({ detail: "Account created. Please sign in." }, { status: 201 });
    }
    const tokens = (await readJson(login)) as { access: string; refresh: string };
    const me = await backendFetch("/api/v1/auth/me/", {
      headers: { Authorization: `Bearer ${tokens.access}`, Accept: "application/json" },
      ip,
    });
    const response = NextResponse.json(await readJson(me), { status: 201, headers: { "Cache-Control": "no-store" } });
    setAuthCookies(response, tokens.access, tokens.refresh);
    return response;
  } catch {
    return NextResponse.json({ detail: "The server can't be reached right now. Please try again." }, { status: 502 });
  }
}
