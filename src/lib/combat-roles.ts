import { canSelectTrainingStance } from "./training-journey-state";
import { isUpdate1209Live } from "./update-2026-12-09";

export const COMBAT_ROLE_VALUES = [
  "DEFENDER",
  "ATTACKER",
  "FLANK",
  "OPPORTUNIST",
  "ENCOURAGER",
  "GUARDIAN",
  "DUELIST",
  "SABOTEUR",
  "HEALER",
  "SCOUT",
  "PROVOKER",
  "SPECIALIST",
  "SURVIVOR",
  "EXECUTOR", "COMMANDER", "PURIFIER", "BLOODTHIRSTY", "ARTILLERY", "RETRIBUTOR",
  "CORROSIVE", "STRATEGIST", "UNSHAKABLE", "FORTRESS", "ACCUMULATOR", "EXPLOSIVE", "TRAPPER",
] as const;

export type CombatRole = typeof COMBAT_ROLE_VALUES[number];

export const OPPORTUNIST_INSTINCT_CAP = 250;
export const COMBAT_ROLE_STAT_CAP = 250;

/** Curva única das posturas: o mínimo existe com atributo 0 e o teto só é
 * alcançado no cap publicado. Valores acima do cap não ampliam o efeito. */
export function scaleCombatRoleEffect(stat: number, minimum: number, maximum: number, cap = COMBAT_ROLE_STAT_CAP) {
  const ratio = Math.min(1, Math.max(0, stat) / cap);
  return minimum + (maximum - minimum) * ratio;
}

export function getDefenderReduction(vitality: number) { return isUpdate1209Live() ? scaleCombatRoleEffect(vitality, 0.15, 0.40) : scaleCombatRoleEffect(vitality, 0.08, 0.35); }
/** Chance de o Defensor puxar o ataque inimigo (metade do valor antigo a partir de 09/12). */
export function getDefenderPullChance(attackerIsAttacker: boolean) {
  const base = attackerIsAttacker ? 0.62 : 0.78;
  return isUpdate1209Live() ? base / 2 : base;
}
export function getAttackerDamageBonus(force: number) { return scaleCombatRoleEffect(force, 0.08, 0.26); }
export function getFlankDamageBonus(agility: number) { return scaleCombatRoleEffect(agility, 0.04, 0.18); }
export function getFlankBypassChance(agility: number) { return scaleCombatRoleEffect(agility, 0.35, 0.82); }
export function getEncouragerBonus(charisma: number) { return scaleCombatRoleEffect(charisma, 0.04, 0.18); }
export function getGuardianIntercept(vitality: number, charisma: number) { return scaleCombatRoleEffect((vitality + charisma) / 2, 0.15, 0.40); }
export function getGuardianReduction(vitality: number) { return scaleCombatRoleEffect(vitality, 0.05, 0.20); }
export function getDuelistDamageBonus(force: number, instinct: number) { return scaleCombatRoleEffect((force + instinct) / 2, 0.06, 0.18); }
export function getSaboteurSuppression(instinct: number, agility: number) { return scaleCombatRoleEffect((instinct + agility) / 2, 0.15, 0.40); }
export function getSaboteurProcChance(instinct: number, agility: number) { return isUpdate1209Live() ? scaleCombatRoleEffect((instinct + agility) / 2, 0.05, 0.12) : scaleCombatRoleEffect((instinct + agility) / 2, 0.18, 0.55); }
export function getScoutBonus(agility: number, instinct: number) { return scaleCombatRoleEffect((agility + instinct) / 2, 0, 0.08); }
export function getProvokerChance(charisma: number, instinct: number) { return isUpdate1209Live() ? scaleCombatRoleEffect((charisma + instinct) / 2, 0.35, 0.75) : scaleCombatRoleEffect((charisma + instinct) / 2, 0.20, 0.55); }
/** Multiplicador do golpe redirecionado ao Provocador (dano recebido por ele). */
export function getProvokerRedirectMult() { return isUpdate1209Live() ? 0.88 : 0.92; }
/** Multiplicador do dano que o próprio Provocador causa. */
export function getProvokerDamageMult() { return isUpdate1209Live() ? 0.85 : 0.92; }
export function getSpecialistDamageBonus(bestStat: number) { return isUpdate1209Live() ? scaleCombatRoleEffect(bestStat, 0.13, 0.30) : scaleCombatRoleEffect(bestStat, 0.06, 0.20); }
export function getSurvivorReduction(vitality: number) { return scaleCombatRoleEffect(vitality, 0, 0.15); }
/** Fração de HP abaixo da qual o Sobrevivente ativa seus efeitos. */
export function getSurvivorThreshold() { return isUpdate1209Live() ? 0.35 : 0.30; }

