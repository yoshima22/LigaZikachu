// Amigo Oculto — camada de banco. Admin-only nesta etapa (getSsAdmin).
import { Prisma } from "@prisma/client";
import { getSessionUser, isAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { getSessionPlayer } from "@/lib/session";
import { DEFAULT_SS_CONFIG, boostItems, brtDay, countCheckins, daysBetween, drawAvoiding, earnedMimo, fillOptions, hashSeed, kitsDoubled, lastCheckinDay, levelFor, pickIndex, readConfig, type SsConfig } from "./core";
import { EGG_LABEL, FX_LABEL, MIMO_OPTIONS, PACKAGES, packageByKey, validateOptions, type PackageItem } from "./catalog";
import { giftPayload, loadPackages, resolveMimo } from "./catalog-db";
import { validateCard, type CardData } from "./cards";
import { getSantaGiftTotals } from "@/lib/papai-noel";

export async function getSsAdmin() {
  const user = await getSessionUser();
  if (!user || !isAdmin(user.role)) return null;
  const player = await getSessionPlayer(user.id);
  return player ? { userId: user.id, playerId: player.id, displayName: player.displayName } : null;
}

type Fail = { error: string };
const fail = (error: string): Fail => ({ error });

export async function createEdition(input: { name: string; startsOn: string; deliverAt: string }) {
  const deliverAt = new Date(input.deliverAt);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startsOn) || Number.isNaN(deliverAt.getTime())) return fail("Datas inválidas.");
  if (lastCheckinDay(deliverAt) < input.startsOn) return fail("A entrega precisa ser depois do início das bengalas de açúcar.");
  const e = await prisma.secretSantaEdition.create({ data: { name: input.name.trim().slice(0, 60) || "Amigo Oculto", startsOn: input.startsOn, deliverAt, configJson: DEFAULT_SS_CONFIG } });
  return { id: e.id };
}

// Inscrições: abertas até o dia de início das bengalas (00:00 de Brasília), quando o sorteio acontece. Edições de teste ignoram a data.
const registrationOpen = (e: { phase: string; startsOn: string; isTest: boolean }) => e.phase === "REGISTRATION" && (e.isTest || brtDay(new Date()) < e.startsOn);

export async function register(editionId: string, playerId: string, displayName: string) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, select: { phase: true, startsOn: true, isTest: true } });
  if (!e || !registrationOpen(e)) return fail("As inscrições estão fechadas.");
  // Contas admin não participam das edições reais (só testam em edições de teste).
  const acct = await prisma.player.findUnique({ where: { id: playerId }, select: { user: { select: { role: true } } } });
  if (!e.isTest && acct && isAdmin(acct.user.role)) return fail("Contas de administrador não participam do Amigo Oculto.");
  await prisma.secretSantaParticipant.upsert({ where: { editionId_playerId: { editionId, playerId } }, update: {}, create: { editionId, playerId, displayName } });
  return { ok: true };
}

export async function addBots(editionId: string, n: number) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, select: { phase: true } });
  if (!e || e.phase !== "REGISTRATION") return fail("Só dá para adicionar testadores antes do sorteio.");
  const have = await prisma.secretSantaParticipant.count({ where: { editionId } });
  await prisma.secretSantaParticipant.createMany({ data: Array.from({ length: Math.min(20, n) }, (_, i) => ({ editionId, displayName: `Testador ${have + i + 1}` })) });
  return { ok: true };
}

// Check-in diário (dia BRT). A condição `NOT ? dia` no UPDATE torna o duplo clique idempotente.
export async function checkin(participantId: string, dayOverride?: string) {
  const p = await prisma.secretSantaParticipant.findUnique({ where: { id: participantId }, include: { edition: true } });
  if (!p) return fail("Participante não encontrado.");
  // Dia livre só para depurar edições de teste.
  if (dayOverride && !p.edition.isTest) return fail("Dia livre só vale em edições de teste.");
  const day = dayOverride ?? brtDay(new Date());
  if (dayOverride && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > lastCheckinDay(p.edition.deliverAt))) return fail("Dia fora da janela.");
  if (p.edition.phase !== "COLLECTING") return fail("As bengalas só contam depois do sorteio e antes da entrega.");
  if (day < p.edition.startsOn) return fail("As bengalas de açúcar começam em " + p.edition.startsOn.split("-").reverse().join("/") + ".");
  const rows = await prisma.$executeRaw`UPDATE ss_participants SET "checkinsJson" = "checkinsJson" || to_jsonb(${day}::text) WHERE id = ${participantId} AND NOT ("checkinsJson" ? ${day})`;
  return { ok: true, counted: rows === 1 };
}

