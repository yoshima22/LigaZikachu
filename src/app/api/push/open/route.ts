import { NextRequest, NextResponse } from "next/server";
import { safeInternalPath } from "@/lib/safe-path";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  const destination = safeInternalPath(request.nextUrl.searchParams.get("to"));
  const response = NextResponse.redirect(new URL(destination, request.nextUrl.origin), 307);
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  response.headers.set("Pragma", "no-cache");
  return response;
}
