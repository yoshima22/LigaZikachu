// Evento de Natal: Papai Noel voando pelo site. Módulo puro (sem "use server") para ser importado do layout e das actions.
import { memoTtl } from "@/lib/memo-ttl";
import { prisma } from "@/lib/prisma";
import { FX_EMOJI } from "@/lib/amigo-oculto/catalog";
import { eggImageUrl } from "@/lib/egg-origin";
import { SANTA_PRIZES, sanitizeExtraSlots, sanitizeSantaOverrides, SANTA_GIFT_SUMMARY, totalSantaGifts, type SantaOverrides } from "@/lib/papai-noel-prizes";

export const SANTA_SETTING_KEY = "santa_event";
import { SANTA_ENDS_AT, SANTA_STARTS_AT } from "@/lib/papai-noel-prizes";
export * from "@/lib/papai-noel-prizes";

export type SantaSetting = {
  enabled: boolean;
  /** admin: ignora a janela de datas (testes) */
  ignoreWindow: boolean;
  /** admin: quantidade e % (na hora/atrasado) por prêmio — só o que difere do padrão */
  prizes: SantaOverrides;
  /** admin: passagens extras (ISO), iguais para todos os jogadores — ex.: "passar agora" */
  extraSlots: string[];
};

/** Setting do admin (cache 30 s por instância: no layout só custa uma ida ao banco a cada 30 s). Sem registro = ligado. */
/** Leitura direta (painel admin, sem cache). */
export async function getSantaSettingFresh(): Promise<SantaSetting> {
  const row = await prisma.appSetting.findUnique({ where: { key: SANTA_SETTING_KEY }, select: { value: true } });
  const v = (row?.value ?? {}) as Partial<SantaSetting>;
  return { enabled: v.enabled !== false, ignoreWindow: v.ignoreWindow === true, prizes: sanitizeSantaOverrides(v.prizes), extraSlots: sanitizeExtraSlots(v.extraSlots) };
}
const readSetting = memoTtl(getSantaSettingFresh, 30000);

export async function getSantaSetting(): Promise<SantaSetting> {
  return readSetting().catch(() => ({ enabled: false, ignoreWindow: false, prizes: {}, extraSlots: [] }));
}

export function isInSantaWindow(now = new Date()) {
  return now >= SANTA_STARTS_AT && now < SANTA_ENDS_AT;
}

export async function isSantaActive(): Promise<boolean> {
  // Fora da janela e sem override: nem toca no banco.
  const inWindow = isInSantaWindow();
  const s = await getSantaSetting();
  // "Ignorar janela" serve para testar antes do evento; depois do fim o Papai Noel não passa mais.
  return s.enabled && (inWindow || (s.ignoreWindow && new Date() < SANTA_ENDS_AT));
}

/** Tudo o que o Papai Noel entregou no evento, sem as contas de administrador (GM conta). ZC fica no extrato; o resto, no log de atividades. */
export const getSantaGiftTotals = memoTtl(async () => {
  const claims = await prisma.santaClaim.findMany({ where: { player: { user: { role: { notIn: ["ADMIN", "SUPER_ADMIN"] } } } }, select: { playerId: true } });
  const ids = claims.map((c) => c.playerId);
  const createdAt = { gte: SANTA_STARTS_AT, lte: SANTA_ENDS_AT };
  const [logs, coins, shop] = await Promise.all([
    prisma.playerActivityLog.findMany({ where: { entityType: "santaClaim", entityId: { in: ids }, action: "SANTA_GIFT", createdAt }, select: { summary: true } }),
    prisma.zikaCoinTransaction.findMany({ where: { wallet: { playerId: { in: ids } }, description: "Presente do Papai Noel 🎅", createdAt }, select: { amount: true } }),
    prisma.shopItem.findMany({ where: { name: { in: SANTA_PRIZES.flatMap((p) => (p.kind === "ITEM" ? [p.item] : [])) }, active: true }, select: { name: true, imageUrl: true } }),
  ]);
  const image = new Map(shop.map((s) => [s.name, s.imageUrl]));
  const totals = totalSantaGifts([...coins.map((c) => `${c.amount} ZikaCoins`), ...logs.map((l) => l.summary.replace(SANTA_GIFT_SUMMARY, ""))]);
  // Mesmos ícones dos kits: imagem da loja ou do ovo; comida e doces usam o emoji padrão deles.
  return totals.map((t) => {
    const p = SANTA_PRIZES.find((x) => x.name === t.name || x.plural === t.name);
    if (p?.kind === "ITEM") return { ...t, imageUrl: image.get(p.item) ?? null };
    if (p?.kind === "EGG") return { ...t, imageUrl: eggImageUrl(p.egg) };
    if (p?.kind === "FOOD") return { ...t, emoji: FX_EMOJI[p.food] };
    return p?.kind === "CANE" ? { ...t, cane: true } : t;
  });
}, 600_000);
