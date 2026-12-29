import { NextRequest, NextResponse } from "next/server";
import { getAppSession } from "@/lib/session";
import { loadTrainers } from "@/lib/trainer-creator/store";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const session = await getAppSession();
  if (!session?.user.id) return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  const ids = [...new Set((request.nextUrl.searchParams.get("ids") ?? "").split(","))].filter((id) => /^[\w-]{1,64}$/.test(id)).slice(0, 100);
  return NextResponse.json({ trainers: await loadTrainers(ids) }, { headers: { "Cache-Control": "private, max-age=60" } });
}
