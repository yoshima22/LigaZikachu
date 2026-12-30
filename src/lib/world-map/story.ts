// Conversas, missões e o Livro de Aventura: quem sabe o quê, o que falta em cada missão e o que cada morador diz.
import { AMULET, CRAFTS, ITEMS, MATERIALS, RARE_STOCK, REGIONS, REGION_IDS, specialtyOf, type ItemId, type RegionId } from "./content";
import type { Spot } from "./kit";
import { elementsAt } from "./life";
import { MAPS, isRevealed, nameOf, regionOf } from "./map";
import { FINDS, FIND_BY_ID, QUESTS, QUEST_BY_ID, type Find, type Quest, type Who } from "./quests";
import { SPOTS } from "./spots";
import { badgesIn, type Save } from "./game";

// ---------- pessoas
export const whoIs = (spot: Pick<Spot, "place" | "owner" | "name">): Who => `${spot.place}/${spot.owner ?? spot.name}`;
export const PEOPLE = new Map<Who, Spot>([...SPOTS].reverse().map((spot) => [whoIs(spot), spot])); // repetidos (atendentes) ficam com o primeiro
export const personName = (who: Who) => who.split("/")[1], homeOf = (who: Who) => who.split("/")[0];

// ---------- missões
export type QuestState = "hidden" | "offer" | "open" | "ready" | "done";
const seen = (save: Save, place: string) => isRevealed(place, badgesIn(save, regionOf(place)));
/** Todos os lugares por onde a missão passa. Ela só aparece quando nenhum está na névoa. */
export const questPlaces = (quest: Quest) => [...new Set([homeOf(quest.giver), ...quest.finds.flatMap((find) => [find.place, ...find.clues.map((clue) => homeOf(clue.who))])])];
export const hasFind = (save: Save, id: string) => save.finds.includes(id);
export type Need = { key: string; label: string; have: number; need: number; find?: Find; item?: ItemId; mat?: string };
export const needsOf = (save: Save, quest: Quest): Need[] => [
  ...quest.finds.map((find) => ({ key: find.id, label: find.name, have: Number(hasFind(save, find.id)), need: 1, find })),
  ...(Object.entries(quest.goods ?? {}) as [ItemId, number][]).map(([item, need]) => ({ key: item, label: ITEMS[item].name, have: Math.min(need, save.bag[item] ?? 0), need, item })),
  ...Object.entries(quest.mats ?? {}).map(([mat, need]) => ({ key: mat, label: MATERIALS[mat], have: Math.min(need, save.mats[mat] ?? 0), need, mat })),
];
export function questState(save: Save, quest: Quest): QuestState {
  const mine = save.quests[quest.id];
  if (mine) return mine.ending !== undefined ? "done" : needsOf(save, quest).every((item) => item.have >= item.need) ? "ready" : "open";
  const born = !quest.after || save.quests[quest.after[0]]?.ending === quest.after[1];
  return born && questPlaces(quest).every((place) => seen(save, place)) ? "offer" : "hidden";
}
export const questsFrom = (who: Who) => QUESTS.filter((quest) => quest.giver === who);
/** O sinal sobre a cabeça de alguém: "!" tem pedido, "?" pode receber a entrega ou guarda um item que você procura. */
export function signOf(save: Save, who: Who): "!" | "?" | null {
  const states = questsFrom(who).map((quest) => questState(save, quest));
  if (states.includes("ready")) return "?";
  if (states.includes("offer")) return "!";
  return FINDS.some((find) => find.from === who && !hasFind(save, find.id) && questState(save, QUEST_BY_ID.get(find.quest)!) === "open") ? "?" : null;
}
export const signAt = (save: Save, place: string) => { const signs = [...PEOPLE.keys()].filter((who) => homeOf(who) === place).map((who) => signOf(save, who)); return signs.includes("?") ? "?" : signs.includes("!") ? "!" : null; };

/** Itens de missão que ainda dá para conseguir num lugar, de um jeito, os de missões aceitas primeiro. */
export const findsAt = (save: Save, place: string, how: Find["how"]) => {
  const states = FINDS.filter((find) => find.place === place && find.how === how && !hasFind(save, find.id)).map((find) => ({ find, state: questState(save, QUEST_BY_ID.get(find.quest)!) }));
  return [...states.filter((item) => item.state === "open"), ...states.filter((item) => item.state === "offer")].map((item) => item.find);
};
/** Já se sabe onde está? Sem ninguém para contar, quem pediu já diz. */
export const isKnown = (save: Save, find: Find) => !find.clues.length || hasFind(save, find.id) || save.clues.includes(find.id);
export const whereText = (find: Find) => (find.how === "chao" ? `Vasculhe o chão em ${nameOf(find.place)}` : find.how === "loja" ? `À venda em ${nameOf(find.place)}, ${find.price} moedas` : `Está com ${personName(find.from!)}, em ${nameOf(find.place)}`);

