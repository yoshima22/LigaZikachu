/** Temporada em que um torneio cai pela data de início: a mais recente que já tinha começado. */
export function seasonForDate<T extends { startDate: Date }>(seasons: T[], date: Date): T | null {
  return seasons
    .filter((s) => s.startDate.getTime() <= date.getTime())
    .sort((a, b) => b.startDate.getTime() - a.startDate.getTime())[0] ?? null;
}