export async function runDraw(editionId: string) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, include: { participants: { select: { id: true, playerId: true } } } });
  if (!e || e.phase !== "REGISTRATION") return fail("O sorteio já foi feito ou a edição não existe.");
  const cfg = readConfig(e.configJson);
  if (e.participants.length < cfg.minParticipants) return fail(`Mínimo de ${cfg.minParticipants} inscritos (há ${e.participants.length}).`);
  // Evita repetir quem já tirou quem em edições anteriores (best effort).
  const byPlayer = new Map(e.participants.filter((p) => p.playerId).map((p) => [p.playerId!, p.id]));
  const prev = await prisma.secretSantaParticipant.findMany({ where: { editionId: { not: editionId }, recipientId: { not: null }, playerId: { not: null } }, select: { playerId: true, recipientId: true } });
  const recipients = await prisma.secretSantaParticipant.findMany({ where: { id: { in: prev.map((x) => x.recipientId!) } }, select: { id: true, playerId: true } });
  const recPlayer = new Map(recipients.map((r) => [r.id, r.playerId]));
  const avoid = new Set<string>();
  for (const x of prev) {
    const g = byPlayer.get(x.playerId!), r = recPlayer.get(x.recipientId!) ? byPlayer.get(recPlayer.get(x.recipientId!)!) : undefined;
    if (g && r) avoid.add(`${g}>${r}`);
  }
  const { seed, pairs } = drawAvoiding(e.participants.map((p) => p.id), avoid);
  // Claim da fase primeiro: duas requisições simultâneas não sorteiam duas vezes.
  const done = await prisma.$transaction(async (tx) => {
    const claim = await tx.secretSantaEdition.updateMany({ where: { id: editionId, phase: "REGISTRATION" }, data: { phase: "COLLECTING", drawnAt: new Date(), seed, seedHash: hashSeed(seed) } });
    if (claim.count !== 1) return false;
    for (const [id, recipientId] of pairs) await tx.secretSantaParticipant.update({ where: { id }, data: { recipientId } });
    return true;
  });
  return done ? { ok: true } : fail("O sorteio já foi feito.");
}

// Sorteio automático ao acessar, quando as inscrições fecham (edições reais; sem cron). Com poucos inscritos, fica parado para o admin decidir.
export async function ensureDrawn(editionId: string) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, select: { phase: true, startsOn: true, isTest: true } });
  if (e?.phase === "REGISTRATION" && !e.isTest && brtDay(new Date()) >= e.startsOn) await runDraw(editionId);
}

// Estado coletivo: bengalas de açúcar, meta (última categoria) e categoria liberada. `now` limita a janela de contagem ao dia atual/entrega.
export function collective(e: { startsOn: string; deliverAt: Date; configJson: unknown }, rows: { checkinsJson: unknown }[], now = new Date()) {
  const cfg = readConfig(e.configJson);
  const last = lastCheckinDay(e.deliverAt);
  const totalDays = daysBetween(e.startsOn, last);
  const bonds = rows.reduce((s, r) => s + countCheckins(r.checkinsJson as string[], e.startsOn, last), 0) + Math.max(0, Math.floor(Number(cfg.bonusCanes) || 0));
  // `goal` = bengalas da última categoria (barra de progresso).
  return { cfg, totalDays, elapsedDays: Math.min(totalDays, daysBetween(e.startsOn, brtDay(now))), goal: cfg.levels[3], bonds, level: levelFor(bonds, cfg) };
}

// optionKeys vazio = só o cartão (os kits ficam para quando as bengalas liberarem alguma categoria).
export async function saveBuild(participantId: string, optionKeys: string[], rawCard: unknown) {
  const p = await prisma.secretSantaParticipant.findUnique({ where: { id: participantId }, include: { edition: { include: { participants: { select: { checkinsJson: true } } } } } });
  if (!p) return fail("Participante não encontrado.");
  // O cartão já pode ser montado/salvo durante as inscrições; os kits dependem das bengalas (validateOptions).
  if ((p.edition.phase !== "COLLECTING" && p.edition.phase !== "REGISTRATION") || Date.now() >= p.edition.deliverAt.getTime()) return fail("A montagem fecha na entrega.");
  const v = validateCard(rawCard);
  if (!v.ok) return fail(v.error);
  let keys: string[] | null = null;
  if (optionKeys.length > 0) {
    const o = validateOptions(optionKeys, collective(p.edition, p.edition.participants).level);
    if (!o.ok) return fail(o.error);
    keys = o.keys;
  }
  await prisma.secretSantaParticipant.update({ where: { id: participantId }, data: { ...(keys ? { giftOptionsJson: keys } : {}), cardJson: v.card, builtAt: new Date() } });
  return { ok: true };
}