/** Escudo máximo do Cuidador (fração do HP máximo do curado) quando a cura excede o HP. */
export const HEALER_OVERHEAL_SHIELD_CAP = 0.10;
/**
 * Cura com sobra: a parte que passa do HP máximo vira escudo (até 10% do HP máximo,
 * acumulado). Antes de 09/12 a sobra é descartada.
 */
export function resolveHealWithShield(currentHp: number, maxHp: number, heal: number, currentShield = 0) {
  const newHp = Math.min(maxHp, currentHp + heal);
  if (!isUpdate1209Live()) return { newHp, shield: currentShield, shieldGained: 0 };
  const overflow = Math.max(0, currentHp + heal - maxHp);
  const cap = Math.round(maxHp * HEALER_OVERHEAL_SHIELD_CAP);
  const shield = Math.min(cap, currentShield + overflow);
  return { newHp, shield, shieldGained: shield - currentShield };
}
/** Absorve dano com o escudo; devolve dano restante e escudo restante. */
export function absorbWithShield(damage: number, shield: number) {
  const absorbed = Math.min(shield, Math.max(0, damage));
  return { damage: damage - absorbed, shield: shield - absorbed, absorbed };
}

/**
 * Oportunista: todo ataque aplica o debuff (sem chance). A redução total vem do Instinto,
 * escalando linearmente de 8% a 40% até 250 de Instinto, antes da resistência do alvo.
 */
export function getOpportunistProfile(instinct: number) {
  return {
    debuffPct: scaleCombatRoleEffect(instinct, 0.08, 0.40, OPPORTUNIST_INSTINCT_CAP),
  };
}

/**
 * Divide a redução total do Oportunista quase igualmente entre Agilidade e Vitalidade,
 * em pontos percentuais inteiros (ex.: 17% vira 9% de Agilidade e 8% de Vitalidade).
 * Retorna frações (0,09) prontas para o mapa de debuffs; vazio se arredondar para 0%.
 */
export function splitOpportunistDebuff(totalFraction: number): Array<{ stat: "agility" | "vitality"; pct: number }> {
  const total = Math.round(totalFraction * 100);
  if (total <= 0) return [];
  const agility = Math.ceil(total / 2);
  return [
    { stat: "agility", pct: agility / 100 },
    ...(total - agility > 0 ? [{ stat: "vitality" as const, pct: (total - agility) / 100 }] : []),
  ];
}

/** Texto do log: "Agilidade -9% e Vitalidade -8%". */
export function describeOpportunistSplit(split: ReturnType<typeof splitOpportunistDebuff>) {
  return split.map((part) => `${part.stat === "agility" ? "Agilidade" : "Vitalidade"} -${Math.round(part.pct * 100)}%`).join(" e ");
}

// Posturas consideradas "suporte" em todo o jogo: Provocador, Encorajador e
// Cuidador. Usadas, por exemplo, nas reduções do Sabotador.
export const SUPPORT_ROLES: CombatRole[] = ["PROVOKER", "ENCOURAGER", "HEALER"];
export function isSupportRole(role: string): boolean {
  return (SUPPORT_ROLES as string[]).includes(role);
}

export const COMBAT_ROLE_LABELS: Record<CombatRole, string> = {
  DEFENDER: "Defensor",
  ATTACKER: "Atacante",
  FLANK: "Flanco",
  OPPORTUNIST: "Oportunista",
  ENCOURAGER: "Encorajador",
  GUARDIAN: "Guardião",
  DUELIST: "Duelista",
  SABOTEUR: "Sabotador",
  HEALER: "Cuidador",
  SCOUT: "Batedor",
  PROVOKER: "Provocador",
  SPECIALIST: "Especialista",
  SURVIVOR: "Sobrevivente",
  EXECUTOR: "Executor", COMMANDER: "Comandante", PURIFIER: "Purificador", BLOODTHIRSTY: "Sanguinário",
  ARTILLERY: "Artilheiro", RETRIBUTOR: "Revidador", CORROSIVE: "Corrosivo", STRATEGIST: "Estrategista",
  UNSHAKABLE: "Inabalável", FORTRESS: "Fortaleza", ACCUMULATOR: "Acumulador", EXPLOSIVE: "Explosivo", TRAPPER: "Armadilheiro",
};

