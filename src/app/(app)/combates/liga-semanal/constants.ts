import { getCombatRoleLabel, type CombatRole } from "@/lib/combat-roles";
import { getPokemonTypes, getTypeLabelPt } from "@/lib/mascot-data";

// Quantidade mínima de mascotes para ser registrado automaticamente na Liga
// Semanal. Abaixo disso o jogador não entra (mesmo com o casual desligado),
// evitando filas de W/O durante a semana toda.
export const MIN_WEEKLY_LEAGUE_MASCOTS = 18;

// ── Modificador do dia ─────────────────────────────────────────────────────
// Vale para os dois times: a vantagem é de quem monta a equipe pensando nele.
// Todo modificador favorece um grupo e prejudica outro; o texto com os números
// (`example`) sai das próprias regras, para nunca divergir do combate.

export type ModifierStat = "force" | "agility" | "instinct" | "vitality" | "charisma";

export type ModifierRule = {
  // Quem é afetado (todas as condições informadas precisam bater)
  types?: string[];
  roles?: CombatRole[];
  topStat?: ModifierStat; // maior atributo do mascote
  maxTotal?: number; // soma dos 5 atributos
  minTotal?: number;
  // Variação em % por atributo. HIGHEST/LOWEST = maior/menor atributo de cada mascote.
  stats: Partial<Record<ModifierStat | "HIGHEST" | "LOWEST", number>>;
};

export type WeeklyModifier = {
  id: string;
  name: string;
  description: string;
  example: string;
  rules: ModifierRule[];
};

export const STAT_LABEL: Record<ModifierStat | "HIGHEST" | "LOWEST", string> = {
  force: "Força", agility: "Agilidade", instinct: "Instinto", vitality: "Vitalidade", charisma: "Carisma",
  HIGHEST: "maior atributo", LOWEST: "menor atributo",
};

const joinPt = (items: string[]) => new Intl.ListFormat("pt-BR").format(items);

export function modifierRuleText(rule: ModifierRule): { who: string; effect: string } {
  const who = [
    rule.types && `Tipo ${joinPt(rule.types.map(getTypeLabelPt))}`,
    rule.roles && joinPt(rule.roles.map(getCombatRoleLabel)),
    rule.topStat && `Maior atributo ${STAT_LABEL[rule.topStat]}`,
    rule.maxTotal && `Soma dos atributos até ${rule.maxTotal}`,
    rule.minTotal && `Soma dos atributos de ${rule.minTotal} ou mais`,
  ].filter(Boolean).join(", ") || "Todos";
  const effect = joinPt(Object.entries(rule.stats).map(([stat, pct]) => `${pct > 0 ? "+" : "−"}${Math.abs(pct)}% ${STAT_LABEL[stat as ModifierStat]}`));
  return { who, effect };
}

