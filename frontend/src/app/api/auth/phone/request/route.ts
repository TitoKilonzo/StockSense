import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, clientIp, crossSite, isSameOrigin, readJson } from "@/lib/server/bff";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return crossSite();
  const body = (await request.json().catch(() => null)) as { phone?: unknown } | null;
  if (!body || typeof body.phone !== "string") {
    return NextResponse.json({ detail: "Enter your phone number." }, { status: 400 });
  }
  try {
    const res = await backendFetch("/api/v1/auth/phone/request/", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ phone: body.phone }),
      ip: clientIp(request),
    });
    const data = (await readJson(res)) as Record<string, unknown> | null;
    if (res.ok) return NextResponse.json({ detail: "Code sent." }, { status: 202 });
    if ([400, 429, 503].includes(res.status)) return NextResponse.json(data ?? { detail: "That didn't work." }, { status: res.status });
    return NextResponse.json({ detail: "Couldn't send the code. Please try again." }, { status: 502 });
  } catch {
    return NextResponse.json({ detail: "The server can't be reached right now. Please try again." }, { status: 502 });
  }
}