const BASE_ROLE_DESCRIPTIONS: Record<CombatRole, string> = {
  DEFENDER: "Atributo direto: Vitalidade. Até 250, escala de 8% a 35% de redução de dano. Atrai 78% dos ataques, ou 62% quando o agressor é Atacante.",
  ATTACKER: "Atributo direto: Força. Até 250, escala de +8% a +26% de dano e recebe mais +15% contra Defensores.",
  FLANK: "Atributo direto: Agilidade. Até 250, escala de +4% a +18% de dano e de 35% a 82% de chance de furar a defesa; causa +12% contra suportes.",
  OPPORTUNIST: "Atributo direto: Instinto. Todo ataque reduz Agilidade e Vitalidade do alvo atacado, sempre, sem chance. Até 250, o Instinto escala a redução total de 8% a 40%, dividida quase igualmente entre os dois atributos. Instinto/Vitalidade do alvo reduzem a intensidade; não acumula no mesmo inimigo (vale o maior); causa +10% se superar o Instinto inimigo.",
  ENCOURAGER: "Atributo direto: Carisma. Até 250, concede de +4% a +18% de dano à equipe enquanto estiver ativo. Vale apenas o melhor Encorajador; Sabotadores reduzem o bônus.",
  GUARDIAN: "Atributos diretos: Vitalidade e Carisma. Pela média dos dois até 250, intercepta de 15% a 40% do dano; Vitalidade dá de 5% a 20% de redução pessoal. Causa 10% menos dano.",
  DUELIST: "Atributos diretos: Força e Instinto. Marca um alvo, recebe de +6% a +18% de dano base e +12% enquanto mantém o mesmo duelo.",
  SABOTEUR: "Atributos diretos: Instinto e Agilidade. Pela média dos dois até 250, reduz de 15% a 40% a eficácia do suporte inimigo e escala sua chance de interferência de 18% a 55%.",
  HEALER: "Atributos diretos: Carisma, Vitalidade e nível. Cura individualmente o aliado vivo ferido de menor HP em (35% do Carisma + 25% da Vitalidade + nível) × 2,5. O número de curas também escala com os atributos.",
  SCOUT: "Atributos diretos: Agilidade e Instinto. Pela média dos dois até 250, concede até +8% de dano à equipe; a Agilidade dá de 35% a 82% de chance de focar o alvo frágil. Causa 5% menos dano.",
  PROVOKER: "Atributos diretos: Carisma e Instinto. Pela média dos dois até 250, escala de 20% a 55% de chance de redirecionar ataques, reduzindo o golpe em 8%. Causa 8% menos dano.",
  SPECIALIST: "Atributo direto: o maior entre Força, Agilidade, Instinto, Vitalidade e Carisma. Recebe de +6% a +20% de dano.",
  SURVIVOR: "Atributos diretos: Vitalidade e Instinto. Reduz até 15% do dano; abaixo de 30% de HP ganha +15% de dano e mais 25% de redução, além de sobreviver uma vez com 1 HP.",
  EXECUTOR: "Usa a média de Força e Agilidade (até 250): ela define o limiar de execução de 5% a 20% do HP máximo do alvo. Uma vez por round, se um inimigo estiver nesse limiar antes do dano, o golpe reduz seu HP a zero; Sobrevivente e Dramático ainda podem impedir o K.O.",
  COMMANDER: "Quando este mascote aplica o seu primeiro K.O. na batalha, cria uma única ordem: cada aliado vivo, na sua próxima ação normal, mira o inimigo de menor HP naquele momento (se ele cair, o novo menor HP). A ordem não dá ação extra, não altera a Agilidade nem reorganiza a fila; expira depois que cada aliado tiver sua próxima ação ou ao fim do round seguinte.",
  PURIFIER: "A cada dois rounds, escolhe o aliado vivo com menor HP e remove até duas reduções aplicadas por Oportunista ou Estrategista. Para cada redução removida, recebe Agilidade própria; Agilidade e Carisma determinam o ganho, de 5% a 20% pela média dos dois atributos até 250.",
  BLOODTHIRSTY: "Em todo ataque direto que cause dano efetivo, cura a si mesmo em 5% a 20% desse dano. A média de Força e Vitalidade até 250 define a porcentagem; a soma de todas as curas não passa de 8% do HP máximo por round.",
  ARTILLERY: "No primeiro ataque direto de cada round, atinge o alvo normal e causa dano secundário a outro inimigo vivo com menor HP. A média de Força e Agilidade até 250 define 7% a 11% do dano final do golpe; o segundo impacto não rebate, não recalcula tipo e não ativa outra postura.",
  RETRIBUTOR: "Se receber no mesmo round dano total de ao menos 15% do próprio HP máximo e continuar vivo, revida uma vez contra o primeiro agressor daquele round. O contra-ataque causa 10% do dano base do próprio ataque; Vitalidade e Força não alteram essa porcentagem, mas aumentam sobrevivência e dano base.",
  CORROSIVE: "Todo ataque direto pode aplicar Ferida, sujeita à resistência a debuff do alvo. Ferida reduz a cura efetiva recebida até o fim do próximo round; a média de Força e Instinto até 250 define a redução entre 30% e 60%.",
  STRATEGIST: "No primeiro alvo atingido a cada round, aplica Marca e prioriza inimigos ainda sem Marca. O primeiro aliado diferente que acertar esse alvo recebe Agilidade; a média de Instinto e Agilidade até 250 define o bônus de 1% a 2%. Marcas e bônus somem se o Estrategista cair.",
  UNSHAKABLE: "Depois de cada ataque direto próprio, renova um escudo igual a 5% do HP máximo. Vitalidade e Instinto não mudam os 5%; eles apenas são os atributos indicados para a postura e ajudam o mascote a permanecer em combate.",
  FORTRESS: "Sempre que receber um golpe direto, ganha Vitalidade e Instinto e perde a mesma porcentagem de Força. A média de Vitalidade e Instinto até 250 define 2% a 4% por golpe; cada atributo para de variar ao atingir 20% acumulados.",
  ACCUMULATOR: "Ao terminar um round em que agiu e sobreviveu, ganha uma carga (máximo 3). Ao chegar a 3, o próximo ataque direto consome todas as cargas e recebe 15% a 35% de dano; a média de Força e Agilidade até 250 define esse bônus. A terceira carga não explode sozinha.",
  EXPLOSIVE: "No terceiro ataque direto da batalha, ignora o alvo comum, mira o inimigo vivo de maior Agilidade e ataca. Soma 100% do HP atual do próprio Explosivo ao dano-base e, depois do golpe, fica com apenas 1% do HP máximo.",
  TRAPPER: "No início dos rounds 3 e 5, bloqueia somente as ativações bônus de postura da equipe inimiga durante aquele round. Instinto e Agilidade não alteram os rounds nem a duração; não remove buffs que já estavam ativos e não impede ataques normais.",
};