// Entrega (idempotente, com claim da fase): completa quem não montou, SORTEIA 1 dos 3 pacotes de cada presenteador
// (determinístico por seed+participante) e revela a seed. O PlayerGift só nasce quando o recebedor abre o cartão.
export async function deliver(editionId: string) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, include: { participants: true } });
  if (!e || e.phase !== "COLLECTING") return fail("A edição precisa estar em contagem de bengalas.");
  // Edição real só revela na data e hora combinadas (nem o admin antecipa); teste pode entregar na hora.
  if (!e.isTest && Date.now() < e.deliverAt.getTime()) return fail("A entrega só acontece na data e hora combinadas.");
  const level = collective(e, e.participants).level;
  const fallbackCard: CardData = { greeting: "g1", lines: ["l2"], closing: "c2", background: "noite", sticker: "🎄" };
  await prisma.$transaction(async (tx) => {
    const claim = await tx.secretSantaEdition.updateMany({ where: { id: editionId, phase: "COLLECTING" }, data: { phase: "DELIVERED", deliveredAt: new Date() } });
    if (claim.count !== 1) return;
    for (const p of e.participants) {
      // Sempre 3 opções: o que o jogador marcou + o que faltar sorteado entre os kits da maior categoria liberada.
      const opts = fillOptions((p.giftOptionsJson as string[]) ?? [], level, `${e.seed}:opts:${p.id}`);
      const giftKey = opts[pickIndex(`${e.seed}:${p.id}`, opts.length)];
      await tx.secretSantaParticipant.update({ where: { id: p.id }, data: { giftKey, giftOptionsJson: opts, cardJson: (p.cardJson ?? fallbackCard) as Prisma.InputJsonValue } });
    }
  });
  return { ok: true };
}

// Entrega automática "ao acessar": passou do horário e ninguém rodou ainda.
export async function ensureDelivered(editionId: string) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, select: { phase: true, deliverAt: true } });
  if (e?.phase === "COLLECTING" && Date.now() >= e.deliverAt.getTime()) await deliver(editionId);
}

export async function resetEdition(editionId: string) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, select: { isTest: true } });
  if (!e?.isTest) return fail("Só edições de teste podem ser apagadas.");
  await prisma.secretSantaEdition.delete({ where: { id: editionId } });
  return { ok: true };
}

// Presente do Papai Noel (constância): vale para quem RECEBE, pelos próprios check-ins. Sorteio determinístico pela seed.
async function mimoOf(e: { startsOn: string; deliverAt: Date; seed: string | null }, col: { cfg: SsConfig; totalDays: number }, receiver: { checkinsJson: unknown }, giverId: string) {
  const days = countCheckins(receiver.checkinsJson as string[], e.startsOn, lastCheckinDay(e.deliverAt));
  if (!earnedMimo(days, col.totalDays, col.cfg)) return null;
  return { ...(await resolveMimo(pickIndex(`${e.seed}:mimo:${giverId}`, MIMO_OPTIONS.length))), everyDay: days >= col.totalDays };
}

