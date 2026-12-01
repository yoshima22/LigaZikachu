import { prisma } from "@/lib/prisma";
import { recapYear } from "@/lib/player-recap";
import { getPokemonName } from "@/lib/mascot-data";
import { computeGlobalRanking, computeSeasonRanking, computeTournamentRanking } from "@/lib/ranking";
import type { PlayerRankingEntry } from "@/lib/ranking";

/** Mascote resumido para os slides (sprite sai de pokemonId no cliente). */
export type RetroMascot = { pokemonId: number; name: string; level: number; wins: number; losses: number; /** soma dos 5 atributos (só no "mais forte") */ power?: number } | null;
export type RetroRival = { name: string; count: number; avatarUrl: string | null } | null;
export type RetroLeague = { leagues: number; titles: number; podiums: number; bestRank: number | null; wins: number; losses: number; draws: number };
export type RetroRank = { name: string; position: number; total: number; points: number; finished: boolean };

export type Retrospectiva = {
  year: number;
  player: { name: string; avatarUrl: string | null; memberDays: number };
  mascots: {
    acquired: number; hatched: number; recycled: number;
    first: RetroMascot; strongest: RetroMascot; champion: RetroMascot;
    dexNew: number; dexTotal: number; dexLatest: RetroMascot;
    proteins: number; feathers: number; expeditions: number; buffs: number; debuffs: number;
  };
  bazaar: { purchases: number; spent: number; sales: number; earned: number; biggest: number; topCategory: string | null; partner: RetroRival };
  money: { zcEarned: number; zcSpent: number; /** saldo no começo do ano */ zcStart: number; zcBalance: number; lcSpent: number };
  fun: { gachaPulls: number; bets: number; betsWon: number; betProfit: number; shopPurchases: number; giftsReceived: number; giftsSent: number; /** presentes que os mascotes do jogador deram a outros jogadores ao voltar de expedição */ mascotGifts: number; codes: number; tcgCodes: number };
  /** LigaCash comprado (Pix/cartão) no ano: pedidos pagos para a própria carteira e para presentear. */
  ligaCash: { orders: number; bought: number; bonus: number; spent: number; giftOrders: number; giftLc: number; passes: number };
  stickers: { packs: number; unique: number; copies: number; newInYear: number; total: number; converted: number; convertedZc: number; sent: number };
  arena: { pve: number; pvpAttacks: number; pvpDefenses: number; recent: { since: string | null; pveWins: number; pveLosses: number; pvpWins: number; pvpLosses: number; pvpDraws: number } };
  weekly: RetroLeague;
  rush: RetroLeague;
  tournament: { name: string | null; participated: boolean; played: number; wins: number; losses: number; draws: number; byes: number; ranks: RetroRank[]; best: RetroRank | null; titles: number; podiums: number; seasons: RetroRank[]; global: RetroRank | null };
  /** posição do mascote mais forte do jogador (por soma de atributos) em cada ranking de mascotes do site */
  mascotRanks: { total: number; mascot: { name: string; pokemonId: number; level: number; wins: number; power: number } | null; level: number | null; wins: number | null; power: number | null; stat: { label: string; rank: number } | null };
  achievements: { unlocked: number; points: number; badges: number; highlight: string | null };
  rivals: { victim: RetroRival; nemesis: RetroRival; totalWins: number; totalLosses: number };
  adventures: { raidAttempts: number; raidDamage: number };
};

