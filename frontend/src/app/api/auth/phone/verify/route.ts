import { NextResponse, type NextRequest } from "next/server";
import { crossSite, isSameOrigin, signInThrough } from "@/lib/server/bff";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return crossSite();
  const body = (await request.json().catch(() => null)) as { phone?: unknown; code?: unknown } | null;
  if (!body || typeof body.phone !== "string" || typeof body.code !== "string") {
    return NextResponse.json({ detail: "Enter your phone number and the 6-digit code." }, { status: 400 });
  }
  return signInThrough(request, "/api/v1/auth/phone/verify/", { phone: body.phone, code: body.code }, { unauthorized: "That code is wrong or has expired. Ask for a new one." });
}
