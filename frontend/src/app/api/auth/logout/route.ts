import { NextResponse, type NextRequest } from "next/server";
import { clearAuthCookies, isSameOrigin } from "@/lib/server/bff";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ detail: "Cross-site request blocked." }, { status: 403 });
  }
  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  clearAuthCookies(response);
  return response;
}