/** Textos revisados na atualização de 09/12/2026; valem a partir da virada. */
const UPDATE_1209_ROLE_DESCRIPTIONS: Partial<Record<CombatRole, string>> = {
  DEFENDER: "Atributo direto: Vitalidade. Até 250, escala de 15% a 40% de redução de dano. Atrai 39% dos ataques, ou 31% quando o agressor é Atacante.",
  SABOTEUR: "Atributos diretos: Instinto e Agilidade. Pela média dos dois até 250, reduz de 15% a 40% a eficácia do suporte inimigo. Ao atacar um suporte (Provocador, Encorajador ou Cuidador), tem de 5% a 12% de chance de interferir e cancelar a próxima ação de suporte dele. Dois Sabotadores acumulam cancelamentos.",
  HEALER: "Atributos diretos: Carisma, Vitalidade e nível. Cura individualmente o aliado vivo ferido de menor HP em (35% do Carisma + 25% da Vitalidade + nível) × 2,5. O número de curas também escala com os atributos. A cura que passa do HP máximo vira escudo de até 10% do HP máximo do curado (o Sabotador reduz a cura e, com ela, o escudo).",
  PROVOKER: "Atributos diretos: Carisma e Instinto. Pela média dos dois até 250, escala de 35% a 75% de chance de redirecionar ataques, reduzindo o golpe em 12%. Causa 15% menos dano.",
  SPECIALIST: "Atributo direto: o maior entre Força, Agilidade, Instinto, Vitalidade e Carisma. Recebe de +13% a +30% de dano.",
  SURVIVOR: "Atributos diretos: Vitalidade e Instinto. Reduz até 15% do dano; abaixo de 35% de HP ganha +15% de dano e mais 25% de redução, além de sobreviver uma vez com 1 HP.",
  EXECUTOR: "Usa a média de Força e Agilidade (até 250): ela define o limiar de execução de 10% a 25% do HP máximo do alvo. Uma vez por round, se um inimigo estiver nesse limiar antes do dano, o golpe reduz seu HP a zero; Sobrevivente e Dramático ainda podem impedir o K.O.",
  ARTILLERY: "No primeiro ataque direto de cada round, atinge o alvo normal e causa dano secundário a outro inimigo vivo com menor HP. A média de Força e Agilidade até 250 define 10% a 25% do dano final do golpe; o segundo impacto não rebate, não recalcula tipo e não ativa outra postura.",
};

