// O que o painel do admin pode mudar no World Mode. O texto e os números do código são o original; o banco guarda só as diferenças.
// `applyContent` troca os valores nos próprios objetos do conteúdo, então o resto do modo não precisa saber que algo mudou.
import { CHALLENGE, GYMS, HUNT, ITEMS, KEYS, NPCS, ORIGIN_EASE, PLACES, PORTS, QUEST_PAY, REGIONS, SEARCH, STAMINA, STAMP_PRIZE } from "./content";
import { NODES, TUNING, nameOf, regionOf } from "./map";
import { QUESTS } from "./quests";
import { INFO, SPOTS } from "./spots";

export type Value = string | number | string[] | Record<string, number>;
export type Overrides = Record<string, Value>;
/** `percent` guarda de 0 a 1; `items` e `keys` são o que está à venda; `weights`, o peso de cada item (0 não aparece). */
export type Kind = "text" | "number" | "percent" | "items" | "keys" | "weights";
export const TABS = { lugares: "Lugares e chances", pessoas: "Falas", missoes: "Missões", itens: "Itens e preços", regras: "Regras gerais" } as const;
export type Tab = keyof typeof TABS;
export type Field = { key: string; tab: Tab; group: string; label: string; kind: Kind; min: number; max: number; original: Value };

export const FIELDS: Field[] = [];
const targets = new Map<string, { box: Record<string, unknown>; prop: string; field: Field }>();
function add(tab: Tab, group: string, key: string, label: string, box: object, prop: string, kind: Kind = "text", min = 0, max = kind === "text" ? 800 : 1) {
  const target = box as Record<string, unknown>, original = target[prop];
  if (original === undefined) return; // só se muda o que existe
  let id = key;
  for (let copy = 2; targets.has(id); copy++) id = `${key}~${copy}`;
  const field: Field = { key: id, tab, group, label, kind, min, max, original: original as Value };
  FIELDS.push(field);
  targets.set(id, { box: target, prop, field });
}
const placeName = (id: string) => `${nameOf(id)} (${REGIONS[regionOf(id)].name})`;

