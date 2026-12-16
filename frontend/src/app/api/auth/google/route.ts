import { NextResponse, type NextRequest } from "next/server";
import { crossSite, isSameOrigin, signInThrough } from "@/lib/server/bff";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return crossSite();
  const body = (await request.json().catch(() => null)) as { credential?: unknown } | null;
  if (!body || typeof body.credential !== "string") {
    return NextResponse.json({ detail: "Google didn't send a sign-in. Try again." }, { status: 400 });
  }
  return signInThrough(request, "/api/v1/auth/google/", { credential: body.credential }, { unauthorized: "Google couldn't confirm that sign-in. Try again." });
}