// Recebedor abre o cartão que recebeu: cria o presente na Caixa (idempotente) e devolve cartão + pacote sorteado.
export async function openCard(viewerParticipantId: string) {
  const me = await prisma.secretSantaParticipant.findUnique({ where: { id: viewerParticipantId }, include: { edition: true } });
  if (!me || me.edition.phase !== "DELIVERED") return fail("O cartão ainda não foi entregue.");
  const giver = await prisma.secretSantaParticipant.findFirst({ where: { editionId: me.editionId, recipientId: me.id } });
  if (!giver?.cardJson || !giver.giftKey) return fail("Nenhum cartão para você.");
  const def = packageByKey(giver.giftKey);
  if (!def) return fail("Presente inválido.");
  const pkg = (await loadPackages(readConfig(me.edition.configJson).kits)).find((x) => x.key === def.key) ?? { ...def, items: [] };
  const rows = await prisma.secretSantaParticipant.findMany({ where: { editionId: me.editionId }, select: { checkinsJson: true } });
  const col = collective(me.edition, rows);
  const mimo = await mimoOf(me.edition, col, me, giver.id);
  const doubled = kitsDoubled(col.level);
  let giftId = giver.deliveredGiftId;
  if (me.playerId && !giver.openedAt) {
    giftId = await prisma.$transaction(async (tx) => {
      const claimed = await tx.secretSantaParticipant.updateMany({ where: { id: giver.id, openedAt: null }, data: { openedAt: new Date() } });
      if (claimed.count !== 1) return giver.deliveredGiftId;
      const g = await tx.playerGift.create({ data: { playerId: me.playerId!, type: "CUSTOM", title: `🎁 Amigo oculto: ${pkg.name}`, description: "Presente do seu amigo oculto. Abra o cartão para ver a mensagem!", payload: giftPayload({ ...pkg, items: boostItems(pkg.items, doubled) }, mimo) as Prisma.InputJsonValue } });
      await tx.secretSantaParticipant.update({ where: { id: giver.id }, data: { deliveredGiftId: g.id } });
      return g.id;
    });
  }
  return { card: giver.cardJson as CardData, from: giver.displayName, pkg, mimo, doubled, giftId, delivered: Boolean(me.playerId), alreadyOpened: Boolean(giver.openedAt) };
}

// Visão do painel admin: edição, coletivo e participantes (com quem tirou quem, só para admin).
export async function getView(editionId?: string) {
  const editions = await prisma.secretSantaEdition.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, name: true, phase: true } });
  const id = editionId ?? editions[0]?.id;
  if (!id) return { editions, edition: null };
  const e = await prisma.secretSantaEdition.findUnique({ where: { id }, include: { participants: { orderBy: { createdAt: "asc" } } } });
  if (!e) return { editions, edition: null };
  const col = collective(e, e.participants);
  const last = lastCheckinDay(e.deliverAt);
  const nameOf = new Map(e.participants.map((p) => [p.id, p.displayName]));
  return {
    editions,
    edition: {
      id: e.id, name: e.name, phase: e.phase, isTest: e.isTest, startsOn: e.startsOn, deliverAt: e.deliverAt.toISOString(), seedHash: e.seedHash, seed: e.phase === "DELIVERED" ? e.seed : null, published: Boolean(readConfig(e.configJson).published),
      ...col, today: brtDay(new Date()),
      participants: e.participants.map((p) => ({
        id: p.id, name: p.displayName, isBot: !p.playerId, recipient: p.recipientId ? nameOf.get(p.recipientId) ?? null : null,
        checkins: countCheckins(p.checkinsJson as string[], e.startsOn, last), days: p.checkinsJson as string[], checkedToday: (p.checkinsJson as string[]).includes(brtDay(new Date())),
        options: (p.giftOptionsJson as string[]) ?? [], giftKey: p.giftKey, built: Boolean(p.builtAt), opened: Boolean(p.openedAt),
      })),
    },
  };
}

// Regras ajustáveis (antes da entrega): bengalas de cada categoria e % de constância para o mimo.
export async function updateConfig(editionId: string, input: { levels: number[]; mimoMinPct: number }) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, select: { phase: true, configJson: true } });
  if (!e || e.phase === "DELIVERED") return fail("Edição já entregue.");
  const l = input.levels;
  const sorted = l.length === 4 && l.every((x, i) => Number.isInteger(x) && x >= 1 && (i === 0 || x > l[i - 1]));
  if (!sorted || !(input.mimoMinPct >= 0 && input.mimoMinPct <= 1)) return fail("Valores inválidos (bengalas inteiras e crescentes, mimo 0–100%).");
  await prisma.secretSantaEdition.update({ where: { id: editionId }, data: { configJson: { ...readConfig(e.configJson), levels: l as [number, number, number, number], mimoMinPct: input.mimoMinPct } } });
  return { ok: true };
}

