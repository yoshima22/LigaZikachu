// Cabelos desenhados para a Liga. Mesmas regras de trainer-creator-extras.mjs.
// from = cabelo usado como base (do pacote ou daqui, já definido antes; null = cabeça lisa); parts = artes por cima, em ordem.
// group: m masculino, f feminino.
import { BASIC_HAIRS, braid, pair, puff, x } from "./trainer-creator-extras.mjs";
import { arc, draw, MALE_HAIRS } from "./trainer-creator-male-hairs.mjs";

const flip = (rows) => rows.map((row) => [...row].reverse().join(""));
const same = (art) => ({ front: art, left: art, back: art });
const below = (y) => (_, py) => py > y;

// ---- pedaços reaproveitados
const locks = (n) => [5, 17, [...x("k332.............233k", n), ".kk...............kk."]];
const panelBack = (n) => [6, 17, [...x("k33343333334333332k", n), ".k22k222k222k222kk.", "..kk.kkk.kkk.kkk..."]];
const panelLeft = (n) => [14, 17, [...x("k3343332k", n), ".k333322k", "..kkkkkk."]];
const long = (n) => ({ front: locks(n), left: panelLeft(n), back: panelBack(n) });
const bun = [".kkk.", "k343k", "k433k", "k332k", ".k2k."];
const highBun = ["..kkk..", ".k343k.", "k34333k", "k33332k", ".k222k."];
const topBun = { front: [12, 2, highBun], left: [14, 2, highBun] };
const twoBuns = { front: [7, 4, pair(bun, 7)], left: [15, 4, bun] };
const sweep = { front: [9, 10, ["4333333333...", "k43333333333.", ".k33333333333", "..k3333333333", "....k33333333", "......k333332", ".........k322"]], left: [10, 12, ["3333", "k333", ".k33", "..k3"]], back: null };
const fringe = { front: [9, 13, ["3343333343333", "3333343333333", "3332333233323", "2k22k222k22k2"]], left: [9, 13, ["33433", "33333", "33233", "2k22k"]], back: null };
const highTail = ["...kk..", "..k43k.", ".k433k.", "k4333k.", "k3333k.", "k333k..", "k332k..", "k32k...", "k2k....", ".k....."];
const strand = ["k43k", ...x("k33k", 9), "k32k", ".k2k", "..k."];
const tuft = [".kk.", "k43k", "k33k", "k32k", ".kk."];
const crown = [".43k43k43k43k.", "k32k32k32k32kk"];
const wave = (row, n) => Array.from({ length: n }, (_, i) => (i % 4 < 2 ? `${row}.` : `.${row}`));

/** Cacheado: a franja abre no rosto e os cachos descem dos dois lados até a linha `low`. */
function curls(low, { width = 8.6 } = {}) {
  const down = (from) => Array.from({ length: Math.floor((low - from) / 3.4) + 1 }, (_, i) => from + i * 3.4);
  const lock = (cx, from) => down(from).map((cy, i) => [cx + (i % 2 ? 0.7 : -0.3), cy, 2.7 - (cy > low - 2 ? 0.4 : 0)]);
  const mirror = (balls) => balls.map(([cx, cy, r]) => [30 - cx, cy, r]);
  const side = lock(15 - width, 14.5), fringe = "545334335434455", top = [[11, 9.5, 2.6], [15.5, 8.5, 2.6], [20, 9.5, 2.6]];
  return {
    front: draw("front", { curly: true, balls: [...arc("front", -170, -10, 7, 2.6, 0.86), ...top, ...side, ...mirror(side)] },
      (px, py) => (px < 9 || px > 21 ? py <= low + 3 : py <= 10 + Number(fringe[px - 8]))),
    left: draw("left", { curly: true, balls: [...arc("left", -160, 10, 7, 2.6, 0.86), [13, 11, 2.6], [17.5, 11.5, 2.6], ...lock(17.5, 15.5), ...lock(21.8, 13.8)] },
      (px, py) => (px < 15 ? py <= 10 + Number("44455456"[Math.max(0, px - 8)] ?? 6) : py <= low + 3)),
    back: draw("back", { curly: true, balls: [...arc("back", -180, 0, 7, 2.6, 0.86), [12, 11, 2.6], [18, 11, 2.6], ...lock(15, 14.5), ...[15 - width, 11].flatMap((cx, i) => [lock(cx, i ? 16.2 : 14.5), mirror(lock(cx, i ? 16.2 : 14.5))].flat())] }, () => true),
  };
}
const ringlet = [".kkk.", "k443k", "k3332", "k32kk", "k443k", "k332k", ".k2kk", ".k43k", ".k32k", "..kk."].map((r) => r.replace(/2$/, "k"));

