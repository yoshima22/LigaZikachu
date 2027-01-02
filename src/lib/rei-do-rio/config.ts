// Modo semanal (Trono de Natal) — constantes fixas do evento e parâmetros de balanceamento ajustáveis.
// Os fixos (18 mascotes, 6 slots, calendário) só mudam com decisão explícita.

/**
 * Abertura do modo aos jogadores. false = só ADMIN/SUPER_ADMIN (padrão). Ao virar true: o menu aparece para todos
 * (app-nav), a página e as ações de JOGADOR aceitam qualquer jogador logado (getReiPlayer) e as ações de ADMIN
 * continuam restritas a admins (getReiAdmin).
 */
export const REI_DO_RIO_PUBLIC = true; // aberto aos jogadores em 2026-11-18

/** Última edição: 28/12/2026. A página fica aberta para resgatar as caixas até 10/01/2027 23:59 BRT; depois some para os jogadores. */
export const REI_DO_RIO_CLOSES_AT = new Date("2027-01-11T00:00:00-03:00");
export const REI_DO_RIO_LAST_DAY = "10/01/2027";
export const isReiDoRioClosed = (now = new Date()) => now >= REI_DO_RIO_CLOSES_AT;
export const isReiDoRioOpen = (now = new Date()) => REI_DO_RIO_PUBLIC && !isReiDoRioClosed(now);

export const SLOT_COUNT = 6;
export const SQUAD_SIZE = 3;
export const TEAM_SIZE = SLOT_COUNT * SQUAD_SIZE; // 18
export const ROUND_HOURS = [9, 12, 15, 18, 21] as const;
export const ROUNDS_PER_DAY = ROUND_HOURS.length;
export const COMPETITION_DAYS = 4; // terça a sexta
export const TOTAL_ROUNDS = ROUNDS_PER_DAY * COMPETITION_DAYS; // 20
export const LOCK_HOUR = 21; // segunda
export const FREEZE_HOUR = 8; // manhã de cada dia de competição

export type ReiConfig = {
  /** Orçamento de pontos por equipe/combate (não são pontos automáticos). */
  budget: { damage: number; ko: number; support: number; resilience: number; win: number };
  /** Normalizadores: fração do HP total inimigo que "enche" a categoria. */
  supportNormFraction: number;
  /** Pontos máximos de permanência no topo por combate (somados à equipe). */
  leadershipPerStreak: number;
  leadershipCap: number;
  /**
   * Pressão do Trono: vitórias SEGUIDAS reduzem Força/Instinto/Vitalidade/Carisma; Calor da Lareira: derrotas SEGUIDAS aumentam.
   * O gatilho é a sequência (não a posição). `steps[n]` = % no nível n; nível = sequência − minStreak + 1 (limitado ao último passo).
   * `topFraction` NÃO ativa modificador: só define quem recebe o bônus de pontos de permanência no topo.
   */
  pressure: { enabled: boolean; steps: number[]; minStreak: number; topFraction: number };
  current: { enabled: boolean; steps: number[]; minStreak: number };
  /** Multiplicador do HP máximo dos mascotes NESTE modo (1 = HP normal). Reduz o desgaste diário. */
  hpMultiplier: number;
  /** Limite de rodadas por combate (o motor padrão luta até a extinção, ~150). No limite vence quem tem mais HP total. */
  maxRounds: number;
  /** Pareamento por saúde: peso (em pontos de pareamento) de cada mascote vivo, para equipes esgotadas se enfrentarem. 0 = desligado. */
  healthPairing: number;
  /** Cura geral (% do HP máximo) aplicada a TODOS os mascotes vivos da equipe após cada combate. Derrotados não voltam. 0 = desligado. */
  betweenFightHealPct: number;
  /** Mínimo de inscritos válidos no fechamento (seg 21h); abaixo disso a edição é cancelada. */
  minParticipants: number;
  /** Habilidades passivas ligadas (motor Arena). Desligadas = combate puro das posturas. */
  abilities: boolean;
  /** Participantes mínimos para os modificadores valerem. */
  balanceMinPlayers: number;
};

export const DEFAULT_CONFIG: ReiConfig = {
  budget: { damage: 25, ko: 20, support: 25, resilience: 15, win: 30 },
  supportNormFraction: 0.35,
  leadershipPerStreak: 10, // era 1 (teto 3) na Semana 1; 10 por rodada seguida no topo, teto 30, a partir da Semana 2
  leadershipCap: 30,
  pressure: { enabled: true, steps: [0, 2, 4, 6], minStreak: 2, topFraction: 0.2 },
  current: { enabled: true, steps: [0, 2, 4], minStreak: 2 },
  balanceMinPlayers: 4,
  hpMultiplier: 1.5, // HP padrão das ligas e arenas (era 3 até 08/12/2026: lutas longas demais para o replay)
  maxRounds: 5,
  healthPairing: 0,
  betweenFightHealPct: 0,
  minParticipants: 6,
  abilities: true,
};

export function mergeConfig(raw: unknown): ReiConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<ReiConfig>;
  return {
    ...DEFAULT_CONFIG,
    ...r,
    budget: { ...DEFAULT_CONFIG.budget, ...(r.budget ?? {}) },
    pressure: { ...DEFAULT_CONFIG.pressure, ...(r.pressure ?? {}) },
    current: { ...DEFAULT_CONFIG.current, ...(r.current ?? {}) },
  };
}

/** Pontos são guardados em centésimos (inteiros) para a soma nunca divergir. */
export const PT = 100;
export const ZC_PER_POINT = 2;
/** ZC recebidos por um saldo em centésimos: só pontos inteiros contam. */
export const zcForPoints = (centi: number) => Math.max(0, Math.floor(centi / PT)) * ZC_PER_POINT;
export const fmtPts = (centi: number) => (centi / PT).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
