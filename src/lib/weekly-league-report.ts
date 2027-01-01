// Relatório de um jogador numa Liga Semanal. Puro (sem banco): recebe as partidas
// já resolvidas e lê os replays. Todos os números saem do que foi gravado na luta.
import { getPokemonTypes, getTypeLabelPt, TYPE_NOT_EFFECTIVE } from "./mascot-data";

export type ReportMatch = {
  id: string; battleDate: string; battleSlot: number; status: string;
  playerAId: string; playerBId: string | null; winnerId: string | null; isDraw: boolean;
  playerASurvivors: number; playerBSurvivors: number;
  playerADamageDealt: number; playerBDamageDealt: number;
  resultJson: unknown; replayJson: unknown;
};
type Line = { id: string; name: string; pokemonId: number; role?: string; maxHp?: number; level?: number };
type Turn = { action: string; damage: number; effect?: string; actorId: string; actorOwnerId?: string; targetId: string; targetOwnerId?: string; attackerType?: string; targetHpAfter?: number; guardianIntercept?: { mascotId: string; damage: number } | null };
type Tally = { fights: number; wins: number; draws: number; damage: number; kos: number; taken: number; healed: number; survived: number };

export type ReportGroup = Tally & { key: string; rate: number };
export type ReportMascot = ReportGroup & { name: string; pokemonId: number; role: string };
export type ReportFight = {
  id: string; battleDate: string; battleSlot: number; result: "W" | "L" | "D"; opponentId: string; opponentName: string;
  survivors: number; rivalSurvivors: number; damage: number; rivalDamage: number;
  star: { name: string; pokemonId: number; damage: number; kos: number } | null;
};
export type WeeklyReport = {
  record: { wins: number; losses: number; draws: number; byes: number; walkovers: number };
  totals: Tally;
  fights: ReportFight[];
  slots: ReportGroup[];
  types: { best: ReportGroup[]; worst: ReportGroup[] };
  stances: { best: ReportGroup[]; worst: ReportGroup[] };
  rivalTypes: { type: string; damage: number; share: number }[];
  mascots: ReportMascot[];
  categories: { title: string; detail: string; mascot: ReportMascot }[];
  moments: { title: string; fight: ReportFight }[];
  tips: string[];
};

const TIMES = ["20:00", "20:10", "20:20"];
const empty = (): Tally => ({ fights: 0, wins: 0, draws: 0, damage: 0, kos: 0, taken: 0, healed: 0, survived: 0 });
const add = (into: Tally, from: Tally) => { for (const k of Object.keys(into) as (keyof Tally)[]) into[k] += from[k]; };
const withRate = <T extends Tally>(t: T) => ({ ...t, rate: t.fights ? (t.wins + t.draws / 2) / t.fights : 0 });
// Com poucas lutas, 1 de 1 não pode valer mais que 5 de 6.
const score = (t: Tally) => (t.wins + t.draws / 2 + 1) / (t.fights + 2);
const num = (n: number) => Math.round(n).toLocaleString("pt-BR");
const MIN_FIGHTS = 2;

/** Acima e abaixo do aproveitamento geral do jogador na semana. */
function split(groups: Map<string, Tally>, overall: number) {
  const sorted = [...groups].map(([key, t]) => withRate({ key, ...t })).filter((g) => g.fights >= MIN_FIGHTS)
    .sort((a, b) => score(b) - score(a) || b.damage / b.fights - a.damage / a.fights);
  return { best: sorted.filter((g) => g.rate > overall).slice(0, 4), worst: sorted.filter((g) => g.rate < overall).reverse().slice(0, 4) };
}

/** O que cada mascote fez numa partida. */
export function readFight(match: Pick<ReportMatch, "resultJson" | "replayJson">) {
  const result = (match.resultJson ?? {}) as { lineupA?: Line[]; lineupB?: Line[] };
  const lineupA = result.lineupA ?? [], lineupB = result.lineupB ?? [];
  const max = new Map([...lineupA, ...lineupB].map((m) => [m.id, Number(m.maxHp) || 1]));
  const hp = new Map(max);
  const stats = new Map([...max.keys()].map((id) => [id, empty()]));
  const byType = new Map<string, Record<string, number>>(); // alvo -> tipo do golpe -> dano
  for (const t of (Array.isArray(match.replayJson) ? match.replayJson : []) as Turn[]) {
    const before = hp.get(t.targetId) ?? 0;
    const actor = stats.get(t.actorId);
    if (t.action === "HEAL") {
      hp.set(t.targetId, t.targetHpAfter ?? Math.min(max.get(t.targetId) ?? 1, before + t.damage));
      if (actor) actor.healed += t.damage;
    } else if (t.action === "ATTACK") {
      const after = Math.max(0, t.targetHpAfter ?? before - t.damage);
      hp.set(t.targetId, after);
      let kos = before > 0 && after <= 0 ? 1 : 0;
      const guard = t.guardianIntercept;
      if (guard) {
        const was = hp.get(guard.mascotId) ?? 0;
        hp.set(guard.mascotId, Math.max(0, was - guard.damage));
        if (was > 0 && was - guard.damage <= 0) kos++;
        const g = stats.get(guard.mascotId);
        if (g) g.taken += guard.damage;
      }
      const target = stats.get(t.targetId);
      if (target) target.taken += t.damage;
      if (actor) { actor.damage += t.damage + (guard?.damage ?? 0); actor.kos += kos; }
      if (t.attackerType) {
        const row = byType.get(t.targetId) ?? {};
        row[t.attackerType] = (row[t.attackerType] ?? 0) + t.damage;
        byType.set(t.targetId, row);
      }
    } else if (typeof t.targetHpAfter === "number") hp.set(t.targetId, t.targetHpAfter);
  }
  for (const [id, s] of stats) s.survived = (hp.get(id) ?? 0) > 0 ? 1 : 0;
  return { lineupA, lineupB, stats, byType };
}