for (const id of NODES.keys()) {
  const group = placeName(id), tuning = TUNING[id];
  if (INFO[id]) { add("lugares", group, `lugar:${id}:lema`, "Lema", INFO[id], "motto"); add("lugares", group, `lugar:${id}:texto`, "Descrição", INFO[id], "text"); }
  if (NODES.get(id)!.type !== "city") {
    add("lugares", group, `lugar:${id}:nivel-min`, "Nível mínimo dos mascotes", tuning, "min", "number", 1, 100);
    add("lugares", group, `lugar:${id}:nivel-max`, "Nível máximo dos mascotes", tuning, "max", "number", 1, 100);
    add("lugares", group, `lugar:${id}:chance`, "Chance de achar um mascote por busca", tuning, "chance", "percent");
  }
  add("lugares", group, `lugar:${id}:moedas`, "Ao vasculhar: chance de achar moedas em vez de item", tuning, "coins", "percent");
  add("lugares", group, `lugar:${id}:itens`, "Ao vasculhar: peso de cada item (maior aparece mais)", tuning, "drops", "weights", 0, 50);
  if (PLACES[id]) { add("lugares", group, `lugar:${id}:mercado`, "À venda no mercado", PLACES[id], "market", "items"); add("lugares", group, `lugar:${id}:chaves`, "Itens-chave à venda", PLACES[id], "keys", "keys"); }
}
for (const spot of SPOTS) {
  const who = spot.owner && spot.owner !== spot.name ? `${spot.owner} (${spot.name})` : spot.name, key = `pessoa:${spot.place}/${spot.name}/${spot.owner ?? ""}`;
  add("pessoas", placeName(spot.place), `${key}:fala`, `${who}: fala`, spot, "line");
  add("pessoas", placeName(spot.place), `${key}:sobre`, `${who}: observação`, spot, "about");
}
for (const npc of [...GYMS, ...NPCS]) {
  const role = GYMS.some((gym) => gym.id === npc.id) ? "líder" : "treinador";
  add("pessoas", placeName(npc.place), `luta:${npc.id}:fala`, `${npc.name} (${role}): desafio`, npc, "intro");
  add("pessoas", placeName(npc.place), `luta:${npc.id}:moedas`, `${npc.name} (${role}): moedas pela vitória`, npc, "coins", "number", 0, 5000);
}
for (const quest of QUESTS) {
  const group = `${quest.title} (${REGIONS[regionOf(quest.giver.split("/")[0])].name})`, key = `missao:${quest.id}`;
  add("missoes", group, `${key}:titulo`, "Título", quest, "title");
  add("missoes", group, `${key}:historia`, "História", quest, "story");
  for (const find of quest.finds) {
    const item = `${key}:${find.id}`, name = find.name;
    add("missoes", group, `${item}:nome`, `${name}: nome`, find, "name");
    add("missoes", group, `${item}:texto`, `${name}: descrição`, find, "text");
    add("missoes", group, `${item}:preco`, `${name}: preço na loja`, find, "price", "number", 1, 5000);
    add("missoes", group, `${item}:pedido`, `${name}: fala de quem guarda`, find, "ask");
    find.clues.forEach((clue, i) => add("missoes", group, `${item}:pista${i}`, `${name}: pista de ${clue.who.split("/")[1]}`, clue, "line"));
    find.replies?.forEach((reply, i) => {
      add("missoes", group, `${item}:opcao${i}`, `${name}: resposta ${i + 1} do jogador`, reply, "label");
      add("missoes", group, `${item}:reacao${i}`, `${name}: reação à resposta ${i + 1}`, reply, "reply");
      if (typeof reply.cost === "number") add("missoes", group, `${item}:custo${i}`, `${name}: custo da resposta ${i + 1}`, reply, "cost", "number", 0, 5000);
    });
  }
  quest.endings.forEach((ending, i) => {
    const end = `${key}:final${i}`, name = `Final ${i + 1}`;
    add("missoes", group, `${end}:escolha`, `${name}: escolha`, ending, "label");
    add("missoes", group, `${end}:resposta`, `${name}: resposta`, ending, "reply");
    add("missoes", group, `${end}:epilogo`, `${name}: epílogo no livro`, ending, "epilogue");
    add("missoes", group, `${end}:moedas`, `${name}: moedas`, ending, "coins", "number", 0, 5000);
  });
}
for (const [kind, list] of [["item", ITEMS], ["chave", KEYS]] as const) for (const [id, item] of Object.entries(list)) {
  add("itens", item.name, `${kind}:${id}:nome`, "Nome", item, "name");
  add("itens", item.name, `${kind}:${id}:texto`, "Descrição", item, "text");
  add("itens", item.name, `${kind}:${id}:preco`, "Preço", item, "price", "number", 1, 20000);
}
const rule = (group: string, key: string, label: string, box: object, prop: string, kind: Kind, min: number, max: number) => add("regras", group, `regra:${key}`, label, box, prop, kind, min, max);
rule("Stamina", "stamina-minutos", "Minutos para recuperar 1 ponto", STAMINA, "minutesPerPoint", "number", 0.1, 120);
rule("Busca de mascotes", "busca-stamina", "Stamina por busca", HUNT, "stamina", "number", 0, 100);
rule("Busca de mascotes", "busca-radar", "Chance extra com o Radar", HUNT, "radar", "percent", 0, 1);
rule("Busca de mascotes", "busca-descanso", "Horas até um mascote derrotado voltar a aparecer", HUNT, "restHours", "number", 0, 720);
for (const [origin, label] of Object.entries({ COMMON: "Comum", RARE: "Raro", SPECIAL: "Especial", LAB: "Laboratório", EVENT: "Evento", CELESTIAL: "Celestial" })) rule("Facilidade de captura por ovo", `captura-${origin}`, `Ovo ${label}`, ORIGIN_EASE, origin, "percent", 0.01, 1);
rule("Vasculhar", "vasculhar-stamina", "Stamina por vez", SEARCH, "stamina", "number", 0, 100);
rule("Vasculhar", "vasculhar-horas", "Horas até poder de novo no mesmo lugar", SEARCH, "hours", "number", 0, 720);
rule("Desafios na estrada", "desafio-chance", "Chance por trecho", CHALLENGE, "chance", "percent", 0, 1);
rule("Desafios na estrada", "desafio-maximo", "Máximo por viagem", CHALLENGE, "most", "number", 0, 20);
rule("Missões e livro", "missao-adiantado", "Moedas adiantadas", QUEST_PAY, "ahead", "number", 0, 5000);
rule("Missões e livro", "missao-gratidao", "Multiplicador do prêmio para quem não cobra", QUEST_PAY, "thanks", "number", 1, 10);
rule("Missões e livro", "selo-moedas", "Moedas por completar uma área do livro", STAMP_PRIZE, "coins", "number", 0, 5000);
for (const port of PORTS) { rule("Ligações entre regiões", `porto-${port.ends.join("-")}-moedas`, `${port.name}: passagem`, port, "coins", "number", 0, 5000); rule("Ligações entre regiões", `porto-${port.ends.join("-")}-minutos`, `${port.name}: minutos de viagem`, port, "minutes", "number", 1, 1440); }

/** O valor limpo, ou null se não servir para o campo. */
export function cleanValue(field: Field, value: unknown): Value | null {
  switch (field.kind) {
    case "text": { const text = typeof value === "string" ? value.trim() : ""; return text && text.length <= field.max ? text : null; }
    case "number": case "percent": return typeof value === "number" && Number.isFinite(value) && value >= field.min && value <= field.max ? value : null;
    case "items": case "keys": { const known = field.kind === "items" ? ITEMS : KEYS; return Array.isArray(value) && value.every((id) => typeof id === "string" && Object.hasOwn(known, id)) ? [...new Set(value as string[])] : null; }
    case "weights": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return null;
      const list = Object.entries(value).filter(([, weight]) => weight !== 0);
      return list.every(([id, weight]) => Object.hasOwn(ITEMS, id) && Number.isInteger(weight) && weight > 0 && weight <= field.max) ? Object.fromEntries(list) as Record<string, number> : null;
    }
  }
}
export const fieldOf = (key: string) => targets.get(key)?.field;
/** Põe o conteúdo como o banco manda. O que não está em `overrides` volta ao original. */
export function applyContent(overrides: Overrides) {
  for (const [key, { box, prop, field }] of targets) box[prop] = (Object.hasOwn(overrides, key) ? cleanValue(field, overrides[key]) : null) ?? field.original;
}