// Calibrado com os times reais de nível 100 (atributo principal entre 115 e 130):
// numa luta parelha, levar 3 favorecidos sobe a chance de vitória para perto de 70%.
const MODIFIERS: Omit<WeeklyModifier, "example">[] = [
  // Por status
  { id: "SEMANA_LIGEIROS", name: "Semana dos Ligeiros", description: "Os velozes disparam na frente e os pesados ficam para trás.", rules: [{ topStat: "agility", stats: { agility: 20 } }, { topStat: "vitality", stats: { agility: -12 } }] },
  { id: "SEMANA_FORTOES", name: "Semana dos Fortões", description: "Dia de bater forte: quem vive de Força faz estrago.", rules: [{ topStat: "force", stats: { force: 20 } }, { topStat: "agility", stats: { vitality: -12 } }] },
  { id: "SEMANA_RESISTENTES", name: "Semana dos Resistentes", description: "Quem aguenta pancada aguenta ainda mais, e os golpes perdem peso.", rules: [{ topStat: "vitality", stats: { vitality: 20 } }, { topStat: "force", stats: { force: -12 } }] },
  { id: "SEMANA_INSTINTO", name: "Semana do Instinto", description: "Quem luta com a cabeça enxerga cada brecha.", rules: [{ topStat: "instinct", stats: { instinct: 30, agility: 12 } }, { topStat: "force", stats: { agility: -12 } }] },
  { id: "SEMANA_CARISMA", name: "Semana do Carisma", description: "A torcida empurra os carismáticos.", rules: [{ topStat: "charisma", stats: { charisma: 30, vitality: 15 } }, { topStat: "instinct", stats: { vitality: -12 } }] },
  { id: "EQUILIBRIO_FORCADO", name: "Equilíbrio Forçado", description: "Os extremos se aproximam: mascotes equilibrados saem ganhando dos especializados.", rules: [{ stats: { HIGHEST: -20, LOWEST: 50 } }] },
  { id: "PEQUENOS_GIGANTES", name: "Pequenos Gigantes", description: "Mascotes com menos atributos lutam de igual para igual com as estrelas.", rules: [{ maxTotal: 480, stats: { force: 10, agility: 10, instinct: 10, vitality: 10, charisma: 10 } }, { minTotal: 540, stats: { force: -6, agility: -6, vitality: -6 } }] },
  { id: "DUELO_LIMPO", name: "Duelo Limpo", description: "Combate de frente: quem parte para cima leva vantagem sobre quem protege e cura.", rules: [{ roles: ["ATTACKER", "DUELIST", "FLANK"], stats: { force: 20 } }, { roles: ["HEALER", "PROVOKER", "GUARDIAN"], stats: { vitality: -12 } }] },
  // Por tipo/elemento
  { id: "CHUVA_ENERGIZADA", name: "Chuva Energizada", description: "A tempestade carrega os raios e apaga as chamas.", rules: [{ types: ["water", "electric"], stats: { agility: 15, force: 10 } }, { types: ["fire"], stats: { force: -15 } }] },
  { id: "TERRENO_ROCHOSO", name: "Terreno Rochoso", description: "As pedras protegem quem nasceu nelas e atrapalham quem voa.", rules: [{ types: ["rock", "ground"], stats: { vitality: 15, force: 5 } }, { types: ["flying", "bug"], stats: { agility: -12 } }] },
  { id: "SEMANA_FLAMEJANTE", name: "Semana Flamejante", description: "O calor alimenta o fogo e os dragões, e derrete o gelo.", rules: [{ types: ["fire", "dragon"], stats: { force: 20 } }, { types: ["ice", "grass"], stats: { vitality: -12 } }] },
  { id: "JARDIM_VIVO", name: "Jardim Vivo", description: "O jardim fortalece seus guardiões e segura os tremores.", rules: [{ types: ["grass", "bug", "fairy"], stats: { vitality: 14, charisma: 15 } }, { types: ["ground", "rock"], stats: { force: -12 } }] },
  { id: "CEU_ABERTO", name: "Céu Aberto", description: "Sem nuvens, o céu é de quem tem asas.", rules: [{ types: ["flying"], stats: { agility: 15, force: 10 } }, { types: ["fighting", "ground"], stats: { agility: -12 } }] },
  { id: "NEVOA_PSIQUICA", name: "Névoa Psíquica", description: "A névoa afia a mente e pesa nos punhos.", rules: [{ types: ["psychic", "ghost"], stats: { instinct: 25, force: 16 } }, { types: ["fighting", "dark"], stats: { force: -12 } }] },
  { id: "CAMPO_METALICO", name: "Campo Metálico", description: "O metal endurece e a magia perde o brilho.", rules: [{ types: ["steel"], stats: { vitality: 20 } }, { types: ["fairy", "ice"], stats: { vitality: -12 } }] },
  { id: "NOITE_SOMBRIA", name: "Noite Sombria", description: "No escuro, as sombras atacam com mais força e mais rápido.", rules: [{ types: ["dark", "ghost"], stats: { force: 14, agility: 10 } }, { types: ["psychic", "normal"], stats: { vitality: -12 } }] },
  { id: "MARE_ALTA", name: "Maré Alta", description: "A maré subiu, cobriu as pedras e apagou o fogo.", rules: [{ types: ["water", "ice"], stats: { vitality: 13, force: 6 } }, { types: ["fire", "rock"], stats: { vitality: -12 } }] },
  { id: "VENTANIA_SELVAGEM", name: "Ventania Selvagem", description: "O vendaval acelera quem voa e quem solta faísca.", rules: [{ types: ["flying", "electric"], stats: { agility: 20 } }, { types: ["bug", "grass", "fairy"], stats: { agility: -12 } }] },
];

export const WEEKLY_MODIFIERS: WeeklyModifier[] = MODIFIERS.map((mod) => ({
  ...mod,
  example: mod.rules.map((rule) => { const { who, effect } = modifierRuleText(rule); return `${who}: ${effect}.`; }).join(" "),
}));

// ── Itens de Liga ──────────────────────────────────────────────────────────

