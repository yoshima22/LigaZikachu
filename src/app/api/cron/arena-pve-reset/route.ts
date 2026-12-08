/**
 * Cron job — reset diário do cap PvE da Arena Z
 *
 * Disparado pelo Vercel Cron Jobs (vercel.json) diariamente às 03:00 UTC (00:00 BRT).
 * Zera arenaPveCoinsEarned e arenaPveCoinsDate de todos os jogadores,
 * garantindo que o limite diário de ZC PvE seja renovado à meia-noite horário de Brasília.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { UPDATE_1209_AT_MS } from "@/lib/update-2026-12-09";

// Atualização 09/12/2026: Emboar-Mega e Scolipede-Mega entram no jogo na virada.
const NEW_MEGA_IDS = [10286, 10288];

function isAuthorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await prisma.player.updateMany({
    where: {
      arenaPveCoinsEarned: { gt: 0 },
    },
    data: {
      arenaPveCoinsEarned: 0,
      arenaPveCoinsDate: "",
    },
  });

  // Janela única: só liga no disparo da virada (um admin que desligar depois não é sobrescrito).
  let megasEnabled = 0;
  const now = Date.now();
  if (now >= UPDATE_1209_AT_MS - 10 * 60_000 && now < UPDATE_1209_AT_MS + 12 * 3_600_000) {
    megasEnabled = (await prisma.eggPokemonToggle.updateMany({ where: { pokemonId: { in: NEW_MEGA_IDS }, disabled: true }, data: { disabled: false } })).count;
  }

  return NextResponse.json({
    ok: true,
    megasEnabled,
    resetCount: result.count,
    resetAt: new Date().toISOString(),
  });
}