const NEW = [
  { style: "14", label: "Cacheado", group: "f", from: null, parts: [curls(18)] },
  { style: "41", label: "Repicado comprido", group: "f", from: "1", parts: [long(4)] },
  { style: "42", label: "Longo com franja de lado", group: "f", from: "15", parts: [sweep] },
  // ---- femininos
  { style: "43", label: "Maria-chiquinha alta", group: "f", from: "6", parts: [{ front: [2, 9, pair(highTail, 13)], left: [18, 9, flip(highTail)], back: [2, 9, pair(highTail, 13)] }] },
  { style: "44", label: "Maria-chiquinha curta", group: "f", from: "2", parts: [{ front: [3, 13, pair(tuft, 17)], left: [18, 13, tuft], back: [3, 13, pair(tuft, 17)] }] },
  { style: "45", label: "Cachos longos", group: "f", from: null, parts: [curls(25)] },
  { style: "46", label: "Ondulado longo", group: "f", from: "7", parts: [{ front: [4, 16, wave("k332.............233k", 9)], left: [14, 16, wave("k3433332k", 9)], back: [5, 16, wave("k33433334333343332k", 10)] }] },
  { style: "47", label: "Rabo baixo", group: "f", from: "2", parts: [{ front: null, left: [20, 18, ["kk...", "k33k.", "k343k", "k343k", ".k33k", ".k32k", "..k2k", "...k."]], back: [13, 19, ["kkkkk", ...x("k343k", 5), "k332k", ".k2k.", "..k.."]] }] },
  { style: "48", label: "Trança de lado", group: "f", from: "7", parts: [{ front: [21, 17, braid], left: [16, 17, braid], right: null, back: [6, 18, braid] }] },
  { style: "49", label: "Coroa de trança", group: "f", from: "8", parts: [same([9, 11, crown])] },
  { style: "50", label: "Princesa", group: "f", from: "7", parts: [long(9)] },
  { style: "51", label: "Chanel reto", group: "f", from: null, parts: [{ front: puff([[15, 14, 9], [9, 17, 4], [21, 17, 4]], (px, py) => (px >= 10 && px <= 20 && py >= 16) || py > 20), left: puff([[16, 14, 9], [18, 17, 5]], (px, py) => (px <= 13 && py >= 16) || py > 20), back: puff([[15, 14, 9], [9, 17, 4], [21, 17, 4], [15, 17, 6]], below(20)) }] },
  { style: "52", label: "Longo com franja reta", group: "f", from: "15", parts: [fringe] },
  { style: "53", label: "Curto com franja reta", group: "f", from: "6", parts: [fringe] },
  { style: "54", label: "Meio coque", group: "f", from: "15", parts: [topBun] },
  { style: "55", label: "Coques com mechas", group: "f", from: "6", parts: [twoBuns, { front: [4, 13, pair(strand, 15)], left: [17, 12, strand], back: [4, 13, pair(strand, 15)] }] },
  { style: "56", label: "Tranças boxeadoras", group: "f", from: "30", parts: [{ front: [5, 17, pair(braid, 13)], left: [17, 17, braid], back: [8, 17, pair(braid, 7)] }] },
  { style: "57", label: "Dois pompons", group: "f", from: "2", parts: [{ front: puff([[5, 9, 4.3], [25, 9, 4.3]]), left: puff([[18, 8, 4.3]]), back: puff([[5, 9, 4.3], [25, 9, 4.3]]) }] },
  { style: "58", label: "Pompom alto", group: "f", from: "2", parts: [{ front: puff([[15, 5, 4.5]]), left: puff([[17, 5, 4.5]]), back: puff([[15, 5, 4.5]]) }] },
  { style: "59", label: "Pixie", group: "f", from: "4", parts: [sweep] },
  { style: "60", label: "Rabos nos ombros", group: "f", from: "3", parts: [{ front: [6, 18, pair([...x("k33k", 5), "k32k", ".kk."], 11)], left: [15, 18, [...x("k33k", 5), "k32k", ".kk."]], back: null }] },
  { style: "61", label: "Cachos em espiral", group: "f", from: "6", parts: [{ front: [3, 15, pair(ringlet, 15)], left: [16, 15, ringlet], back: [3, 15, pair(ringlet, 15)] }] },
  { style: "62", label: "Rabo alto cacheado", group: "f", from: "2", parts: [{
    front: draw("front", { skull: false, curly: true, balls: [[12.5, 5, 2.4], [17.5, 5, 2.4], [15, 3.8, 2.4]] }, (_, py) => py <= 8),
    left: draw("left", { skull: false, curly: true, balls: [[20.5, 6.5, 2.7], [24, 9, 2.8], [25.5, 13, 2.7], [24, 16.8, 2.5], [25, 20, 2]] }, () => true),
    back: draw("back", { skull: false, curly: true, balls: [[15, 6, 2.7], [12.8, 9.5, 2.7], [17.2, 9.5, 2.7], [13, 13.5, 2.7], [17, 13.5, 2.7], [14, 17.5, 2.6], [16.5, 18, 2.4], [15, 21.5, 2.2]] }, () => true) }] },
  { style: "63", label: "Trança única", group: "f", from: "2", parts: [{ front: null, left: [20, 17, braid], back: [13, 17, ["kkkkk", ...braid.slice(1, 9).map((r) => `${r[0]}${r[1]}4${r[2]}${r[3]}`), ".kkk."]] }] },
];

export const HAIRS = [...BASIC_HAIRS, ...MALE_HAIRS, ...NEW];
export const PACK_HAIRS = {
  1: ["Repicado", "m"], 2: ["Curto", "m"], 3: ["Médio", "f"], 4: ["Curtinho", "m"], 5: ["Trança longa", "f"], 6: ["Chanel", "f"], 7: ["Comprido", "f"], 8: ["Rabo de cavalo", "f"],
};
