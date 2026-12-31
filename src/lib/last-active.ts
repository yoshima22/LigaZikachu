// Última atividade do jogador: precisão de um dia (BRT), para gravar no máximo 1x por dia por jogador.
const DAY_MS = 86_400_000;
const brtDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Dias de calendário (BRT) entre a última atividade e agora. */
export function daysSinceActive(last: Date, now = new Date()): number {
  return Math.max(0, Math.round((Date.parse(brtDay(now)) - Date.parse(brtDay(last))) / DAY_MS));
}

export function lastActiveLabel(last: Date | null, now = new Date()): string {
  if (!last) return "sem registro";
  const days = daysSinceActive(last, now);
  const ago = days === 0 ? "hoje" : days === 1 ? "ontem" : `há ${days} dias`;
  return `${last.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} (${ago})`;
}