function top(map: Map<string, number>) {
  let best: [string, number] | null = null;
  for (const e of map) if (!best || e[1] > best[1]) best = e;
  return best;
}
// Rankings custam segundos para calcular e são iguais para todos os jogadores: guarda 10 min em memória.
const rankMemo = new Map<string, { at: number; v: Promise<PlayerRankingEntry[]> }>();
function cachedRanking(key: string, fn: () => Promise<PlayerRankingEntry[]>) {
  const hit = rankMemo.get(key);
  if (hit && Date.now() - hit.at < 600_000) return hit.v;
  const v = fn().catch(() => [] as PlayerRankingEntry[]);
  rankMemo.set(key, { at: Date.now(), v });
  return v;
}
type MascotRow = { id: string; level: number; exp: number; battleWins: number; battleLosses: number; statForce: number; statAgility: number; statCharisma: number; statInstinct: number; statVitality: number };
let mascotRowsMemo: { at: number; v: Promise<MascotRow[]> } | null = null;
/** Todos os mascotes do ranking (sem contas admin), iguais para todo jogador: guarda 10 min em memória. */
function cachedMascotRows() {
  if (mascotRowsMemo && Date.now() - mascotRowsMemo.at < 600_000) return mascotRowsMemo.v;
  const v = prisma.mascot.findMany({
    where: { player: { user: { role: { notIn: ["ADMIN", "SUPER_ADMIN"] } } } },
    select: { id: true, level: true, exp: true, battleWins: true, battleLosses: true, statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true },
  }).catch(() => [] as MascotRow[]);
  mascotRowsMemo = { at: Date.now(), v };
  return v;
}
const bump = (m: Map<string, number>, k: string | null | undefined) => { if (k) m.set(k, (m.get(k) ?? 0) + 1); };

