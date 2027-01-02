// Modo temporada atual: o jogador só vê o que é da temporada corrente. Nada é movido nem apagado.
// Na próxima virada, some a data aqui junto com o WHEN do default do banco (mascots e mascot_eggs).
const SEASON_STARTS = [new Date("2027-01-01T03:00:00Z")]; // T2

export const currentSeason = (now = new Date()) => 1 + SEASON_STARTS.filter((start) => now >= start).length;

/** Com `startedAt` (início da liga ou evento), só vale se o modo já estava ligado quando ela começou. */
export function seasonModeApplies(since: Date | string | null | undefined, startedAt?: Date | string | null) {
  return Boolean(since) && (!startedAt || new Date(since!) <= new Date(startedAt));
}

/** Início de uma liga ou evento: meia-noite de Brasília do dia gravado (weekStart sai em UTC ou BRT conforme o servidor). */
export const eventStart = (day: Date | string) => new Date(`${(typeof day === "string" ? day : day.toISOString()).slice(0, 10)}T03:00:00Z`);

/** Filtro para consultas de mascotes ou ovos: vazio quando o modo não vale. */
export function seasonFilter(since: Date | string | null | undefined, startedAt?: Date | string | null): { season?: number } {
  return seasonModeApplies(since, startedAt) ? { season: currentSeason() } : {};
}

export const SEASON_MODE_BLOCKED = "Sua conta está no modo temporada atual. Desative o modo no perfil para usar mascotes de outras temporadas.";
