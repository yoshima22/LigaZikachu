// Evento de Natal: Papai Noel voando pelo site. Módulo puro (sem "use server") para ser importado do layout e das actions.
import { memoTtl } from "@/lib/memo-ttl";
import { prisma } from "@/lib/prisma";
import { SANTA_LATE_BONUS_CHANCE, sanitizeLateChance, sanitizeSantaOverrides, type SantaOverrides } from "@/lib/papai-noel-prizes";

/** Janela do evento (BRT): 01/12/2026 00:00 até 26/12/2026 00:00 (depois da entrega do Amigo Oculto). */
export const SANTA_STARTS_AT = new Date("2026-12-01T03:00:00.000Z");
export const SANTA_ENDS_AT = new Date("2026-12-26T03:00:00.000Z");
export const SANTA_SETTING_KEY = "santa_event";
export * from "@/lib/papai-noel-prizes";

export type SantaSetting = {
  enabled: boolean;
  /** admin: ignora a janela de datas (testes) */
  ignoreWindow: boolean;
  /** admin: peso/quantidade por prêmio (só o que difere do padrão) */
  prizes: SantaOverrides;
  /** admin: chance de o atrasado usar a tabela especial */
  lateChance: number;
};

/** Setting do admin (cache 30 s por instância: no layout só custa uma ida ao banco a cada 30 s). Sem registro = ligado. */
/** Leitura direta (painel admin, sem cache). */
export async function getSantaSettingFresh(): Promise<SantaSetting> {
  const row = await prisma.appSetting.findUnique({ where: { key: SANTA_SETTING_KEY }, select: { value: true } });
  const v = (row?.value ?? {}) as Partial<SantaSetting>;
  return { enabled: v.enabled !== false, ignoreWindow: v.ignoreWindow === true, prizes: sanitizeSantaOverrides(v.prizes), lateChance: v.lateChance === undefined ? SANTA_LATE_BONUS_CHANCE : sanitizeLateChance(v.lateChance) };
}
const readSetting = memoTtl(getSantaSettingFresh, 30000);

export async function getSantaSetting(): Promise<SantaSetting> {
  return readSetting().catch(() => ({ enabled: false, ignoreWindow: false, prizes: {}, lateChance: SANTA_LATE_BONUS_CHANCE }));
}

export function isInSantaWindow(now = new Date()) {
  return now >= SANTA_STARTS_AT && now < SANTA_ENDS_AT;
}

export async function isSantaActive(): Promise<boolean> {
  // Fora da janela e sem override: nem toca no banco.
  const inWindow = isInSantaWindow();
  const s = await getSantaSetting();
  return s.enabled && (inWindow || s.ignoreWindow);
}
