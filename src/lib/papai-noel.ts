// Evento de Natal: Papai Noel voando pelo site. Módulo puro (sem "use server") para ser importado do layout e das actions.
import { memoTtl } from "@/lib/memo-ttl";
import { prisma } from "@/lib/prisma";
import { sanitizeExtraSlots, sanitizeSantaOverrides, type SantaOverrides } from "@/lib/papai-noel-prizes";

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