// Getters: o texto muda sozinho na virada, sem depender de quando o módulo foi carregado.
export const COMBAT_ROLE_DESCRIPTIONS = (() => {
  const out = {} as Record<CombatRole, string>;
  for (const role of COMBAT_ROLE_VALUES) {
    Object.defineProperty(out, role, {
      enumerable: true,
      get: () => (isUpdate1209Live() ? UPDATE_1209_ROLE_DESCRIPTIONS[role] : undefined) ?? BASE_ROLE_DESCRIPTIONS[role],
    });
  }
  return out;
})();

export const COMBAT_ROLE_OPTIONS = COMBAT_ROLE_VALUES.map((value) => ({
  value,
  label: COMBAT_ROLE_LABELS[value],
  get description() { return COMBAT_ROLE_DESCRIPTIONS[value]; },
}));

export function getExecutorThreshold(force: number, agility: number) { return isUpdate1209Live() ? scaleCombatRoleEffect((force + agility) / 2, 0.10, 0.25) : scaleCombatRoleEffect((force + agility) / 2, 0.05, 0.20); }
export function getBloodthirstyLifeSteal(force: number, vitality: number) { return scaleCombatRoleEffect((force + vitality) / 2, 0.05, 0.20); }
export function getArtillerySplashPct(force: number, agility: number) { return isUpdate1209Live() ? scaleCombatRoleEffect((force + agility) / 2, 0.10, 0.25) : scaleCombatRoleEffect((force + agility) / 2, 0.07, 0.11); }
export function getCorrosiveWoundPct(force: number, instinct: number) { return scaleCombatRoleEffect((force + instinct) / 2, 0.30, 0.60); }
export function getStrategistAgilityPct(instinct: number, agility: number) { return scaleCombatRoleEffect((instinct + agility) / 2, 0.01, 0.02); }
export function getAccumulatorDamagePct(force: number, agility: number) { return scaleCombatRoleEffect((force + agility) / 2, 0.15, 0.35); }
export function getFortressStatPct(vitality: number, instinct: number) { return scaleCombatRoleEffect((vitality + instinct) / 2, 0.02, 0.04); }

export function normalizeCombatRole(value: unknown): CombatRole {
  return COMBAT_ROLE_VALUES.includes(value as CombatRole) ? (value as CombatRole) : "ATTACKER";
}

export function getCombatRoleLabel(value: unknown): string {
  return COMBAT_ROLE_LABELS[normalizeCombatRole(value)];
}

export const AGILITY_EXTRA_ACTION_GAP = 60;
export const AGILITY_THIRD_ACTION_GAP = 140;

/**
 * Regra geral de ações por rodada:
 * 1 ação normalmente; +1 com 60 de Agilidade acima da média adversária;
 * +1 adicional com 140 de diferença. Máximo de 3 ações.
 */
