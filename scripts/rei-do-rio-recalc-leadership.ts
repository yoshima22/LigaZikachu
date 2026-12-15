// Recalcula a "Permanência no topo" de uma edição em andamento com a regra nova (10 pts por rodada seguida, teto 30) e sem o
// bônus indevido da 1ª rodada (a classificação inicial não tem líderes). Reconstrói só pontos de topo, classificações e totais;
// NÃO altera combates, vencedores, replays, vitórias/derrotas nem HP.
// Uso: npx tsx scripts/rei-do-rio-recalc-leadership.ts [--apply] [--backup <arquivo.json>]. Sem --apply só mostra o que mudaria.
import { config } from "dotenv"; config({ path: ".env" }); config({ path: ".env.local", override: true });
import { writeFileSync } from "fs";
import { Prisma, PrismaClient } from "@prisma/client";
import { PT, mergeConfig } from "../src/lib/rei-do-rio/config";
import { initialStandings } from "../src/lib/rei-do-rio/engine";
import { buildStandings, type Result, type StandRow } from "../src/lib/rei-do-rio/standings";
import { sumAggs, type MascotAgg, type MascotMatchStats } from "../src/lib/rei-do-rio/scoring";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");
const bi = process.argv.indexOf("--backup");
const backupFile = bi > 0 ? process.argv[bi + 1] : null;
const PER_STREAK = 10, CAP = 30;
const J = (v: unknown) => v as Prisma.InputJsonValue;

