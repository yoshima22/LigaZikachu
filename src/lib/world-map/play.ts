// O que o jogador pode pedir ao servidor. As lutas são calculadas aqui, e não por quem pede: o navegador só diz quem entra.
import { HUNT, ITEMS, KEYS, NPC_BY_ID } from "./content";
import { ROLES, fight, lineupProblem, quizFor, skirmish, type Fight, type Fighter, type Skirmish } from "./battle";
import { act, canFight, fail, hpOf, rosterOf, teamOf, tripStatus, type Action, type Context, type Mascot, type Outcome, type Save } from "./game";
import { SAMPLES } from "./samples";

/** Os dois jeitos de jogar. A diferença é quem pode entrar no time. */
export const VARIANTS = {
  padrao: { name: "Padrão", text: "Você captura no caminho os seus mascotes da Temporada 2.", storage: "mapa-kanto-v1", allows: (mascot: Mascot) => mascot.season === 2 },
  estendido: { name: "Estendido", text: "Você captura no caminho os seus mascotes de qualquer temporada.", storage: "mapa-kanto-estendido-v1", allows: () => true },
} satisfies Record<string, { name: string; text: string; storage: string; allows: (mascot: Mascot) => boolean }>;
export type VariantId = keyof typeof VARIANTS;
export const isVariant = (id: unknown): id is VariantId => typeof id === "string" && Object.hasOwn(VARIANTS, id);
const FULL_TEAM = 6;
/** Quem pode aparecer nas buscas. Quem ainda não tem um time inteiro para o modo testa com os mascotes de exemplo. */
export const poolOf = (owned: Mascot[], variant: VariantId) => { const own = owned.filter(VARIANTS[variant].allows); return own.length >= FULL_TEAM ? own : [...own, ...SAMPLES]; };

export type Move = Exclude<Action, { type: "battle" | "skirmish" }>
  | { type: "fight"; npc: string; picks: string[]; answer: number | null }
  | { type: "attack"; picks: string[]; turns: number };
export type Played = Outcome & { fight?: Fight; skirmish?: Skirmish };

/** Barra o que não existe antes de chegar às regras: o pedido vem de fora. */
function check(move: Move) {
  const item = (id: unknown) => { if (typeof id !== "string" || !Object.hasOwn(ITEMS, id)) fail("Item desconhecido."); };
  if ("item" in move) item(move.item);
  if ("key" in move && !Object.hasOwn(KEYS, move.key)) fail("Item desconhecido.");
  if (move.type === "trade") for (const side of [move.give, move.get]) Object.keys(side.items).forEach(item);
  if (move.type === "role" && !ROLES.some((role) => role.id === move.role)) fail("Postura desconhecida.");
  if (move.type === "team" && !(Array.isArray(move.ids) && move.ids.every((id) => typeof id === "string"))) fail("Time inválido.");
}
const lineup = (save: Save, mascots: Mascot[], ids: string[]): Fighter[] => {
  const team = teamOf(save, mascots);
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids)].map((id) => { const mascot = team.find((item) => item.id === id) ?? fail("Só luta quem está no time."); return { ...mascot, hp: hpOf(save, id), status: save.status[id], role: save.roles[id] ?? mascot.role }; });
};

export function play(start: Save, move: Move, context: Context): Played {
  check(move);
  // Quem já chegou, chegou: vale antes de qualquer outra ação.
  const landed = move.type !== "settle" && start.trip && tripStatus(start.trip, context.now).arrived ? act(start, { type: "settle" }, context) : null;
  const save = landed?.save ?? start, mascots = rosterOf(save, context.mascots), note = (text?: string) => [landed?.note, text].filter(Boolean).join(" ") || undefined;
  if (move.type === "fight") {
    const npc = NPC_BY_ID.get(move.npc);
    if (!npc || !canFight(save, npc.id, context.now)) return fail("Este desafio não está disponível.");
    const picks = lineup(save, mascots, move.picks), problem = lineupProblem(npc, picks), quiz = quizFor(npc, save);
    if (problem) fail(problem);
    const result = fight(npc, picks, quiz !== null && move.answer !== quiz.answer, save.boost?.kind === "charm" ? save.boost.type : null);
    const outcome = act(save, { type: "battle", npc: npc.id, won: result.won, completed: result.completed, hp: result.hp, status: result.status }, context);
    return { ...outcome, note: note(outcome.note), fight: result };
  }
  if (move.type === "attack") {
    const { wild } = save, target = wild && context.mascots.find((mascot) => mascot.id === wild.id), picks = lineup(save, mascots, move.picks);
    if (!wild || !target) return fail("Este mascote não está mais disponível.");
    if (!picks.length || picks.length > HUNT.maxPicks || picks.some((mascot) => mascot.hp <= 0)) fail("Escolha quem vai lutar.");
    if (!Number.isInteger(move.turns) || move.turns < 1 || move.turns > HUNT.maxTurns) fail("Número de turnos inválido.");
    const result = skirmish({ ...target, hp: wild.hp, status: wild.status }, picks, move.turns);
    const outcome = act(save, { type: "skirmish", turns: result.rounds, hp: result.hp, status: result.status, wildHp: result.wildHp, wildStatus: result.wildStatus }, context);
    return { ...outcome, note: note(outcome.note), skirmish: result };
  }
  if ((move as Action).type === "battle" || (move as Action).type === "skirmish") fail("Pedido inválido.");
  const outcome = act(save, move, context) ?? fail("Pedido inválido.");
  return { ...outcome, note: note(outcome.note) };
}
