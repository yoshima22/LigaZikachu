// Dicas de captura: o que fazer agora no mapa e com quem lutar no encontro. Só lê o progresso; quem decide as jogadas é game.ts.
import { ITEMS, PLACES, isBall, type ItemId } from "./content";
import { badgesIn, ballCount, catchChance, destination, hpOf, huntSpots, isCity, looseAt, looseOf, regionNow, teamOf, throwChance, type Mascot, type Save, type Wild } from "./game";
import { MAPS, NODES, isRevealed } from "./map";
import { skirmish, type Fighter } from "./battle";

const BALLS = (Object.keys(ITEMS) as ItemId[]).filter(isBall);
const total = (m: Mascot) => m.force + m.agility + m.charisma + m.instinct + m.vitality;
/** Chance com a Pokébola depois de enfraquecer bem: serve para comparar alvos. */
const ease = (mascot: Mascot, place: string) => catchChance("pokebola", { id: mascot.id, place, hp: 0.25, turns: 0, tries: 0 }, mascot);

export type Target = { mascot: Mascot; places: string[]; chance: number };
/** Mascotes soltos que dá para achar nas áreas já abertas desta região, do mais fácil de capturar ao mais difícil. */
export function targets(save: Save, owned: Mascot[], now: number, most = 6): Target[] {
  const list: Target[] = [];
  for (const mascot of looseOf(save, owned, now).sort((a, b) => ease(b, save.at) - ease(a, save.at))) {
    const places = huntSpots(save, mascot);
    if (places.length) list.push({ mascot, places, chance: ease(mascot, places[0]) });
    if (list.length === most) break;
  }
  return list;
}

export type Step =
  | { kind: "wild"; mascot: Mascot } | { kind: "heal"; place: string } | { kind: "balls"; place: string | null }
  | { kind: "here"; place: string; count: number; arriving: boolean } | { kind: "go"; target: Target } | { kind: "higher" } | { kind: "done" };
/** O próximo passo de quem quer capturar, na ordem em que as coisas travam. */
export function nextStep(save: Save, owned: Mascot[], mascots: Mascot[], now: number): Step {
  const wild = save.wild && owned.find((mascot) => mascot.id === save.wild!.id);
  if (wild) return { kind: "wild", mascot: wild };
  if (!looseOf(save, owned, now).length) return { kind: "done" };
  if (!teamOf(save, mascots).some((mascot) => hpOf(save, mascot.id) > 0)) return { kind: "heal", place: save.lastCenter };
  const at = save.trip ? destination(save.trip) : save.at, from = NODES.get(at)!;
  if (!ballCount(save)) {
    const shops = MAPS[regionNow(save)].nodes.filter(({ id }) => isRevealed(id, badgesIn(save)) && PLACES[id]?.market?.some(isBall));
    return { kind: "balls", place: shops.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0]?.id ?? null };
  }
  const count = isCity(at) ? 0 : looseAt(save, owned, at, now).length;
  if (count) return { kind: "here", place: at, count, arriving: save.trip !== null };
  const [target] = targets(save, owned, now, 1);
  return target ? { kind: "go", target } : { kind: "higher" };
}

/** A melhor bola da mochila contra ele. A Master só entra se for a única: é melhor guardar. */
export function bestBall(save: Save, wild: Wild, mascot: Mascot): { item: ItemId; chance: number } | null {
  const have = BALLS.filter((item) => save.bag[item]), plain = have.filter((item) => item !== "masterbola");
  return (plain.length ? plain : have).map((item) => ({ item, chance: throwChance(save, item, wild, mascot) })).sort((a, b) => b.chance - a.chance || ITEMS[a.item].price - ITEMS[b.item].price)[0] ?? null;
}

export type Forecast = { low: number; high: number; average: number; risk: number; chance: number };
/** Luta de mentira, várias vezes, com o motor de verdade: quanto de vida deve sobrar, o risco de derrotar e a chance da bola depois. */
export function forecast(save: Save, wild: Wild, target: Mascot, picks: Fighter[], turns: number, times = 20): Forecast {
  const foe: Fighter = { ...target, hp: wild.hp, status: wild.status }, ends = Array.from({ length: times }, () => skirmish(foe, picks, turns)), life = ends.map((end) => end.wildHp);
  const chance = ends.reduce((sum, end) => { if (end.wildHp <= 0) return sum; const after: Wild = { ...wild, hp: end.wildHp, status: end.wildStatus, turns: wild.turns + turns }; return sum + (bestBall(save, after, target)?.chance ?? throwChance(save, "pokebola", after, target)); }, 0) / times;
  return { low: Math.min(...life), high: Math.max(...life), average: life.reduce((a, b) => a + b, 0) / times, risk: life.filter((hp) => hp <= 0).length / times, chance };
}
export type Advice = { picks: Fighter[]; turns: number; forecast: Forecast };
/** A escalação que mais ajuda a bola sem chegar perto de derrotar o alvo. `null`: lutar mais não compensa. */
export function advise(save: Save, wild: Wild, target: Mascot, team: Fighter[], maxTurns: number): Advice | null {
  const able = team.filter((mascot) => mascot.hp > 0), strong = [...able].sort((a, b) => total(b) - total(a));
  // ponytail: cada um sozinho, os 2 e os 3 mais fortes; testar todas as combinações pesaria na tela para quase o mesmo conselho.
  const lines = [...able.map((mascot) => [mascot]), ...[2, 3].filter((size) => strong.length >= size).map((size) => strong.slice(0, size))];
  const now = bestBall(save, wild, target)?.chance ?? throwChance(save, "pokebola", wild, target);
  let best: Advice | null = null;
  for (const picks of lines) for (let turns = 1; turns <= maxTurns; turns++) {
    const found = forecast(save, wild, target, picks, turns, 8);
    if (found.low < 0.1) break; // mais turnos só pioram
    if (found.chance > (best?.forecast.chance ?? now + 0.02) + 0.01) best = { picks, turns, forecast: found };
  }
  return best && { ...best, forecast: forecast(save, wild, target, best.picks, best.turns) };
}
