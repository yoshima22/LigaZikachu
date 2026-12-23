import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { executeZikaLootDraw } from "@/lib/zikaloot-draw";
import { getActiveRaidSabotages } from "@/lib/raid-event";
import { nextMidnightBR } from "@/lib/date-br";

// Chamado pelo Vercel Cron ou manualmente
// Verifica loterias com drawAt <= agora e ainda SCHEDULED
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const due = await prisma.zikaLoot.findMany({
    where: {
      status: "SCHEDULED",
      drawAt: { lte: now }
    },
    select: { id: true, name: true }
  });

  const zikaLootLocked = (await getActiveRaidSabotages("ZIKALOOT"))
    .some((sabotage) => sabotage.sabotageType === "ZIKALOOT_FAKE_NUMBER");

  if (zikaLootLocked && due.length > 0) {
    const nextDraw = nextMidnightBR(now);
    await prisma.zikaLoot.updateMany({
      where: {
        id: { in: due.map((loot) => loot.id) },
        status: "SCHEDULED",
      },
      data: { drawAt: nextDraw },
    });

    return NextResponse.json({
      processed: 0,
      skipped: due.length,
      reason: "ORDER_ZIKALOOT_SABOTAGE",
      rescheduledTo: nextDraw.toISOString(),
      results: due.map((loot) => ({ id: loot.id, name: loot.name, skipped: true })),
    });
  }

  const results = [];
  for (const loot of due) {
    const result = await executeZikaLootDraw(loot.id);
    results.push({ id: loot.id, name: loot.name, ...result });
  }

  return NextResponse.json({ processed: results.length, results });
}
