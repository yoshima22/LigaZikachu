import { NextRequest, NextResponse } from "next/server";
import { settleDueDraws } from "@/lib/zikaloot-2027";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await settleDueDraws();
  return NextResponse.json({ ok: true });
}
