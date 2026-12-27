// Agendamento: a partir de 23/11/2026 00:00 (BRT) as habilidades valem em toda a Arena Z
// e a Sala de Treinamento com Habilidades deixa de existir (vira treino comum).
export const ARENA_Z_ABILITIES_LIVE_AT = new Date("2026-11-23T03:00:00.000Z");

export const arenaZAbilitiesLive = (now: Date = new Date()) => now.getTime() >= ARENA_Z_ABILITIES_LIVE_AT.getTime();

// Liga Semanal e Rush: habilidades valem nas ligas que começam em 04/01/2027 ou depois. A liga de 28/12/2026
// termina sem elas, mesmo com lutas em janeiro. O corte é 04/01 00:00 UTC porque o servidor grava o início
// da Semanal à meia-noite UTC (a Rush grava à meia-noite de Brasília).
export const LEAGUE_ABILITIES_FROM = new Date("2027-01-04T00:00:00.000Z");

export const leagueAbilitiesLive = (weekStart: Date | string) => new Date(weekStart).getTime() >= LEAGUE_ABILITIES_FROM.getTime();
