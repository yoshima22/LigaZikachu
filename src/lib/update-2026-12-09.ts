/**
 * Pacote de atualizações agendado para 00:00 BRT de 09/12/2026 (= 03:00 UTC).
 * Tudo que depende dele consulta `isUpdate1209Live()`, então o código pode ir
 * para produção antes e só passa a valer na virada. Para adiantar/atrasar em
 * testes, basta mudar esta constante. Remover o gate depois que estabilizar.
 */
export const UPDATE_1209_AT_MS = Date.parse("2026-12-09T03:00:00Z");

export function isUpdate1209Live(now: number = Date.now()) {
  return now >= UPDATE_1209_AT_MS;
}

/** Limite mensal de figurinhas enviadas por jogador (vale após a atualização). */
export const STICKER_GIFT_MONTHLY_LIMIT = 10;

/** 00:00 BRT do dia 1 do mês corrente, em UTC. */
export function brtMonthStart(now: number = Date.now()) {
  const brt = new Date(now - 3 * 3_600_000);
  return new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), 1, 3));
}