export type LeagueItemDef = {
  type: string;
  name: string;
  description: string;
  price: number;
  effectType: "POSITIVE" | "NEGATIVE";
  targetType: "SELF" | "OPPONENT";
  effectCode: string;
  effect: string; // o que o item faz de fato no combate (applyItems/modifierEffect)
};

export const LEAGUE_ITEMS: LeagueItemDef[] = [
  // Positivos (aplicam ao próprio time)
  { type: "LEAGUE_CAPTAIN_BAND", name: "Faixa de Capitão", description: "O mascote no slot 1 recebe +4% em Força, Agilidade, Instinto, Carisma e Vitalidade neste combate.", price: 800, effectType: "POSITIVE", targetType: "SELF", effectCode: "CAPTAIN_BAND", effect: "+4% em todos os atributos do mascote do slot 1" },
  { type: "LEAGUE_FORMATION_WHISTLE", name: "Apito de Formação", description: "O time recebe +5% de iniciativa no primeiro turno.", price: 500, effectType: "POSITIVE", targetType: "SELF", effectCode: "FORMATION_WHISTLE", effect: "+5% Agilidade no time todo" },
  { type: "LEAGUE_BENCH_SHIELD", name: "Escudo de Banco", description: "Mascotes nos slots 5 e 6 recebem -6% de dano recebido neste combate.", price: 600, effectType: "POSITIVE", targetType: "SELF", effectCode: "BENCH_SHIELD", effect: "+6% Vitalidade nos slots 5 e 6" },
  { type: "LEAGUE_CHEER_FLAG", name: "Bandeira da Torcida", description: "Mascotes com Carisma como atributo principal recebem +5% nos efeitos de suporte.", price: 700, effectType: "POSITIVE", targetType: "SELF", effectCode: "CHEER_FLAG", effect: "+5% Carisma em quem tem Carisma como maior atributo" },
  { type: "LEAGUE_ENGUICA_STRATEGY", name: "Estratégia do Enguiça", description: "Reduz em 20% o impacto de penalidades causadas pelo modificador semanal sobre o próprio time.", price: 1200, effectType: "POSITIVE", targetType: "SELF", effectCode: "ENGUICA_STRATEGY", effect: "Penalidades do modificador do dia 20% menores no seu time" },
  { type: "LEAGUE_ANALYSIS_LANTERN", name: "Lanterna de Análise", description: "Mascotes que usam Instinto recebem +5% de eficiência em efeitos de Oportunista, Batedor e Sabotador.", price: 900, effectType: "POSITIVE", targetType: "SELF", effectCode: "ANALYSIS_LANTERN", effect: "+5% Instinto em Oportunista, Batedor e Sabotador" },
  { type: "LEAGUE_ROUND_BOOTS", name: "Botas de Rodada", description: "Mascotes com Agilidade alta recebem +5% de iniciativa e +3% de esquiva neste combate.", price: 800, effectType: "POSITIVE", targetType: "SELF", effectCode: "ROUND_BOOTS", effect: "+5% Agilidade em quem tem 25 ou mais" },
  { type: "LEAGUE_LOCKER_TONIC", name: "Tônico de Vestiário", description: "O time recupera 5% da vida máxima de cada mascote no início do combate.", price: 1000, effectType: "POSITIVE", targetType: "SELF", effectCode: "LOCKER_TONIC", effect: "+5% de vida no time todo" },
  // Negativos (aplicam ao adversário)
  { type: "LEAGUE_CONFUSION_SPRAY", name: "Spray de Confusão", description: "O adversário sofre -5% de iniciativa no primeiro turno.", price: 400, effectType: "NEGATIVE", targetType: "OPPONENT", effectCode: "CONFUSION_SPRAY", effect: "−5% Agilidade no time rival" },
  { type: "LEAGUE_WRONG_SIGN", name: "Placa de Caminho Errado", description: "O mascote do slot 1 adversário tem 8% de chance de escolher um alvo sub-ótimo no primeiro turno.", price: 600, effectType: "NEGATIVE", targetType: "OPPONENT", effectCode: "WRONG_SIGN", effect: "−8% Instinto no mascote rival do slot 1" },
  { type: "LEAGUE_ANNOYING_WHISTLE", name: "Apito Irritante", description: "Efeitos de Carisma do adversário têm -5% de eficiência neste combate.", price: 500, effectType: "NEGATIVE", targetType: "OPPONENT", effectCode: "ANNOYING_WHISTLE", effect: "−5% Carisma em Encorajador, Cuidador e Provocador rivais" },
  { type: "LEAGUE_FIELD_SAND", name: "Areia no Campo", description: "O adversário recebe -5% de Agilidade no primeiro turno.", price: 400, effectType: "NEGATIVE", targetType: "OPPONENT", effectCode: "FIELD_SAND", effect: "−5% Agilidade no time rival" },
  { type: "LEAGUE_EVIL_EYE", name: "Olho Gordo do Miauvadão", description: "O adversário recebe -5% em rolagens positivas especiais neste combate.", price: 700, effectType: "NEGATIVE", targetType: "OPPONENT", effectCode: "EVIL_EYE", effect: "−5% Instinto no time rival" },
  { type: "LEAGUE_CROWD_NOISE", name: "Barulho da Arquibancada", description: "O adversário recebe -4% de precisão nas ações do primeiro turno.", price: 500, effectType: "NEGATIVE", targetType: "OPPONENT", effectCode: "CROWD_NOISE", effect: "−4% Agilidade e Instinto no time rival" },
  { type: "LEAGUE_EMBARRASSING_TAPE", name: "Fita Embaraçosa", description: "Um mascote aleatório do adversário recebe -6% de Agilidade no início do combate.", price: 600, effectType: "NEGATIVE", targetType: "OPPONENT", effectCode: "EMBARRASSING_TAPE", effect: "−6% Agilidade em um mascote rival sorteado" },
  { type: "LEAGUE_PROVOCATION_TICKET", name: "Bilhete de Provocação", description: "O mascote adversário com maior Força recebe +4% de dano causado, mas também +6% de dano recebido.", price: 800, effectType: "NEGATIVE", targetType: "OPPONENT", effectCode: "PROVOCATION_TICKET", effect: "Rival com mais Força: +4% Força e −6% Vitalidade" },
];

