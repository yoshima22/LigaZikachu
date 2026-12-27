/**
 * Chave da liga semanal (ex.: "2026-W53"). Calculada sempre pela SEGUNDA-FEIRA da semana, para a chave
 * não mudar no meio da liga quando o ano vira. Domingo já pertence à semana seguinte (comportamento original).
 */
export function weeklyLeagueKey(now: Date = new Date()): string {
  const monday = new Date(now);
  monday.setDate(now.getDate() - now.getDay() + 1);
  const jan1 = new Date(monday.getFullYear(), 0, 1);
  const days = Math.floor((monday.getTime() - jan1.getTime()) / 86400000);
  return `${monday.getFullYear()}-W${String(Math.ceil((days + jan1.getDay() + 1) / 7)).padStart(2, "0")}`;
}