export async function getRetrospectiva(playerId: string, year = recapYear()): Promise<Retrospectiva | null> {
  const player = await prisma.player.findUnique({ where: { id: playerId }, select: { id: true, displayName: true, avatarUrl: true, createdAt: true } });
  if (!player) return null;
  // Ano civil em Brasília (UTC-3), o mesmo do recap.
  const from = new Date(Date.UTC(year, 0, 1, 3)), to = new Date(Date.UTC(year + 1, 0, 1, 3));
  const inYear = { gte: from, lt: to };
  const pid = playerId;

  // Tudo que é "TCG" na retrospectiva usa só a Liga Zikachu — 3ª Edição como parâmetro.
  const t3 = await prisma.tournament.findFirst({ where: { name: { contains: "3ª Edição", mode: "insensitive" } }, orderBy: { startDate: "desc" }, select: { id: true, name: true, status: true, startDate: true } });
  const [counter, wallet, mascots, dexYear, dexTotal, dexLast, bazaar, lcSpent, pulls, bets, gifts, shopPurchases, giftsSent, tcgCodes, codes, expeditions,
    raid, achievements, badges, registration, tMatches, weekly, rush, arena, weeklyRanks, rushRanks, arenaOldest,
    lcGifts, packTx, dupTx, album, albumNew, cardsTotal] = await Promise.all([
    prisma.playerRecapCounter.findUnique({ where: { playerId_year: { playerId: pid, year } } }),
    prisma.zikaCoinWallet.findUnique({ where: { playerId: pid }, select: { balance: true, totalEarned: true, totalSpent: true } }),
    prisma.mascot.findMany({ where: { playerId: pid }, select: { pokemonId: true, nickname: true, level: true, exp: true, battleWins: true, battleLosses: true, hatchedAt: true } }),
    prisma.playerPokemonDex.count({ where: { playerId: pid, firstObtainedAt: inYear } }),
    prisma.playerPokemonDex.count({ where: { playerId: pid } }),
    prisma.playerPokemonDex.findFirst({ where: { playerId: pid, firstObtainedAt: inYear }, orderBy: { firstObtainedAt: "desc" }, select: { pokemonId: true } }),
    prisma.bazarTransaction.findMany({ where: { OR: [{ buyerId: pid }, { sellerId: pid }], createdAt: inYear }, select: { buyerId: true, sellerId: true, buyerName: true, sellerName: true, coinsAmount: true, category: true } }),
    prisma.ligaCashLedger.aggregate({ where: { playerId: pid, amount: { lt: 0 }, createdAt: inYear }, _sum: { amount: true } }),
    prisma.gachaPull.aggregate({ where: { playerId: pid, createdAt: inYear }, _sum: { count: true } }),
    prisma.zikaBet.findMany({ where: { playerId: pid, placedAt: inYear, status: { in: ["WON", "LOST"] } }, select: { status: true, amount: true, potentialReturn: true } }),
    // Presentes coletados: o log de atividade guarda cada coleta (PlayerGift apaga os já coletados após 60 dias).
    prisma.playerActivityLog.count({ where: { playerId: pid, category: "GIFT", action: "GIFT_CLAIMED", createdAt: inYear } }),
    prisma.zikaCoinTransaction.count({ where: { wallet: { playerId: pid }, type: "SHOP_PURCHASE", createdAt: inYear } }),
    prisma.achievementEvent.aggregate({ where: { playerId: pid, eventType: "GIFT_SENT", createdAt: inYear }, _sum: { value: true } }),
    t3 ? prisma.codeDistribution.count({ where: { playerId: pid, assignedAt: { gte: t3.startDate, lt: to }, status: { not: "REVOKED" } } }) : Promise.resolve(0),
    prisma.redeemCodeRedemption.count({ where: { playerId: pid, redeemedAt: inYear } }),
    prisma.mascotExpedition.count({ where: { mascot: { playerId: pid }, startedAt: inYear } }),
    prisma.johtoRaidAttempt.aggregate({ where: { playerId: pid, createdAt: inYear }, _count: true, _sum: { damage: true } }),
    prisma.playerAchievement.findMany({ where: { playerId: pid, awardedAt: inYear }, select: { pointsAwarded: true, isHighlighted: true, achievement: { select: { name: true } } } }),
    prisma.playerBadge.count({ where: { playerId: pid, awardedAt: inYear } }),
    t3 ? prisma.tournamentRegistration.findFirst({ where: { playerId: pid, tournamentId: t3.id, status: "APPROVED" }, select: { id: true } }) : Promise.resolve(null),
    t3
      ? prisma.match.findMany({ where: { OR: [{ playerAId: pid }, { playerBId: pid }], status: "CONFIRMED", tournamentWeek: { tournamentId: t3.id } }, select: { winnerPlayerId: true, loserPlayerId: true, isBye: true } })
      : Promise.resolve([] as { winnerPlayerId: string | null; loserPlayerId: string | null; isBye: boolean }[]),
    prisma.weeklyMascotLeagueMatch.findMany({ where: { OR: [{ playerAId: pid }, { playerBId: pid }], status: "RESOLVED", resolvedAt: inYear }, select: { winnerId: true, loserId: true } }),
    prisma.rushLeagueMatch.findMany({ where: { OR: [{ playerAId: pid }, { playerBId: pid }], status: "RESOLVED", resolvedAt: inYear }, select: { winnerId: true, loserId: true } }),
    prisma.arenaBattle.findMany({ where: { OR: [{ attackerPlayerId: pid }, { defenderPlayerId: pid }], status: "RESOLVED", createdAt: inYear }, select: { type: true, result: true, attackerPlayerId: true, winnerPlayerId: true, loserPlayerId: true } }),
    // Colocação final nas ligas encerradas no ano (finalRank só é preenchido quando a liga fecha).
    prisma.weeklyMascotLeagueParticipant.findMany({ where: { playerId: pid, finalRank: { not: null }, updatedAt: inYear }, select: { finalRank: true } }),
    prisma.rushLeagueParticipant.findMany({ where: { playerId: pid, finalRank: { not: null }, updatedAt: inYear }, select: { finalRank: true } }),
    // O cron de retenção apaga batalhas da arena com mais de 90 dias: resultados só existem a partir daqui.
    prisma.arenaBattle.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    // Presentes pagos em LigaCash (Pix/cartão) para outros jogadores; figurinhas repetidas enviadas já entram em GIFT_SENT.
    prisma.ligaCashOrder.count({ where: { playerId: pid, giftRecipientPlayerId: { not: null }, status: "PAID", createdAt: inYear } }),
    prisma.zikaCoinTransaction.count({ where: { wallet: { playerId: pid }, type: "STICKER_PACK_PURCHASE", createdAt: inYear } }),
    prisma.zikaCoinTransaction.aggregate({ where: { wallet: { playerId: pid }, type: "DUPLICATE_STICKER_CONVERSION", createdAt: inYear }, _count: true, _sum: { amount: true } }),
    prisma.playerSticker.aggregate({ where: { playerId: pid }, _count: true, _sum: { quantity: true } }),
    prisma.playerSticker.count({ where: { playerId: pid, firstObtained: inYear } }),
    prisma.pokemonCard.count(),
  ]);
  const leagueOf = (rows: { finalRank: number | null }[], l: number, w: number, lo: number, d: number): RetroLeague => {
    const rk = rows.map((r) => r.finalRank as number);
    return { leagues: l, titles: rk.filter((r) => r === 1).length, podiums: rk.filter((r) => r <= 3).length, bestRank: rk.length ? Math.min(...rk) : null, wins: w, losses: lo, draws: d };
  };

  const toMascot = (m: { pokemonId: number; nickname: string | null; level: number; battleWins: number; battleLosses: number } | undefined, power?: number): RetroMascot => m ? { pokemonId: m.pokemonId, name: m.nickname || getPokemonName(m.pokemonId), level: m.level, wins: m.battleWins, losses: m.battleLosses, ...(power === undefined ? {} : { power }) } : null;
  const born = mascots.filter((m) => m.hatchedAt >= from && m.hatchedAt < to).sort((a, b) => +a.hatchedAt - +b.hatchedAt);
  const champion = [...mascots].sort((a, b) => b.battleWins - a.battleWins)[0];

  // Bazar: parceiro = quem mais negociou com o jogador.
  const partners = new Map<string, number>(), cats = new Map<string, number>();
  let purchases = 0, spent = 0, sales = 0, earned = 0, biggest = 0;
  for (const t of bazaar) {
    const bought = t.buyerId === pid;
    if (bought) { purchases++; spent += t.coinsAmount; } else { sales++; earned += t.coinsAmount; }
    biggest = Math.max(biggest, t.coinsAmount);
    bump(partners, bought ? t.sellerName : t.buyerName);
    if (bought) bump(cats, t.category);
  }
  const partner = top(partners), topCat = top(cats);

  // Rivais: soma vitórias/derrotas contra cada adversário em torneio, ligas e arena PvP.
  const beat = new Map<string, number>(), lostTo = new Map<string, number>();
  const tally = (winner: string | null, loser: string | null) => {
    if (winner === pid) bump(beat, loser); else if (loser === pid) bump(lostTo, winner);
  };
  const tReal = tMatches.filter((m) => !m.isBye);
  for (const m of tReal) tally(m.winnerPlayerId, m.loserPlayerId);
  for (const m of weekly) tally(m.winnerId, m.loserId);
  for (const m of rush) tally(m.winnerId, m.loserId);
  const ar = { pveWins: 0, pveLosses: 0, pvpWins: 0, pvpLosses: 0, pvpDraws: 0 };
  for (const b of arena) {
    const attacker = b.attackerPlayerId === pid;
    const outcome = b.result === "DRAW" ? "draw" : (b.result === "ATTACKER_WIN") === attacker ? "win" : "loss";
    if (b.type === "BOT") {
      if (outcome === "win") ar.pveWins++; else if (outcome === "loss") ar.pveLosses++;
      continue;
    }
    tally(b.winnerPlayerId, b.loserPlayerId);
    if (outcome === "win") ar.pvpWins++; else if (outcome === "loss") ar.pvpLosses++; else ar.pvpDraws++;
  }
  const victim = top(beat), nemesis = top(lostTo);
  const rivalIds = [victim?.[0], nemesis?.[0]].filter((x): x is string => !!x);
  const rivalNames = new Map((await prisma.player.findMany({ where: { id: { in: rivalIds } }, select: { id: true, displayName: true, avatarUrl: true } })).map((p) => [p.id, p]));
  const rival = (e: [string, number] | null): RetroRival => e ? { name: rivalNames.get(e[0])?.displayName ?? "Jogador", count: e[1], avatarUrl: rivalNames.get(e[0])?.avatarUrl ?? null } : null;

  const c = counter;
  // ZikaCoins do ano pelo extrato (cada linha guarda saldo antes/depois). O que mexeu no saldo sem passar pelo extrato (ex.: Bazar)
  // aparece como "salto" entre uma linha e a seguinte e entra em ganhou/gastou. Assim: saldo inicial + ganhou − gastou = saldo atual.
  const ledger = await prisma.zikaCoinTransaction.findMany({ where: { wallet: { playerId: pid }, status: "COMPLETED", createdAt: inYear }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { balanceBefore: true, balanceAfter: true } });
  const balanceNow = wallet?.balance ?? 0;
  let zcEarned = 0, zcSpent = 0, zcStart = balanceNow, prevAfter: number | null = null;
  const move = (delta: number) => { if (delta > 0) zcEarned += delta; else zcSpent -= delta; };
  for (const t of ledger) {
    if (prevAfter === null) zcStart = t.balanceBefore; else move(t.balanceBefore - prevAfter);
    move(t.balanceAfter - t.balanceBefore);
    prevAfter = t.balanceAfter;
  }
  if (prevAfter !== null) move(balanceNow - prevAfter);
  const won = bets.filter((b) => b.status === "WON");
  const betProfit = bets.reduce((s, b) => s + (b.status === "WON" ? b.potentialReturn - b.amount : -b.amount), 0);
  const tw = tReal.filter((m) => m.winnerPlayerId === pid).length;
  const tl = tReal.filter((m) => m.loserPlayerId === pid).length;
  // Ranking do torneio de cartas: posição final (ou atual) na 3ª edição. Quem não participou não tem páginas de TCG.
  const participated = !!registration || tMatches.length > 0;
  const ranks: RetroRank[] = [];
  if (t3 && participated) {
    const table = await cachedRanking(`t:${t3.id}`, () => computeTournamentRanking(t3.id));
    const e = table.find((x) => x.playerId === pid);
    if (e) {
      // Fase final (chave após a última semana): a posição vem da chave. Top 4 = Sobrevivência Z (campeão, vice, 3º e 4º);
      // 5º–11º mantêm a posição de entrada (seed); quem não entrou na fase final fica com a posição da fase regular.
      const post = await prisma.tournamentPostseasonEntry.findUnique({ where: { tournamentId_playerId: { tournamentId: t3.id, playerId: pid } }, select: { seed: true, finalPlacement: true } });
      const decided = post?.finalPlacement != null;
      ranks.push({ name: t3.name, position: decided ? post!.finalPlacement! : post ? post.seed : e.position, total: table.length, points: e.points, finished: decided || t3.status === "FINISHED" });
    }
  }
  // Ranking de temporada (e o geral): mesma conta da página /ranking.
  const asRank = (name: string, table: PlayerRankingEntry[], finished: boolean): RetroRank | null => {
    const e = table.find((x) => x.playerId === pid);
    return e ? { name, position: e.position, total: table.length, points: e.points, finished } : null;
  };
  const seasonsInYear = !participated ? [] : await prisma.season.findMany({ where: { startDate: { lt: to }, OR: [{ endDate: null }, { endDate: { gte: from } }] }, select: { id: true, name: true, status: true } });
  const [seasonTables, globalTable] = await Promise.all([
    Promise.all(seasonsInYear.map((se) => cachedRanking(`s:${se.id}`, () => computeSeasonRanking(se.id)))),
    participated ? cachedRanking("global", () => computeGlobalRanking()) : Promise.resolve([] as PlayerRankingEntry[]),
  ]);
  const seasons = seasonsInYear.map((se, i) => asRank(se.name, seasonTables[i], se.status !== "ACTIVE")).filter((r): r is RetroRank => !!r).sort((a, b) => a.position - b.position);
  const global = asRank("Ranking geral", globalTable, false);

  // Ranking de mascotes: UM mascote (o mais forte = maior soma de atributos) e a posição dele em cada aba de /mascotes/ranking,
  // com os MESMOS critérios de ordenação e desempate da página (contas ADMIN/SUPER_ADMIN ficam fora).
  const full = await prisma.mascot.findMany({ where: { playerId: pid }, select: { id: true, pokemonId: true, nickname: true, level: true, exp: true, battleWins: true, battleLosses: true, statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true } });
  const power = (m: { statForce: number; statAgility: number; statCharisma: number; statInstinct: number; statVitality: number }) => m.statForce + m.statAgility + m.statCharisma + m.statInstinct + m.statVitality;
  // Mais forte = maior soma de atributos; empate: nível e EXP.
  const strongest = [...full].sort((a, b) => power(b) - power(a) || b.level - a.level || b.exp - a.exp)[0];
  const rankRows = await cachedMascotRows();
  const cmpId = (a: MascotRow, b: MascotRow) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const order: Record<string, (a: MascotRow, b: MascotRow) => number> = {
    level: (a, b) => b.level - a.level || b.exp - a.exp || power(b) - power(a) || cmpId(a, b),
    wins: (a, b) => b.battleWins - a.battleWins || a.battleLosses - b.battleLosses || cmpId(a, b),
    power: (a, b) => power(b) - power(a) || b.level - a.level || b.exp - a.exp || cmpId(a, b),
    FORÇA: (a, b) => b.statForce - a.statForce || b.statVitality - a.statVitality || cmpId(a, b),
    AGILIDADE: (a, b) => b.statAgility - a.statAgility || b.statForce - a.statForce || cmpId(a, b),
    CARISMA: (a, b) => b.statCharisma - a.statCharisma || b.statInstinct - a.statInstinct || cmpId(a, b),
    INSTINTO: (a, b) => b.statInstinct - a.statInstinct || b.statCharisma - a.statCharisma || cmpId(a, b),
    VITALIDADE: (a, b) => b.statVitality - a.statVitality || b.statForce - a.statForce || cmpId(a, b),
  };
  const mine = strongest ? rankRows.find((r) => r.id === strongest.id) : undefined;
  const posIn = (key: string) => (mine ? rankRows.filter((r) => order[key](r, mine) < 0).length + 1 : null);
  const attr = mine ? (["FORÇA", "AGILIDADE", "CARISMA", "INSTINTO", "VITALIDADE"] as const).map((label) => ({ label, rank: posIn(label)! })).sort((x, y) => x.rank - y.rank)[0] : null;
  const mascotRanks = {
    total: rankRows.length,
    mascot: strongest ? { name: strongest.nickname || getPokemonName(strongest.pokemonId), pokemonId: strongest.pokemonId, level: strongest.level, wins: strongest.battleWins, power: power(strongest) } : null,
    level: posIn("level"), wins: posIn("wins"), power: posIn("power"), stat: attr,
  };
  // Presentes dos mascotes: ao voltar de expedição, o mascote manda um "Presente de {mascote}" ao dono de cada amigo.
  // Não há remetente gravado: casamos título + "para {amigo}! 🤝" com as amizades dos mascotes do jogador (nome do remetente e do amigo).
  const myMascots = await prisma.mascot.findMany({ where: { playerId: pid }, select: { id: true, nickname: true, pokemonId: true } });
  const friendLinks = myMascots.length
    ? await prisma.mascotRelation.findMany({ where: { mascotAId: { in: myMascots.map((m) => m.id) }, type: "FRIEND" }, select: { mascotAId: true, mascotB: { select: { nickname: true, pokemonId: true, playerId: true } } } })
    : [];
  const sender = new Map(myMascots.map((m) => [m.id, m.nickname ?? getPokemonName(m.pokemonId)]));
  const allyIds = [...new Set(friendLinks.map((f) => f.mascotB.playerId).filter((x) => x !== pid))];
  const allyGifts = allyIds.length
    ? await prisma.playerGift.findMany({ where: { playerId: { in: allyIds }, createdAt: inYear, type: "CUSTOM", title: { startsWith: "Presente de " } }, select: { id: true, playerId: true, title: true, description: true } })
    : [];
  const mascotGiftIds = new Set<string>();
  for (const f of friendLinks) {
    const from = sender.get(f.mascotAId), friend = f.mascotB.nickname ?? getPokemonName(f.mascotB.pokemonId);
    for (const g of allyGifts) {
      if (g.playerId === f.mascotB.playerId && g.title === `Presente de ${from}` && (g.description ?? "").startsWith(`${from} voltou`) && (g.description ?? "").includes(`${friend}! 🤝`)) mascotGiftIds.add(g.id);
    }
  }
  // LigaCash comprado: pedidos pagos no ano (próprios e de presente).
  const lcOrders = await prisma.ligaCashOrder.findMany({ where: { playerId: pid, status: "PAID", paidAt: inYear }, select: { productType: true, ligaCoins: true, bonusLigaCoins: true, giftRecipientPlayerId: true } });
  const lcOwn = lcOrders.filter((o) => o.productType === "LIGA_COINS" && !o.giftRecipientPlayerId);
  const lcGift = lcOrders.filter((o) => o.productType === "LIGA_COINS" && o.giftRecipientPlayerId);
  const sumLc = (rows: typeof lcOrders) => rows.reduce((a, o) => a + o.ligaCoins + o.bonusLigaCoins, 0);
  const highlight = achievements.find((a) => a.isHighlighted) ?? [...achievements].sort((a, b) => (b.pointsAwarded ?? 0) - (a.pointsAwarded ?? 0))[0];

  return {
    year,
    player: { name: player.displayName, avatarUrl: player.avatarUrl, memberDays: Math.max(1, Math.floor((Date.now() - +player.createdAt) / 86_400_000)) },
    mascots: {
      acquired: born.length, hatched: c?.eggsHatched ?? 0, recycled: c?.mascotsRecycled ?? 0,
      first: toMascot(born[0]), strongest: toMascot(strongest, strongest ? power(strongest) : undefined), champion: toMascot(champion),
      dexNew: dexYear, dexTotal, dexLatest: dexLast ? { pokemonId: dexLast.pokemonId, name: getPokemonName(dexLast.pokemonId), level: 0, wins: 0, losses: 0 } : null,
      proteins: c?.proteinsUsed ?? 0, feathers: c?.feathersUsed ?? 0, expeditions, buffs: c?.buffsApplied ?? 0, debuffs: c?.debuffsApplied ?? 0,
    },
    bazaar: { purchases, spent, sales, earned, biggest, topCategory: topCat?.[0] ?? null, partner: partner ? { name: partner[0], count: partner[1], avatarUrl: null } : null },
    money: { zcEarned, zcSpent, zcStart, zcBalance: balanceNow, lcSpent: Math.abs(lcSpent._sum.amount ?? 0) },
    fun: { gachaPulls: pulls._sum.count ?? 0, bets: bets.length, betsWon: won.length, betProfit, shopPurchases, giftsReceived: gifts, giftsSent: (giftsSent._sum.value ?? 0) + lcGifts, mascotGifts: mascotGiftIds.size, codes, tcgCodes },
    ligaCash: { orders: lcOwn.length, bought: sumLc(lcOwn), bonus: lcOwn.reduce((a, o) => a + o.bonusLigaCoins, 0), spent: Math.abs(lcSpent._sum.amount ?? 0), giftOrders: lcGift.length, giftLc: sumLc(lcGift), passes: lcOrders.filter((o) => o.productType === "SUPPORTER_PASS").length },
    stickers: {
      packs: packTx, unique: album._count, copies: album._sum.quantity ?? 0, newInYear: albumNew, total: cardsTotal,
      converted: dupTx._count, convertedZc: dupTx._sum.amount ?? 0, sent: giftsSent._sum.value ?? 0,
    },
    arena: {
      pve: c?.arenaPveBattles ?? 0, pvpAttacks: c?.arenaPvpAttacks ?? 0, pvpDefenses: c?.arenaPvpDefenses ?? 0,
      recent: { ...ar, since: arenaOldest && arenaOldest.createdAt > from ? arenaOldest.createdAt.toISOString() : null },
    },
    weekly: leagueOf(weeklyRanks, c?.weeklyLeagues ?? 0, c?.weeklyWins ?? 0, c?.weeklyLosses ?? 0, c?.weeklyDraws ?? 0),
    rush: leagueOf(rushRanks, c?.rushLeagues ?? 0, c?.rushWins ?? 0, c?.rushLosses ?? 0, c?.rushDraws ?? 0),
    tournament: {
      name: t3?.name ?? null, participated, played: tReal.length, wins: tw, losses: tl, draws: tReal.length - tw - tl, byes: tMatches.length - tReal.length,
      ranks, best: ranks[0] ?? null,
      titles: ranks.filter((r) => r.finished && r.position === 1).length, podiums: ranks.filter((r) => r.finished && r.position <= 3).length,
      seasons, global,
    },
    mascotRanks,
    achievements: { unlocked: achievements.length, points: achievements.reduce((s, a) => s + (a.pointsAwarded ?? 0), 0), badges, highlight: highlight?.achievement.name ?? null },
    rivals: { victim: rival(victim), nemesis: rival(nemesis), totalWins: [...beat.values()].reduce((a, b) => a + b, 0), totalLosses: [...lostTo.values()].reduce((a, b) => a + b, 0) },
    adventures: { raidAttempts: raid._count, raidDamage: raid._sum.damage ?? 0 },
  };
}
