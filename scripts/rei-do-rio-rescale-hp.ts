// Reescala o HP persistido do Rei do Rio para o multiplicador atual (padrão 1), mantendo a PROPORÇÃO de vida de cada mascote.
// Uso: npx tsx scripts/rei-do-rio-rescale-hp.ts [--apply] [--backup <arquivo.json>]. Sem --apply só mostra o que mudaria.
import { config } from "dotenv"; config({ path: ".env" }); config({ path: ".env.local", override: true });
import { writeFileSync } from "fs";
import { Prisma, PrismaClient } from "@prisma/client";
import { mergeConfig } from "../src/lib/rei-do-rio/config";
import { maxHpOf, type DayState, type MascotSnap } from "../src/lib/rei-do-rio/team";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");
const bi = process.argv.indexOf("--backup");
const backupFile = bi > 0 ? process.argv[bi + 1] : null;
const NEW_MULT = 1.5;

(async () => {
  const eds = await prisma.reiRioEdition.findMany({ where: { isTest: false, phase: { in: ["LOCKED", "RUNNING", "REST"] } }, select: { id: true, name: true, configJson: true } });
  const backup: unknown[] = [];
  for (const ed of eds) {
    const cfg = (ed.configJson ?? {}) as Record<string, unknown>;
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"rdr:" + ed.id}))`; // mesmo lock do processamento de rodadas
      const parts = await tx.reiRioParticipant.findMany({ where: { editionId: ed.id, rosterJson: { not: Prisma.DbNull } }, select: { id: true, displayName: true, rosterJson: true } });
      const rosters = new Map(parts.map((p) => [p.id, new Map(((p.rosterJson as unknown as MascotSnap[]) ?? []).map((m) => [m.id, m]))]));
      const states = await tx.reiRioDayState.findMany({ where: { participantId: { in: parts.map((p) => p.id) } } });
      let changedStates = 0, changedMascots = 0;
      for (const s of states) {
        const st = s.stateJson as unknown as DayState;
        const roster = rosters.get(s.participantId)!;
        let touched = false;
        const next: DayState = { ...st, mascots: { ...st.mascots } };
        for (const [id, ms] of Object.entries(st.mascots)) {
          const snap = roster.get(id);
          if (!snap) continue;
          const target = maxHpOf(snap, NEW_MULT);
          if (Math.abs(ms.max - target) <= 1) continue; // já está na escala nova (idempotente)
          const ratio = ms.max > 0 ? ms.hp / ms.max : 0;
          const hp = ms.dead || ms.hp <= 0 ? 0 : Math.min(target, Math.max(1, Math.round(ratio * target)));
          next.mascots[id] = { hp, max: target, dead: ms.dead };
          touched = true; changedMascots++;
        }
        if (!touched) continue;
        changedStates++;
        backup.push({ stateId: s.id, participantId: s.participantId, dayIndex: s.dayIndex, before: st });
        if (apply) await tx.reiRioDayState.update({ where: { id: s.id }, data: { stateJson: next as unknown as Prisma.InputJsonValue } });
      }
      console.log(`${ed.name}: ${changedStates} estados / ${changedMascots} mascotes ${apply ? "reescalados" : "seriam reescalados"} (HP passa a x${NEW_MULT})`);
      if (apply && backupFile) writeFileSync(backupFile, JSON.stringify(backup, null, 1));
      if (apply) await tx.reiRioEdition.update({ where: { id: ed.id }, data: { configJson: { ...cfg, hpMultiplier: NEW_MULT } as Prisma.InputJsonValue } });
    }, { timeout: 60_000 });
  }
  if (!apply) console.log("Simulação. Rode com --apply --backup <arquivo> para gravar.");
})().finally(() => prisma.$disconnect());