(async () => {
  if (apply && !backupFile) throw new Error("Use --backup <arquivo> junto com --apply.");
  const eds = await prisma.reiRioEdition.findMany({ where: { isTest: false, phase: "RUNNING" }, select: { id: true, name: true } });
  if (eds.length !== 1) throw new Error(`Esperava 1 edição real RUNNING, achei ${eds.length}.`);
  const ed = eds[0];
  const backup: Record<string, unknown> = { edition: ed };
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"rdr:" + ed.id}))`;
    const full = await tx.reiRioEdition.findUniqueOrThrow({ where: { id: ed.id } });
    if (full.phase !== "RUNNING") throw new Error("Edição não está mais RUNNING.");
    const cfg = { ...mergeConfig(full.configJson), leadershipPerStreak: PER_STREAK, leadershipCap: CAP };
    if ((await tx.reiRioRound.count({ where: { editionId: ed.id, status: "PROCESSING" } })) > 0) throw new Error("Há rodada em processamento; tente de novo.");
    const parts = await tx.reiRioParticipant.findMany({ where: { editionId: ed.id } });
    const rounds = await tx.reiRioRound.findMany({ where: { editionId: ed.id, status: "DONE" }, orderBy: { roundIndex: "asc" } });
    const matches = await tx.reiRioMatch.findMany({ where: { editionId: ed.id }, orderBy: { roundIndex: "asc" } });
    backup.participants = parts.map((p) => ({ id: p.id, scoresJson: p.scoresJson, totalScore: p.totalScore }));
    backup.rounds = rounds.map((r) => ({ id: r.id, standingsJson: r.standingsJson, snapshotJson: r.snapshotJson }));
    backup.matches = matches.map((m) => ({ id: m.id, summaryJson: m.summaryJson, statsJson: m.statsJson }));

    const name = new Map(parts.map((p) => [p.id, p.displayName]));
    const aggs = new Map(parts.map((p) => [p.id, structuredClone((p.scoresJson ?? {}) as Record<string, MascotAgg>)]));
    const cum = new Map(parts.map((p) => [p.id, 0])); // delta acumulado de pontos (centésimos)
    let prev: StandRow[] | null = null;
    const newStandings: { id: string; rows: StandRow[]; snapshot: StandRow[] }[] = [];
    const matchUpd: { id: string; summary: unknown; stats: unknown }[] = [];
    const report: string[] = [];

    for (const r of rounds) {
      const old = r.standingsJson as unknown as StandRow[];
      const snapshot: StandRow[] = prev ?? initialStandings(old.map((x) => ({ pid: x.pid, name: x.name, isBot: !!x.isBot })), cfg);
      const streakOf = new Map(snapshot.map((x) => [x.pid, x.topStreak]));
      const last = new Map<string, Result>();
      for (const m of matches.filter((x) => x.roundIndex === r.roundIndex)) {
        const stats = structuredClone(m.statsJson) as unknown as { A: MascotMatchStats[]; B: MascotMatchStats[] };
        const summary = structuredClone(m.summaryJson) as unknown as { A?: { topStreak: number; team: { pointsTotal: number } }; B?: { topStreak: number; team: { pointsTotal: number } } | null; winner?: string };
        if (!m.participantBId) { last.set(m.participantAId, "BYE"); continue; }
        last.set(m.participantAId, m.isDraw ? "D" : m.winnerId === m.participantAId ? "W" : "L");
        last.set(m.participantBId, m.isDraw ? "D" : m.winnerId === m.participantBId ? "W" : "L");
        for (const side of ["A", "B"] as const) {
          const pid = side === "A" ? m.participantAId : m.participantBId;
          const streak = streakOf.get(pid) ?? 0;
          const pool = Math.min(CAP, streak * PER_STREAK);
          const mine = stats[side];
          const survivors = mine.filter((s) => s.survived);
          let dSide = 0;
          for (const s of mine) {
            const nv = pool > 0 && s.survived ? Math.round((pool * PT) / survivors.length) : 0;
            const dl = nv - s.points.leadership;
            if (dl === 0) continue;
            s.points.leadership = nv; s.total += dl; dSide += dl;
            const a = aggs.get(pid)![s.id];
            if (a) { a.points.leadership += dl; a.total += dl; a.byRole[s.role] = (a.byRole[s.role] ?? 0) + dl; a.byDay[String(m.dayIndex)] = (a.byDay[String(m.dayIndex)] ?? 0) + dl; }
          }
          const sm = summary[side];
          if (sm) { sm.topStreak = streak; sm.team.pointsTotal += dSide; }
          cum.set(pid, (cum.get(pid) ?? 0) + dSide);
          if (dSide) report.push(`r${r.roundIndex} ${name.get(pid)}: topo ${streak} → ${(pool / 1).toFixed(0)} pts, ajuste ${(dSide / PT).toFixed(2)}`);
        }
        matchUpd.push({ id: m.id, summary, stats });
      }
      const raw = old.map((x) => ({ pid: x.pid, name: x.name, isBot: x.isBot, score: x.score + (cum.get(x.pid) ?? 0), wins: x.wins, losses: x.losses, draws: x.draws, byes: x.byes, damage: x.damage, lastResult: last.get(x.pid) ?? null }));
      const rows = buildStandings(raw, prev, cfg);
      newStandings.push({ id: r.id, rows, snapshot });
      prev = rows;
    }

    console.log(`${ed.name}: ${rounds.length} rodadas feitas; nova regra ${PER_STREAK} pts/rodada, teto ${CAP}.`);
    report.forEach((l) => console.log(" ", l));
    const lastOld = rounds[rounds.length - 1]?.standingsJson as unknown as StandRow[] | undefined;
    if (lastOld && prev) {
      console.log("Classificação atual (antes → depois):");
      for (const n of prev) { const o = lastOld.find((x) => x.pid === n.pid)!; console.log(`  ${n.name}: ${o.rank}º ${(o.score / PT).toFixed(2)} → ${n.rank}º ${(n.score / PT).toFixed(2)} (topo ${o.topStreak}→${n.topStreak})`); }
    }
    if (!apply) { console.log("Simulação. Rode com --apply --backup <arquivo> para gravar."); return; }

    for (const m of matchUpd) await tx.reiRioMatch.update({ where: { id: m.id }, data: { summaryJson: J(m.summary), statsJson: J(m.stats) } });
    for (const s of newStandings) await tx.reiRioRound.update({ where: { id: s.id }, data: { standingsJson: J(s.rows), snapshotJson: J(s.snapshot) } });
    for (const p of parts) { const a = aggs.get(p.id)!; await tx.reiRioParticipant.update({ where: { id: p.id }, data: { scoresJson: J(a), totalScore: sumAggs(a) } }); }
    // Semanas já finalizadas mantêm a regra antiga (1 pt/rodada, teto 3) para a tela e o manual não mentirem sobre o que foi pago.
    for (const e of await tx.reiRioEdition.findMany({ where: { isTest: false, phase: "FINISHED" }, select: { id: true, configJson: true } })) {
      await tx.reiRioEdition.update({ where: { id: e.id }, data: { configJson: J({ ...((e.configJson ?? {}) as object), leadershipPerStreak: 1, leadershipCap: 3 }) } });
    }
    writeFileSync(backupFile!, JSON.stringify(backup));
    console.log("Gravado. Backup em", backupFile);
  }, { timeout: 120_000, maxWait: 15_000 });
})().finally(() => prisma.$disconnect());