export function getCombatActionsPerRound(agility: number, opponentAgilities: number[]) {
  const opponentAverage = opponentAgilities.length > 0
    ? opponentAgilities.reduce((sum, value) => sum + value, 0) / opponentAgilities.length
    : agility;
  const gap = agility - opponentAverage;
  const actions = gap >= AGILITY_THIRD_ACTION_GAP ? 3 : gap >= AGILITY_EXTRA_ACTION_GAP ? 2 : 1;
  return { actions, opponentAverage, gap };
}

export const HEALER_POWER_MULTIPLIER = 2.5;

/** Cura individual do Cuidador, escalando com Carisma, Vitalidade e nível. */
export function getHealerHealAmount(stats: {
  charisma: number;
  vitality: number;
  level: number;
}) {
  const base = stats.charisma * 0.35 + stats.vitality * 0.25 + stats.level;
  return Math.max(15, Math.round(base * HEALER_POWER_MULTIPLIER));
}

export function recommendCombatRole(stats: {
  statForce?: number | null;
  statAgility?: number | null;
  statVitality?: number | null;
  statInstinct?: number | null;
  statCharisma?: number | null;
}): CombatRole {
  const f = stats.statForce ?? 0;
  const a = stats.statAgility ?? 0;
  const v = stats.statVitality ?? 0;
  const i = stats.statInstinct ?? 0;
  const c = stats.statCharisma ?? 0;

  // Posturas básicas usam um único atributo. As avançadas (dual-stat) recebem
  // peso primário 0.7 + secundário 0.6, de modo que superam a básica quando o
  // segundo atributo relevante é forte (acima de ~metade do principal). Assim a
  // recomendação também aproveita posturas avançadas em mascotes bem distribuídos,
  // sem deixar de recomendar a básica quando um único atributo domina.
  const dual = (primary: number, secondary: number) => primary * 0.7 + secondary * 0.6;
  const candidates: Array<{ role: CombatRole; value: number }> = [
    // Básicas — atributo único.
    { role: "ATTACKER", value: f },
    { role: "FLANK", value: a },
    { role: "DEFENDER", value: v },
    { role: "OPPORTUNIST", value: i },
    { role: "ENCOURAGER", value: c },
    // Avançadas — dois atributos complementares (primário, secundário).
    { role: "GUARDIAN", value: dual(v, c) },
    { role: "DUELIST", value: dual(f, i) },
    { role: "SABOTEUR", value: dual(i, a) },
    { role: "HEALER", value: dual(c, v) },
    { role: "SCOUT", value: dual(a, i) },
    { role: "PROVOKER", value: dual(c, i) },
    { role: "SURVIVOR", value: dual(v, i) },
    // Especialista — para quem tem um único atributo muito dominante.
    { role: "SPECIALIST", value: Math.max(f, a, v, i, c) },
  ];
  candidates.sort((a, b) => b.value - a.value);
  return candidates[0]?.value > 0 ? candidates[0].role : "ATTACKER";
}

/**
 * Postura padrão ao equipar um mascote numa equipe (Liga Semanal, Arena Z,
 * Desafio Sincronizado e futuros). Usa a postura preferida salva pelo jogador
 * (`preferredCombatRole`); se não houver, cai na recomendada pelo maior status.
 * Se a query não trouxer `preferredCombatRole`, comporta-se como antes.
 */
export function defaultCombatRoleFor(mascot: {
  preferredCombatRole?: string | null;
  statForce?: number | null;
  statAgility?: number | null;
  statVitality?: number | null;
  statInstinct?: number | null;
  statCharisma?: number | null;
}, unlockedStances: readonly string[] = []): CombatRole {
  const preferred = mascot.preferredCombatRole;
  if (preferred && COMBAT_ROLE_VALUES.includes(preferred as CombatRole) && canSelectTrainingStance(preferred, unlockedStances)) return preferred as CombatRole;
  return recommendCombatRole(mascot);
}

/** Opções de postura que o mascote pode escolher (esconde posturas de jornada não desbloqueadas). */
export function selectableCombatRoleOptions(unlockedStances: readonly string[] = []) {
  return COMBAT_ROLE_OPTIONS.filter((option) => canSelectTrainingStance(option.value, unlockedStances));
}