/** O que uma pessoa sabe sobre itens que ainda faltam ao jogador. */
export const cluesFrom = (save: Save, who: Who) => FINDS.flatMap((find) => (hasFind(save, find.id) || ["hidden", "done"].includes(questState(save, QUEST_BY_ID.get(find.quest)!)) ? [] : find.clues.filter((clue) => clue.who === who).map((clue) => ({ find, line: clue.line }))));

// ---------- dicas de quem não tem pista própria
const DAY = 86_400_000;
export const dayOf = (now: number) => Math.floor((now - 3 * 3_600_000) / DAY); // dia de Brasília
const hash = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
/** Uma dica por pessoa e por dia: primeiro o que o jogador procura, depois quem precisa de ajuda, depois o que há de único por perto. */
export function tipOf(save: Save, who: Who, now: number): string {
  const region = regionOf(homeOf(who)), near = (place: string) => regionOf(place) === region && seen(save, place), pick = <T,>(list: T[]) => list[(hash(who) + dayOf(now)) % list.length];
  const lost = QUESTS.filter((quest) => questState(save, quest) === "open").flatMap((quest) => quest.finds).filter((find) => !isKnown(save, find)).map((find) => find.clues[0].who === who ? null : `Está atrás de “${find.name}”? Quem sabe disso é ${personName(find.clues[0].who)}, em ${nameOf(homeOf(find.clues[0].who))}.`).filter((line) => line !== null);
  if (lost.length) return pick(lost);
  const asking = QUESTS.filter((quest) => near(homeOf(quest.giver)) && quest.giver !== who && questState(save, quest) === "offer").map((quest) => `${personName(quest.giver)}, em ${nameOf(homeOf(quest.giver))}, anda precisando de uma mão. Passe lá.`);
  const { place, items } = merchantAt(region, now);
  const local = [
    ...Object.keys(REGIONS[region].places).filter(near).flatMap((city) => { const item = specialtyOf(city); return item ? [`Já provou a sorte com ${ITEMS[item].name}? Só vende em ${nameOf(city)}, uma por dia.`] : []; }),
    ...MAPS[region].nodes.filter((node) => node.type !== "city" && near(node.id) && elementsAt(node.id).length).map((node) => `Quem vasculha ${node.name} costuma achar ${MATERIALS[elementsAt(node.id)[0]]}.`),
    ...[...new Set([...CRAFTS.map((craft) => craft.who), AMULET.who])].filter((maker) => near(homeOf(maker))).map((maker) => `${personName(maker)}, em ${nameOf(homeOf(maker))}, transforma materiais em coisa boa.`),
    ...(near(place) ? [`O mercador viajante está em ${nameOf(place)} esta semana. Trouxe ${ITEMS[items[0]].name}.`] : []),
  ];
  return pick(asking.length && hash(who) % 3 ? asking : local.length ? local : asking.length ? asking : ["Volte sempre!"]);
}

// ---------- mercador viajante
/** Troca de cidade toda segunda-feira (Brasília) e leva uma raridade e duas especialidades de fora da região. */
export function merchantAt(region: RegionId, now: number): { place: string; items: ItemId[]; until: number } {
  const week = Math.floor((dayOf(now) - 4) / 7), cities = REGIONS[region].gyms.map((gym) => gym.place), away = (Object.keys(ITEMS) as ItemId[]).filter((id) => ITEMS[id].city && regionOf(ITEMS[id].city!) !== region);
  const turn = week * 5 + REGION_IDS.indexOf(region), at = (list: unknown[], step: number) => (turn * step) % list.length;
  return { place: cities[at(cities, 3)], items: [RARE_STOCK[at(RARE_STOCK, 1)], away[at(away, 1)], away[(at(away, 1) + 7) % away.length]], until: ((week + 1) * 7 + 4) * DAY + 3 * 3_600_000 };
}
export const merchantHere = (place: string, now: number) => { const found = merchantAt(regionOf(place), now); return found.place === place ? found : null; };
/** Tem limite de uma por dia, e já levou hoje? */
export const soldOut = (save: Save, item: ItemId, now: number) => Boolean(ITEMS[item].city) && item in save.daily && dayOf(save.daily[item]) === dayOf(now);

// ---------- selos
export type Area = { name: string; places: string[] };
export const areasOf = (region: RegionId): Area[] => {
  const { zones } = REGIONS[region], late = new Set(zones.flatMap((zone) => zone.places));
  return [{ name: "Primeiros passos", places: MAPS[region].nodes.map((node) => node.id).filter((id) => !late.has(id)) }, ...zones];
};
export const areaOf = (place: string) => areasOf(regionOf(place)).find((area) => area.places.includes(place))!;

/** Paga `n` materiais com os elementos aceitos, gastando primeiro o que há de sobra. Null se não der. */
export function payMaterials(mats: Record<string, number>, types: string[], n: number): Record<string, number> | null {
  const left = { ...mats };
  for (let i = 0; i < n; i++) {
    const type = [...types].sort((a, b) => (left[b] ?? 0) - (left[a] ?? 0))[0];
    if (!left[type]) return null;
    if (!--left[type]) delete left[type];
  }
  return left;
}
export { FINDS, FIND_BY_ID, QUESTS, QUEST_BY_ID };