// Depuração (só edições de teste em contagem de laços): marca check-ins sem esperar os dias passarem.
export async function debugCheckins(editionId: string, mode: "random" | "clear" | "fill", pct = 0.7) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, include: { participants: { select: { id: true } } } });
  if (!e?.isTest) return fail("Só em edições de teste.");
  if (e.phase !== "COLLECTING") return fail("Disponível só durante a contagem de bengalas.");
  const last = lastCheckinDay(e.deliverAt);
  const days: string[] = [];
  for (let n = 0; n < daysBetween(e.startsOn, last) && n < 60; n++) days.push(new Date(Date.parse(`${e.startsOn}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10));
  await prisma.$transaction(e.participants.map((p) => prisma.secretSantaParticipant.update({
    where: { id: p.id },
    data: { checkinsJson: mode === "clear" ? [] : mode === "fill" ? days : days.filter(() => Math.random() < pct) },
  })));
  return { ok: true };
}

// ── Edição de kits (admin) ────────────────────────────────────────────────────

// Itens que o admin pode usar nos kits: comida/doce/doce raro/pedra aleatória, ovos reais e itens da loja
// (sem os ovos e comida/doce da loja, que já existem como os tipos acima).
export async function kitItemChoices() {
  const rows = await prisma.shopItem.findMany({ where: { active: true }, select: { name: true, type: true }, orderBy: { name: "asc" } });
  const skip = (t: string) => t.startsWith("EGG_") || t === "MASCOT_FOOD" || t === "MASCOT_SWEET";
  return [...Object.values(FX_LABEL), ...Object.values(EGG_LABEL), ...rows.filter((r) => !skip(r.type)).map((r) => r.name)];
}

export async function saveKit(editionId: string, key: string, entries: { name: string; qty: number }[]) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, select: { phase: true, configJson: true } });
  if (!e || e.phase === "DELIVERED") return fail("Edição já entregue.");
  if (!PACKAGES.some((p) => p.key === key)) return fail("Kit inválido.");
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 8) return fail("Um kit precisa de 1 a 8 itens.");
  const fxBy = new Map(Object.entries(FX_LABEL).map(([k, v]) => [v, k]));
  const eggBy = new Map(Object.entries(EGG_LABEL).map(([k, v]) => [v, k]));
  const items: PackageItem[] = [];
  for (const en of entries) {
    const qty = Math.floor(Number(en.qty));
    if (!(qty >= 1 && qty <= 999)) return fail(`Quantidade inválida em "${en.name}" (1 a 999).`);
    if (items.some((i) => i.name.toLowerCase() === en.name.toLowerCase())) return fail(`"${en.name}" aparece duas vezes.`);
    if (fxBy.has(en.name)) items.push({ name: en.name, qty, fx: fxBy.get(en.name) as PackageItem["fx"] });
    else if (eggBy.has(en.name)) items.push({ name: en.name, qty, egg: eggBy.get(en.name) as PackageItem["egg"] });
    else {
      const r = await prisma.shopItem.findFirst({ where: { name: { equals: en.name, mode: "insensitive" }, active: true }, select: { name: true } });
      if (!r) return fail(`Item "${en.name}" não existe na loja.`);
      items.push({ name: r.name, qty });
    }
  }
  const cfg = readConfig(e.configJson);
  await prisma.secretSantaEdition.update({ where: { id: editionId }, data: { configJson: { ...cfg, kits: { ...(cfg.kits ?? {}), [key]: items } } as unknown as Prisma.InputJsonValue } });
  return { ok: true };
}

// Volta o kit ao conteúdo padrão do catálogo.
export async function resetKit(editionId: string, key: string) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, select: { phase: true, configJson: true } });
  if (!e || e.phase === "DELIVERED") return fail("Edição já entregue.");
  const cfg = readConfig(e.configJson);
  const { [key]: _drop, ...rest } = cfg.kits ?? {};
  void _drop;
  await prisma.secretSantaEdition.update({ where: { id: editionId }, data: { configJson: { ...cfg, kits: rest } as unknown as Prisma.InputJsonValue } });
  return { ok: true };
}

// Publicar para os jogadores (padrão: só admin vê).
export async function setPublished(editionId: string, published: boolean) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, select: { configJson: true } });
  if (!e) return fail("Edição não encontrada.");
  await prisma.secretSantaEdition.update({ where: { id: editionId }, data: { configJson: { ...readConfig(e.configJson), published } } });
  return { ok: true };
}

// ── Visão do jogador ──────────────────────────────────────────────────────────

// Edição que o jogador enxerga: a última publicada (admin enxerga a última de qualquer jeito).
export async function currentEdition(admin: boolean) {
  const all = await prisma.secretSantaEdition.findMany({ where: { phase: { not: "CANCELED" } }, orderBy: { createdAt: "desc" }, take: 10 });
  return all.find((x) => readConfig(x.configJson).published) ?? (admin ? all[0] ?? null : null);
}

export async function playerView(editionId: string, playerId: string, admin = false) {
  await ensureDrawn(editionId);
  await ensureDelivered(editionId);
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, include: { participants: { orderBy: { createdAt: "asc" } } } });
  if (!e) return null;
  const col = collective(e, e.participants);
  const me = e.participants.find((p) => p.playerId === playerId) ?? null;
  const delivered = e.phase === "DELIVERED";
  // Nada do mural/revelação sai do servidor antes da hora combinada.
  const revealed = delivered && (e.isTest || Date.now() >= e.deliverAt.getTime());
  const nameOf = new Map(e.participants.map((p) => [p.id, p.displayName]));
  const realKeys = e.participants.map((p) => p.playerId).filter((x): x is string => Boolean(x));
  const av = realKeys.length ? await prisma.$queryRaw<{ id: string; url: string | null }[]>`SELECT "id", CASE WHEN "avatarUrl" LIKE 'http%' THEN "avatarUrl" END AS url FROM "players" WHERE "id" = ANY(${realKeys})` : [];
  const avatar = new Map(av.map((r) => [r.id, r.url]));
  const today = brtDay(new Date());
  const checkinDays = me ? (me.checkinsJson as string[]) : [];
  const packages = await loadPackages(col.cfg.kits);
  const byKey = new Map(packages.map((x) => [x.key, x]));
  const myGiver = revealed && me ? e.participants.find((p) => p.recipientId === me.id) : null;
  const myMimo = me && myGiver ? await mimoOf(e, col, me, myGiver.id) : null;
  const myRecipient = me?.recipientId ? e.participants.find((p) => p.id === me.recipientId) : null;
  return {
    edition: { id: e.id, name: e.name, phase: e.phase, revealed, doubled: revealed && kitsDoubled(col.level), startsOn: e.startsOn, deliverAt: e.deliverAt.toISOString(), today, level: col.level, levels: col.cfg.levels, mimoMinPct: col.cfg.mimoMinPct, goal: col.goal, bonds: col.bonds, totalDays: col.totalDays, elapsedDays: col.elapsedDays, minParticipants: col.cfg.minParticipants },
    participants: e.participants.map((p) => ({ id: p.id, name: p.displayName, avatarUrl: p.playerId ? avatar.get(p.playerId) ?? null : null, checkins: countCheckins(p.checkinsJson as string[], e.startsOn, lastCheckinDay(e.deliverAt)), checkedToday: (p.checkinsJson as string[]).includes(today) })),
    packages,
    me: me && {
      id: me.id, checkins: countCheckins(checkinDays, e.startsOn, lastCheckinDay(e.deliverAt)), days: checkinDays, checkedToday: checkinDays.includes(today), built: Boolean(me.builtAt),
      options: ((me.giftOptionsJson as string[]) ?? []), card: (me.cardJson as CardData | null) ?? null, opened: delivered ? Boolean(e.participants.find((p) => p.recipientId === me.id)?.openedAt) : false,
      mimo: myMimo,
      recipient: myRecipient ? { name: myRecipient.displayName, avatarUrl: myRecipient.playerId ? avatar.get(myRecipient.playerId) ?? null : null } : null,
    },
    // Presentes do Papai Noel voador, também só na revelação; o admin recebe antes, para o debug (falha aqui não pode derrubar a página).
    santaGifts: revealed || admin ? await getSantaGiftTotals().catch(() => []) : [],
    // Só na hora da revelação: mural (quem tirou quem, as 3 opções, o kit sorteado) e todos os cartões.
    gallery: revealed ? e.participants.filter((p) => p.cardJson && p.recipientId).map((p) => ({ fromId: p.id, toId: p.recipientId!, from: p.displayName, to: nameOf.get(p.recipientId!) ?? "?", card: p.cardJson as CardData, packageKey: p.giftKey, options: ((p.giftOptionsJson as string[]) ?? []).slice(0, 3), packageName: byKey.get(p.giftKey ?? "")?.name ?? packageByKey(p.giftKey)?.name ?? "" })) : [],
  };
}

export async function leaveEdition(editionId: string, playerId: string) {
  const e = await prisma.secretSantaEdition.findUnique({ where: { id: editionId }, select: { phase: true, startsOn: true, isTest: true } });
  if (!e || !registrationOpen(e)) return fail("As inscrições estão fechadas.");
  await prisma.secretSantaParticipant.deleteMany({ where: { editionId, playerId } });
  return { ok: true };
}

// Resolve o participante do jogador logado (ou erro) — usado pelas actions do jogador.
export async function myParticipant(editionId: string, playerId: string) {
  return prisma.secretSantaParticipant.findUnique({ where: { editionId_playerId: { editionId, playerId } }, select: { id: true } });
}