export function buildWeeklyReport(matches: ReportMatch[], playerId: string, names: Map<string, string>, typesById: Map<string, string[]> = new Map()): WeeklyReport {
  const record = { wins: 0, losses: 0, draws: 0, byes: 0, walkovers: 0 };
  const totals = empty();
  const fights: ReportFight[] = [];
  const slots = new Map<string, Tally>(), types = new Map<string, Tally>(), stances = new Map<string, Tally>();
  const mascots = new Map<string, { line: Line; tally: Tally; roles: Record<string, number> }>();
  const rivalTypes = new Map<string, number>();
  const bump = (map: Map<string, Tally>, key: string, t: Tally) => { const row = map.get(key) ?? empty(); add(row, t); map.set(key, row); };

  for (const m of [...matches].sort((a, b) => a.battleDate.localeCompare(b.battleDate) || a.battleSlot - b.battleSlot)) {
    if (m.status === "BYE") { record.byes++; continue; }
    if (m.status === "WO") { record.walkovers++; continue; }
    if (m.status !== "RESOLVED" || !m.playerBId) continue;
    const isA = m.playerAId === playerId;
    const result = m.isDraw ? "D" as const : m.winnerId === playerId ? "W" as const : "L" as const;
    record[result === "W" ? "wins" : result === "L" ? "losses" : "draws"]++;
    const outcome = { fights: 1, wins: result === "W" ? 1 : 0, draws: result === "D" ? 1 : 0 };
    const { lineupA, lineupB, stats, byType } = readFight(m);
    const mine = isA ? lineupA : lineupB;
    const fight = empty();
    let star: ReportFight["star"] = null;
    for (const line of mine) {
      const tally = { ...stats.get(line.id)!, ...outcome };
      const entry = mascots.get(line.id) ?? { line, tally: empty(), roles: {} };
      entry.line = line;
      add(entry.tally, tally);
      const role = line.role ?? "Atacante";
      entry.roles[role] = (entry.roles[role] ?? 0) + 1;
      mascots.set(line.id, entry);
      for (const type of typesById.get(line.id) ?? getPokemonTypes(line.pokemonId)) bump(types, type, tally);
      bump(stances, role, tally);
      add(fight, tally);
      if (!star || tally.damage > star.damage) star = { name: line.name, pokemonId: line.pokemonId, damage: tally.damage, kos: tally.kos };
      for (const [type, dmg] of Object.entries(byType.get(line.id) ?? {})) rivalTypes.set(type, (rivalTypes.get(type) ?? 0) + dmg);
    }
    Object.assign(fight, outcome);
    add(totals, fight);
    bump(slots, String(m.battleSlot), fight);
    const opponentId = isA ? m.playerBId : m.playerAId;
    fights.push({
      id: m.id, battleDate: m.battleDate, battleSlot: m.battleSlot, result, opponentId, opponentName: names.get(opponentId) ?? "Jogador",
      survivors: isA ? m.playerASurvivors : m.playerBSurvivors, rivalSurvivors: isA ? m.playerBSurvivors : m.playerASurvivors,
      damage: isA ? m.playerADamageDealt : m.playerBDamageDealt, rivalDamage: isA ? m.playerBDamageDealt : m.playerADamageDealt, star,
    });
  }

  const team: ReportMascot[] = [...mascots.values()].map(({ line, tally, roles }) => ({
    ...withRate({ key: line.id, ...tally }), name: line.name, pokemonId: line.pokemonId,
    role: Object.entries(roles).sort((a, b) => b[1] - a[1])[0][0],
  })).sort((a, b) => b.damage - a.damage);

  const categories: WeeklyReport["categories"] = [];
  const award = (title: string, value: (m: ReportMascot) => number, detail: (m: ReportMascot) => string, pool = team) => {
    const top = [...pool].sort((a, b) => value(b) - value(a))[0];
    if (top && value(top) > 0) categories.push({ title, detail: detail(top), mascot: top });
  };
  const regulars = team.filter((m) => m.fights >= MIN_FIGHTS);
  award("Artilheiro", (m) => m.damage, (m) => `${num(m.damage)} de dano`);
  award("Finalizador", (m) => m.kos, (m) => `${m.kos} ${m.kos === 1 ? "nocaute" : "nocautes"}`);
  award("Muralha", (m) => m.taken, (m) => `segurou ${num(m.taken)} de dano`);
  award("Curandeiro", (m) => m.healed, (m) => `${num(m.healed)} de vida curada`);
  award("Último de pé", (m) => m.survived + m.survived / m.fights, (m) => `de pé em ${m.survived} de ${m.fights} lutas`);
  award("Talismã", (m) => (m.wins ? score(m) : 0), (m) => `venceu ${m.wins} de ${m.fights} lutas`, regulars);

  const margin = (f: ReportFight) => f.survivors - f.rivalSurvivors;
  const moments: WeeklyReport["moments"] = [];
  const moment = (title: string, pool: ReportFight[], value: (f: ReportFight) => number) => {
    const top = [...pool].sort((a, b) => value(b) - value(a))[0];
    if (top && !moments.some((m) => m.fight.id === top.id)) moments.push({ title, fight: top });
  };
  moment("Sua maior vitória", fights.filter((f) => f.result === "W"), (f) => margin(f) * 1e6 + f.damage - f.rivalDamage);
  moment("A mais disputada", fights.filter((f) => Math.abs(margin(f)) <= 2), (f) => -Math.abs(margin(f)) * 1e6 - Math.abs(f.damage - f.rivalDamage));
  moment("A derrota para estudar", fights.filter((f) => f.result === "L"), (f) => -margin(f) * 1e6 + f.rivalDamage - f.damage);

  const suffered = [...rivalTypes.values()].reduce((a, b) => a + b, 0);
  const rivals = [...rivalTypes].map(([type, damage]) => ({ type, damage, share: suffered ? damage / suffered : 0 })).sort((a, b) => b.damage - a.damage).slice(0, 5);
  const slotRows = [...slots].map(([key, t]) => withRate({ key, ...t })).sort((a, b) => a.key.localeCompare(b.key));
  const overall = withRate(totals).rate;
  const typeSplit = split(types, overall), stanceSplit = split(stances, overall);

  // Dicas: só quando os números sustentam.
  const tips: string[] = [];
  const bySlot = slotRows.filter((s) => s.fights >= MIN_FIGHTS).sort((a, b) => a.rate - b.rate);
  const [weak, strong] = [bySlot[0], bySlot.at(-1)];
  if (weak && strong && strong.rate - weak.rate >= 0.3)
    tips.push(`Seu time das ${TIMES[Number(weak.key) - 1]} venceu ${weak.wins} de ${weak.fights}, e o das ${TIMES[Number(strong.key) - 1]} venceu ${strong.wins} de ${strong.fights}. Passe um mascote forte de um para o outro.`);
  if (rivals[0]?.share >= 0.15) {
    const resist = (TYPE_NOT_EFFECTIVE[rivals[0].type] ?? []).slice(0, 3).map(getTypeLabelPt);
    tips.push(`Golpes de ${getTypeLabelPt(rivals[0].type)} causaram ${Math.round(rivals[0].share * 100)}% do dano que você levou.${resist.length ? ` ${new Intl.ListFormat("pt-BR").format(resist)} ${resist.length > 1 ? "resistem" : "resiste"} a esse tipo.` : ""}`);
  }
  const [bestStance, worstStance] = [stanceSplit.best[0], stanceSplit.worst[0]];
  if (bestStance && worstStance && bestStance.rate - worstStance.rate >= 0.25)
    tips.push(`${bestStance.key} venceu ${Math.round(bestStance.rate * 100)}% das vezes em que você usou; ${worstStance.key}, ${Math.round(worstStance.rate * 100)}%. Vale testar outra postura em quem luta de ${worstStance.key}.`);
  const fighters = regulars.filter((m) => m.survived === 0 && m.healed === 0 && !/Guardião|Defensor|Provocador|Encorajador|Cuidador/.test(m.role));
  const bench = [...fighters].sort((a, b) => a.damage / a.fights - b.damage / b.fights)[0];
  const average = totals.fights ? totals.damage / totals.fights / 6 : 0;
  if (bench && bench.damage / bench.fights < average * 0.7)
    tips.push(`${bench.name} caiu em todas as ${bench.fights} lutas e causou ${num(bench.damage / bench.fights)} de dano por luta (a média do seu time é ${num(average)}). É o primeiro candidato ao banco.`);

  return { record, totals, fights, slots: slotRows, types: typeSplit, stances: stanceSplit, rivalTypes: rivals, mascots: team, categories, moments, tips };
}