// ── Efeito do modificador num mascote ──────────────────────────────────────

const MODIFIER_STATS = ["force", "agility", "instinct", "vitality", "charisma"] as const;

/** % por atributo que o modificador do dia dá a um mascote (vazio = não é afetado). `items`: a Estratégia do Enguiça reduz as penalidades em 20%. */
export function modifierEffect(
  m: Record<ModifierStat, number> & { combatRole: CombatRole; types: string[]; pokemonId: number },
  mod: WeeklyModifier | null,
  items: LeagueItemDef[] = [],
): Partial<Record<ModifierStat, number>> {
  const out: Partial<Record<ModifierStat, number>> = {};
  const types = m.types?.length ? m.types : getPokemonTypes(m.pokemonId);
  const top = MODIFIER_STATS.reduce((best, s) => (m[s] > m[best] ? s : best));
  const low = MODIFIER_STATS.reduce((best, s) => (m[s] < m[best] ? s : best));
  const total = MODIFIER_STATS.reduce((sum, s) => sum + m[s], 0);
  const penalty = items.some((i) => i.effectCode === "ENGUICA_STRATEGY") ? 0.8 : 1;
  // `rules` ausente: modificador por tipo gravado no formato antigo (último dia: 01/01/2027).
  const old = mod as unknown as { affectedTypes?: string[]; affectedStats?: ModifierStat[]; bonusPct?: number } | null;
  const legacy: ModifierRule[] = old?.affectedTypes && old.affectedStats
    ? [{ types: old.affectedTypes, stats: Object.fromEntries(old.affectedStats.map((s) => [s, old.bonusPct ?? 0])) }] : [];
  for (const rule of mod?.rules ?? legacy) {
    if (rule.types && !rule.types.some((t) => types.includes(t))) continue;
    if (rule.roles && !rule.roles.includes(m.combatRole)) continue;
    if (rule.topStat && rule.topStat !== top) continue;
    if (rule.maxTotal && total > rule.maxTotal) continue;
    if (rule.minTotal && total < rule.minTotal) continue;
    for (const [key, pct] of Object.entries(rule.stats)) {
      const stat = key === "HIGHEST" ? top : key === "LOWEST" ? low : key as ModifierStat;
      out[stat] = (out[stat] ?? 0) + (pct < 0 ? pct * penalty : pct);
    }
  }
  return out;
}

// ── Horários ────────────────────────────────────────────────────────────────

export const BATTLE_TIMES_BRT = ["20:00", "20:10", "20:20"];
export const LEAGUE_DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"];

// ── Pontuação ───────────────────────────────────────────────────────────────

export const POINTS = {
  WIN: 3,
  DRAW: 1,
  LOSS: 0,
  WIN_WO: 3,
  LOSS_WO: 0,
  BYE: 3,
};
