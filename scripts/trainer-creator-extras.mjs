// Peças desenhadas para a Liga (não vêm do pacote). Coordenadas do quadro 32x32, personagem parado;
// o gerador acompanha a cabeça nos outros quadros e poses. Cada arte é [x, y, linhas].
// left = olhando para a esquerda; right, quando existe, também é desenhada olhando para a esquerda e depois espelhada.
// k contorno · 1/2/3 sombra, meio e luz da cor escolhida (4 = brilho, só cabelo) · demais letras são cores fixas.
export const INK = {
  k: "#000000", w: "#f8f8f8", s: "#c0c4d8", g: "#7d8191", G: "#4d5060", y: "#f8d850", Y: "#b88820", p: "#f0a0b8", a: "#c03840", A: "#801c30",
  b: "#5878d0", v: "#58a858", V: "#2c6838", n: "#7a4a2c", N: "#4a2a1c", t: "#e0b078",
};
// Olhos usam as cores do próprio corpo, para acompanhar o tom de pele e a cor escolhida.
export const SKIN_INK = { k: "#000000", b: "#e5ab84", c: "#b17d5f", m: "#6a4141", e: "#3b5c40", d: "#e8e8f8" };
export const HAIR_INK = { k: "#000000", 1: "#312222", 2: "#503038", 3: "#885838", 4: "#b08058" };

export const x = (row, times) => Array(times).fill(row);

/** Volume arredondado feito de bolas, com luz vinda de cima; `cut` abre o espaço do rosto. */
export function puff(balls, cut = () => false) {
  const inside = (px, py) => !cut(px, py) && balls.some(([cx, cy, r]) => (px - cx) ** 2 + (py - cy) ** 2 <= r * r + 0.5);
  const rows = [];
  for (let py = 0; py < 32; py++) {
    let row = "";
    for (let px = 0; px < 32; px++) {
      if (!inside(px, py)) { row += "."; continue; }
      const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !balls.some(([cx, cy, r]) => (px + dx - cx) ** 2 + (py + dy - cy) ** 2 <= r * r + 0.5));
      const [cx, cy, r] = balls.reduce((a, b) => ((px - b[0]) ** 2 + (py - b[1]) ** 2) / b[2] ** 2 < ((px - a[0]) ** 2 + (py - a[1]) ** 2) / a[2] ** 2 ? b : a);
      const light = (px - cx + (py - cy) * 1.4) / r;
      row += edge ? "k" : light < -0.9 ? "4" : light < 0.55 ? "3" : "2";
    }
    rows.push(row);
  }
  return [0, 0, rows];
}

const tail = ["..kk..", ".k33k.", "k3443k", "k3433k", "k3333k", "k3332k", ".k332k", ".k32k.", "..k2k.", "...k.."];
export const pair = (rows, gap) => rows.map((row) => row + ".".repeat(gap) + [...row].reverse().join(""));
export const braid = [".kk.", "k34k", "k33k", "k22k", "k34k", "k33k", "k22k", "k33k", "k22k", ".kk."];

// from = cabelo do pacote usado como base (null = cabeça raspada).
export const BASIC_HAIRS = [
  { style: "9", label: "Maria-chiquinha", group: "f", from: "6", front: [2, 13, pair(tail, 15)], left: [16, 13, tail], back: [2, 13, pair(tail, 15)] },
  { style: "10", label: "Dois coques", group: "f", from: "6", front: [7, 4, pair([".kkk.", "k343k", "k4333k".slice(0, 5) + "", "k332k", ".k2k."], 7)], left: [15, 4, [".kkk.", "k343k", "k433k", "k332k", ".k2k."]] },
  { style: "11", label: "Coque alto", group: "f", from: "2", front: [12, 2, ["..kkk..", ".k343k.", "k34333k", "k33332k", ".k222k."]], left: [14, 2, ["..kkk..", ".k343k.", "k34333k", "k33332k", ".k222k."]] },
  { style: "15", label: "Longo liso", group: "f", from: "7", front: [5, 17, [...x("k332.............233k", 4), ...x("k32...............23k", 3), ".kk...............kk."]], left: [14, 17, [...x("k3343332k", 3), ...x("k3433332k", 3), ".k333322k", "..kkkkkk."]],
    back: [6, 17, [...x("k33343333334333332k".slice(0, 18) + "k", 4), ...x("k33433333333433322k", 3), ".k22k222k222k222kk.", "..kk.kkk.kkk.kkk..."]] },
  { style: "16", label: "Rabo alto", group: "f", from: "2", front: [12, 3, ["..kkk..", ".k343k.", "k34333k", "k32k23k", ".kkkkk."]], left: [19, 5, ["...kkkk..", "..k3443k.", ".k343333k", ".k333333k", ".kkk3333k", "...k3333k", "...k3332k", "...k3332k", "...k332k.", "..k332k..", "..k32k...", "..k2k....", "...k....."]],
    back: [12, 3, ["..kkk..", ".k343k.", "k34333k", ...x("k34333k", 7), ...x("k33332k", 3), ".k332k.", ".k32k..", "..k2k..", "...k..."]] },
  { style: "18", label: "Franja no olho", group: "f", from: "3", front: [9, 13, ["3433333", "3333332", "k343332", "k33332k", "k3332k.", "k332k..", ".k2k...", "..k...."]], left: [9, 14, ["34333", "k3332", "k332k", "k32k.", ".kk.."]], right: null, back: null },
  { style: "19", label: "Duas tranças", group: "f", from: "6", front: [4, 17, pair(braid, 15)], left: [16, 17, braid], back: [7, 18, pair(braid, 9)] },
  { style: "20", label: "Dreads", group: "f", from: "6", front: [4, 15, pair([".k31", "k331", ...x("k313", 2), ...x("k213", 4), "k2k2", ".k.k"], 15)], left: [14, 16, [...x("313231323k", 3), ...x("312131213k", 4), "k2k1k2k1k.", ".k.k.k.k.."]], back: [7, 15, [...x("k3132313431323132k".slice(0, 16) + "k", 5), ...x("k2131213121312131k".slice(0, 16) + "k", 4), ".k2k1k2k1k2k1k2k.", "..k.k.k.k.k.k.k.."]] },
  { style: "21", label: "Rabo lateral", group: "f", from: "2", front: [23, 13, tail.map((r) => [...r].reverse().join(""))], left: [16, 13, tail], right: null, back: [2, 13, tail] },
  { style: "22", label: "Coque baixo", group: "f", from: "4", front: null, left: [21, 13, ["..kkk.", ".k343k", "k34333k", "k33332k", ".k332k", "..kkk."]], back: [12, 14, ["..kkk..", ".k343k.", "k34333k", "k33332k", ".k322k.", "..kkk.."]] },
  { style: "23", label: "Raspado", group: "m", from: null, front: [8, 8, ["....2222222....", "..22222222222..", ".2222222222222.", ".2222222222222.", ".22222222222222".slice(0, 14) + ".", "222.........222", "22...........22"]],
    left: [9, 8, ["....2222......", "..22222222....", ".2222222222...", ".22222222222..", "..22222222222.", "....222222222.", ".....22222222.", "......2222222.", ".......222222.", "........2222.."]],
    back: [8, 8, ["....2222222....", "..22222222222..", ...x(".2222222222222.", 3), ...x("222222222222222", 3), ".2222222222222.", "..22222222222.."]] },
];

// Formato dos olhos: front cobre x 11-19; left cobre x 10-13.
export const EYES = [
  { style: "closed", front: [11, 18, ["ccccccccc", "ckkbbbkkc"]], left: [10, 18, ["bccc", "bkkc"]] },
  { style: "happy", front: [11, 18, ["ckkccckkc", "kcckbkcck"]], left: [10, 18, ["bkkc", "kcck"]] },
  { style: "angry", front: [11, 17, ["kkccccckk", "cdkccckdc", "cdkbbbkdc"]], left: [10, 17, ["bbkk", "bkdc", "bkdc"]] },
  { style: "big", front: [11, 17, ["ckkccckkc", "cdecccedc", "cekbbbkec", "ccbbbbbcc"]], left: [10, 17, ["bkkc", "bedc", "bkec"]] },
  { style: "bright", front: [11, 18, ["cedcccdec", "ceebbbeec"]], left: [10, 18, ["bdec", "beec"]] },
  { style: "sleepy", front: [11, 18, ["ckkccckkc", "cdebbbedc"]], left: [10, 18, ["bkkc", "bedc"]] },
  { style: "wink", front: [11, 18, ["cdecccccc", "cdkbbbkkc"]], left: [10, 18, ["bccc", "bkkc"]], right: [10, 18, ["bedc", "bkdc"]] },
  { style: "dots", front: [11, 18, ["cckccckcc", "cckbbbkcc"]], left: [10, 18, ["bkcc", "bkcc"]] },
];

export const EXTRAS = [
  // ---- cabeça
  { slot: "hat", style: "party", color: "magenta", front: [10, 2, [".....w.....", "....www....", "....k3k....", "....k2k....", "...k3y1k...", "...k221k...", "..k33221k..", "..k2y221k..", ".k3322y11k.", ".kkkkkkkkk."]] },
  { slot: "hat", style: "santa", color: "red", front: [6, 3, [".......kkkkkk......", ".....kk333322kk....", "....k3332222222k...", "...k333222222211k..", "..k3332222222211k..", "..k32222222222111k.", ".k3222222222211kwwk", ".kwwwwwwwwwwwwwkwsk", "kwwwwwwwwwwwwwwskk.", "kwsswwsswwsswwssk..", ".kkkkkkkkkkkkkkk..."]] },
  { slot: "hat", style: "wizard", color: "purple", front: [4, 2, ["............kkk........", "..........kk32k........", ".........k3322k........", ".........k3221k........", "........k32y21k........", "........k322211k.......", ".......k3222y211k......", "......k322222221k......", ".....kyyyyyyyyyyyk.....", "..kkk3222222222211kkk..", ".k3322222222222222111k.", "..kkkkkkkkkkkkkkkkkkk.."]] },
  { slot: "hat", style: "top-hat", color: "black", front: [6, 2, ["....kkkkkkkkkkk....", "...k33222222211k...", ...x("...k32222222211k...", 4), "...kaaaaaaaaaaak...", "...kaaaaaaaaaaak...", ".kkk32222222211kkk.", "k33222222222222111k", ".kkkkkkkkkkkkkkkkk."]] },
  { slot: "hat", style: "halo", color: "yellow", front: [8, 2, ["...333333333...", ".332.......233.", ".122.......221.", "...112222211..."]] },
  { slot: "hat", style: "bunny", color: "white", front: [8, 2, ["..kk.......kk..", ".k33k.....k33k.", ...x(".k3pk.....kp3k.", 4), ".k32k.....k23k.", "..k22k...k22k.."]], back: [8, 2, ["..kk.......kk..", ".k33k.....k33k.", ...x(".k32k.....k23k.", 4), ".k22k.....k22k.", "..k11k...k11k.."]], left: [12, 2, ["..kk.kk..", ".k33k33k.", ...x(".k3pk32k.", 4), ".k32k22k.", "..k22k1k."]] },
  { slot: "hat", style: "headphones", color: "red", front: [5, 6, ["......kkkkkkkkk......", "....kk333333322kk....", "...k33kkkkkkkkk22k...", ...x("..k3k...........k2k..", 4), ".kk2kk.........kk1kk.", "k3322k.........k2211k", ...x("k3221k.........k2211k", 2), ".kkkk...........kkkk."]], left: [12, 6, ["...kkk..", ...x("..k32k..", 6), ".kkkkkk.", "k332221k", "k32kk21k", "k322211k", ".kkkkkk."]] },
  { slot: "hat", style: "chef", color: "white", front: [6, 2, ["....kkkk.kkkk......", "..kk3333k3333kkk...", ".k33333333333332k..", ".k33333333333322k..", ".k33323332333222k..", "..k233323332322k...", "...k2323232321k....", "...k3333333322k....", "...k3333333322k....", "...kkkkkkkkkkkk...."].map((r) => r)] },
  { slot: "hat", style: "cowboy", color: "brown", front: [3, 4, ["........kkk...kkk........", ".......k332kkk322k.......", ".......k3332332221k......", "......k33322222221k......", "......k33222222221k......", ".kk...kNNNNNNNNNNNk...kk.", "k33kkkk32222222221kkkk21k", "k3333333222222222222221k.", ".kk22222222222222211kkk..", "...kkkkkkkkkkkkkkkkk....."]] },
  { slot: "hat", style: "pirate", color: "black", front: [4, 4, ["........kkkkkkk........", "......kk3332222kk......", "....kk333wwww2222kk....", "...k3333wkwwkw22222k...", "..k33332wwwwww222221k..", ".k3333222wkkw22222211k.", "k33322222wwww222222111k", "kyyyyyyyyyyyyyyyyyyyyyk", ".kkkkkkkkkkkkkkkkkkkkk."]], back: [4, 4, ["........kkkkkkk........", "......kk3332222kk......", "....kk33332222222kk....", "...k333322222222222k...", "..k33332222222222221k..", ".k3333222222222222211k.", "k33322222222222222 2111k".replace(" ", "").slice(0, 22) + "k", "kyyyyyyyyyyyyyyyyyyyyyk", ".kkkkkkkkkkkkkkkkkkkkk."]] },
  { slot: "hat", style: "viking", color: "grey", front: [3, 3, [".kk...................kk.", "kwwk.................kwwk", "kwwk....kkkkkkkkk....kwwk", "kwswk.kk333y32222kk.kwswk", ".kwswkk3333y322222kkwswk.", "..kwsk33333y3222222kswk..", "...kkk33333y3222222kkk...", ".....kyyyyyyyyyyyyyk.....", ".....kYYYYYYYYYYYYYk.....", "......kkkkkkkkkkkkk......"]], left: [8, 3, ["......kk.........", ".....kwwk........", ".....kwwkkkk.....", "...kkkwswk22kk...", "..k333kwswk222k..", ".k33333kksk2222k.", ".k3333333kk2222k.", ".kyyyyyyyyyyyyyk.", ".kYYYYYYYYYYYYYk.", "..kkkkkkkkkkkkk.."]] },
  { slot: "hat", style: "graduation", color: "black", front: [4, 3, ["..........kkk..........", "......kkkk333kkkk......", "..kkkk33333333322kkkk..", "k33333333333322222222yk", "..kkkk33322222222kkkkyk", "......kkkk222kkkk...kyk", "......k3322222211k..kyk", "......k3222222211k.kyyk", "......k3222222211k.kyyk", ".......kkkkkkkkkk...kk."]] },
  { slot: "hat", style: "propeller", color: "red", front: [6, 3, ["..kkkkk.....kkkkk..", ".kbbbbbkkykkaaaaak.", "..kkkkk.kyk.kkkkk..", "......kkkkkkk......", "....kk33yyybbkk....", "...k3333yyybbbbk...", "..k33333yyybbbbbk..", "..k3333yyyyybbbbk..", ".kVvvvvvvvvvvvvvVk.", "..kkkkkkkkkkkkkkk.."]] },
  { slot: "hat", style: "sombrero", color: "beige", front: [2, 3, ["..........kkkkkkk..........", ".........k3332221k.........", ".........k3322221k.........", "........k333222211k........", "........kavayavavak........", ".kkk....kvaayaavavk....kkk.", "k33kkkkkk333222221kkkkkk21k", "kaavvyyaavvyyaavvyyaavvyyak", ".kk33333222222222222211kkk.", "...kkkkkkkkkkkkkkkkkkkkk..."]] },
  { slot: "hat", style: "frog", color: "green", front: [6, 3, ["..kkkk.......kkkk..", ".kwwwwk.....kwwwwk.", ".kwkkwk.....kwkkwk.", ".kwkkwkkkkkkkwkkwk.", ".k3ww33333333 3ww2k.".replace(" ", ""), "k33333333333333322k", "k33333333333333322k", "k33kkkkkkkkkkkkk22k", "k3222222222222 2221k".replace(" ", ""), "k32k...........k21k", "k32k...........k21k", ".kk.............kk."]], back: [6, 3, ["..kkkk.......kkkk..", ".k3333k.....k3332k.", ".k3333k.....k3332k.", ".k3333kkkkkkk3332k.", ".k333333333333332k.", ...x("k33333333333333322k", 6), "k33333333333332222k", ".k222222222222222k.", "..kkkkkkkkkkkkkkk.."]], left: [8, 3, ["....kkkk.........", "...kwwwwk........", "...kkkwwk........", "...kkkwwkkkkk....", "...k3ww333332k...", "..k33333333332k..", ".k333333333332k..", ".kkkk333333332 2k.".replace(" ", ""), ".k3222333333322k.", "......k33333322k.", "......k33333322k.", ".......k333322k..", "........kkkkkk..."]] },
  { slot: "hat", style: "electric-ears", color: "yellow", front: [6, 2, [".kk.............kk.", "kGGk...........kGGk", "kGGGk.........kGGGk", ".k33k.........k32k.", ".k333k.......k332k.", "..k332k.....k3322k.".slice(0, 18) + ".", "...k322k...k322k...", "....k22k...k22k...."]], left: [11, 2, ["......kkk.", ".kkk.kGGk.", ".kGGkGGGk.", ".kGGGk32k.", "..k33k32k.", "..k33222k.", "...k3222k.", "....k22k.."]] },
  { slot: "hat", style: "antennae", color: "green", front: [9, 2, [".kkk.....kkk.", "k333k...k322k", "k332k...k322k", ".kkk.....kkk.", "..k.......k..", "...k.....k...", "...k.....k..."]] },
  { slot: "hat", style: "unicorn", color: "pink", front: [12, 1, ["...k...", "..k3k..", "..k3k..", "..k2k..", ".k332k.", ".k222k.", ".k332k.", ".kkkkk."]], left: [9, 2, ["k......", "kkk....", ".k3kk..", "..k32k.", "..k332k", "...k22k", "....kk."]], back: null },
  { slot: "hat", style: "sprout", color: "green", front: [10, 2, [".kkk...kkk.", "k333k.k322k", "k3332k3222k", ".k222k222k.", "..kkk2kkk..", "....k1k....", "....k1k...."]] },
  { slot: "hat", style: "big-bow", color: "pink", front: [6, 2, [".kkk...........kkk.", "k333kk.......kk322k", "k33333kkkkkkk32222k", "k333222k333k222221k", "k332222k322k222211k", "k3222kkkkkkkkk2211k", ".kkkk.........kkkk."]], left: [12, 3, ["..kkk..kk.", ".k333kk22k", ".k3322k22k", ".k3222k21k", "..kkkk.kk."]] },
  { slot: "hat", style: "laurel", color: "green", front: [6, 9, [".k3k...........k2k.", "k332k.........k322k", ".k22kk.......kk21k.", "k33k3k.kkkkk.k2k21k", ".k2k22k33322k22k1k.", "..kkkkkkkkkkkkkkk.."]] },
  { slot: "hat", style: "turban", color: "white", front: [6, 4, ["......kkkkkkk......", "....kk3332222kk....", "...k333322222 22k...".replace(" ", ""), "..k33322aa22222 1k..".replace(" ", ""), ".k33222kaak222211k.", ".k3223332233332 21k.".replace(" ", ""), "k322333222223332 21k".replace(" ", ""), "k33322222222222 111k".replace(" ", ""), ".kkkkkkkkkkkkkkkkk."]] },
  { slot: "hat", style: "knight", color: "grey", front: [6, 3, [".........aa........", "........kaAk.......", "......kkkaAkkk.....", "....kk33333222kk...", "...k3333333 2222k...".replace(" ", ""), "..k33333333222222k.", "..k33333333222222k.", "..kkkkkkkkkkkkkkkk.", "..k33333333222222k.", "..k3k............2k".slice(0, 4) + "...........k2k.", "..k33k.........k22k".slice(0, 19), "...kk...........kk."]] },
  { slot: "hat", style: "bucket", color: "beige", front: [5, 5, ["......kkkkkkkkk......", "....kk333333222kk....", "...k33333333222 22k...".replace(" ", ""), "...k3333333322222k...", "...k2222222222221k...", "..k333333332222222k..", ".k33333333322222222k.", "k3333333332222222211k", ".kkkkkkkkkkkkkkkkkkk."]] },
  { slot: "hat", style: "backwards-cap", color: "red", front: [7, 6, ["....kkkkkkkkk....", "..kk333333322kk..", ".k3333333332222k.", ".k3333333333222k.", "k333333333332222k", "k332222222222211k", "k22k.........k11k", ".kk...........kk."]], left: [9, 6, ["....kkkkkk......", "..kk333332kk....", ".k33333333322k..", ".k33333333332k..", "k333333333332 2k.".replace(" ", ""), "k222222222222 2kkk".replace(" ", ""), ".kkkkkkkk33333321k".slice(0, 18), ".........kkkkkkkk."]], back: [7, 6, ["....kkkkkkkkk....", "..kk333333322kk..", ".k3333333332222k.", ...x("k333333333332222k", 4), "k222222222222222k", "k333333333333322k", ".k3333333333332k.", "..kkkkkkkkkkkkk.."]] },
  // ---- rosto (olhos em x 12-13 e 17-18, y 18-19; de lado, x 11-12)
  { slot: "face", style: "sunglasses", color: "black", front: [9, 18, [".kkkkkkkkkkk.", ".k322kkk322k.", "..k21k.k21k.."]], left: [9, 18, ["kkkkkkkkk", "k32k.....", ".kk......"]], back: null },
  { slot: "face", style: "eyepatch", color: "black",
    front: [9, 14, ["............kk", "..........kk..", "........kk....", "..kkkkkk......", "kkk32k........", "..k22k........", "...kk........."]],
    left: [9, 14, [".........kkkk", ".....kkkk....", "..kkk........", "kk..........."]],
    right: [9, 14, [".........kkkk", "......kkk....", "....kk.......", ".kkkk........", ".k32k........", ".k22k........", "..kk........."]],
    back: [8, 14, ["kk.............", "..kkk..........", ".....kkkkk.....", "..........kkkkk"]] },
  { slot: "face", style: "mask", color: "white", front: [10, 20, ["k333333322k", ".k33222221k", "..kkkkkkk.."]], left: [9, 20, ["k3322kkkk", "k322k....", ".kkk....."]], back: null },
  { slot: "face", style: "round-glasses", color: "yellow", front: [10, 17, [".333...222.", "3...333...2", "3...3.2...2", ".222...111."]], left: [9, 17, [".333....", "3...3332", "3...2...", ".222...."]], back: null },
  { slot: "face", style: "heart-glasses", color: "pink", front: [10, 17, ["k3k3k.k2k2k", "k3332k3222k", ".k32k.k21k.", "..kk...kk.."]], left: [9, 17, ["k3k3k....", "k3332kkkk", ".k22k....", "..kk....."]], back: null },
  { slot: "face", style: "monocle", color: "yellow", front: [15, 17, [".333.", "3...2", "3...2", ".222.", "....1", "....1", "...1."]], left: [9, 17, [".333.", "3...2", "3...2", ".222.", "....1", "....1"]], right: null, back: null },
  { slot: "face", style: "mustache", color: "brown", front: [11, 20, ["...2.2...", "k2332332k", ".k2k.k2k."]], left: [8, 20, ["..22k", "k332k", ".kk.."]], back: null },
  { slot: "face", style: "beard", color: "brown", front: [9, 19, ["2...........2", "k22.22222.22k", ".k222...222k.", ".k322222221k.", "..k3222221k..", "...kkkkkkk..."]], left: [8, 19, ["........2.", "..222..22.", ".k2..2222k", ".k322222k.", "..k3221k..", "...kkkk..."]], back: null },
  { slot: "face", style: "blush", color: "pink", front: [10, 20, ["33.......33"]], left: [12, 20, ["33"]], back: null },
  { slot: "face", style: "freckles", color: "brown", front: [10, 19, ["2.........2", ".2.2...2.2."]], left: [11, 20, ["2.2", ".2."]], back: null },
  { slot: "face", style: "scar", color: "wine", front: [17, 16, ["..3", ".3.", "...", "...", "3..", "3.."]], left: [11, 16, [".3", ".3", "..", "..", "3.", "3."]], right: null, back: null },
  { slot: "face", style: "bandage", color: "beige", front: [13, 20, ["33233"]], left: [9, 20, ["323"]], back: null },
  { slot: "face", style: "clown-nose", color: "red", front: [14, 19, ["k3k", "332", "k2k"]], left: [7, 18, [".kk", "k32", "k22", ".kk"]], back: null },
  { slot: "face", style: "ninja", color: "navy", front: [9, 19, ["k...........k", "k33333333322k", ".k333332222k.", ".k332222221k.", "..kkkkkkkkk.."]], left: [8, 19, [".........k2", "k333333322k", ".k33332222k", ".k322222kk.", "..kkkkkk..."]], back: [8, 18, ["k2222k22k22222k".slice(0, 15), ".kkkkk22kkkkkk.", "......k1k......", ".....k1.k1....."]] },
  { slot: "face", style: "war-paint", color: "red", front: [10, 20, ["333.....333", ".22.....22."]], left: [11, 20, ["333", ".22"]], back: null },
  { slot: "face", style: "tears", color: "light-blue", front: [12, 20, ["3.....3", "3.....2", "2.....2"]], left: [11, 20, ["3", "3", "2"]], back: null },
  // ---- costas (behind = fica atrás do corpo e do cabelo de frente, e atrás do corpo de lado)
  { slot: "bag", style: "cape", color: "red", behind: true, front: [8, 24, [...x("k1111111111111k", 3), "k1211121112111k", ".kkkkkkkkkkkkk."]], left: [14, 21, ["kkkk....", "k322k...", "k3322k..", "k33222k.", "k332221k", "k332221k", "k322211k", ".kkkkkk."]], back: [8, 21, ["..kkkkkkkkkkk..", ".k33333333222k.", "k3332333323222k", ...x("k3323332332221k", 3), "k2323223222121k", ".kkkkkkkkkkkkk."]] },
  { slot: "bag", style: "angel-wings", color: "white", behind: true, front: [1, 15, pair(["..kk......", ".k33k.....", "k3333kk...", "k333333kk.", "k333333333", ".k33333333", ".k22333333", "..kk222233", "....kkk222", ".......kkk"], 9)], left: [16, 15, ["......kk..", "....kk33k.", "...k3333k.", ".kk33333k.", "k3333333k.", "k333333k..", "k33322k...", "k222kk....", ".kkk......"]], back: [1, 15, pair(["..kk......", ".k33k.....", "k3333kk...", "k333333kk.", "k33333333k", ".k3333333k", ".k2233333k", "..kk22223k", "....kkk22k", ".......kk."], 9)] },
  { slot: "bag", style: "dragon-wings", color: "purple", behind: true, front: [0, 13, pair(["k.........", "kk........", "k3kk......", "k333kk....", ".k3333kk..", ".k232333kk", "..k232333k", "..kk2k2333", "...k.k2k22", "......k.kk"], 11)], left: [16, 13, [".........k", ".......kkk", ".....kk33k", "...kk333k.", ".kk33332k.", "k333232k..", "k33k2kk...", "k2k.k.....", ".k........"]], back: [0, 13, pair(["k.........", "kk........", "k3kk......", "k333kk....", ".k3333kk..", ".k232333kk", "..k232333k", "..kk2k233k", "...k.k2k2k", "......k.k."], 11)] },
  { slot: "bag", style: "fairy-wings", color: "light-blue", behind: true, front: [1, 14, pair([".kkk......", "k333kk....", "k3w333kk..", "k33w3333k.", ".k333w333k", "..kk333333", "...k322222", "..k3222222", "..k222kkkk", "...kkk...."], 9)], left: [16, 14, ["......kkk.", "....kk333k", "..kk33w33k", ".k333w33k.", "k333333k..", "k22222k...", "k2222k....", ".kkkk....."]], back: [1, 14, pair([".kkk......", "k333kk....", "k3w333kk..", "k33w3333k.", ".k333w333k", "..kk33333k", "...k32222k", "..k322222k", "..k222kkk.", "...kkk...."], 9)] },
  { slot: "bag", style: "shell", color: "brown", behind: true, front: null, left: [15, 20, [".kkkk..", "kw332k.", "kw3332k", "kw3322k", "kw3222k", "kw222k.", ".kkkk.."]], back: [9, 20, ["...kkkkkkk...", ".kk3332322kk.", "k33323332322k", "kw32222222 2wk".replace(" ", ""), "kw33233323 2wk".replace(" ", ""), "k33222222221k", ".kk2232221kk.", "...kkkkkkk..."]] },
  { slot: "bag", style: "ball-pack", color: "red", behind: true, front: null, left: [15, 20, [".kkkk..", "k3332k.", "k33322k", "kkkkwwk", "kwwwwsk", "kwwwsk.", ".kkkk.."]], back: [10, 19, ["...kkkkk...", ".kk33322kk.", "k333333222k", "k333kkk222k", "kkkkkwkkkkk", "kwwwkkkwwsk", "kwwwwwwwssk", ".kkwwwsskk.", "...kkkkk..."]] },
  { slot: "bag", style: "sword", color: "blue", front: [21, 13, ["..kk", ".kyk", "kYk.", "kk.."]], behind: true, left: [16, 14, ["....kk", "...kyk", "kk.kYk", ".kkkk.", ".k3kk.", ".k32k.", ".k32k.", ".k32k.", ".k32k.", ".k21k.", "..kk.."]], back: [7, 14, ["kk...............", "kyk..............", ".kYk.kk..........", "..kYkk...........", "..kkkk...........", ".kk.k3k..........", ".....k32k........", "......k32k.......", ".......k32k......", "........k32k.....", ".........k32k....", "..........k21k...", "...........kkk..."]] },
  { slot: "bag", style: "guitar", color: "orange", behind: true, front: [21, 12, ["..kk", ".kNk", ".kNk", "kNk.", "kNk."]], left: [15, 14, ["..kk..", "..kNk.", "..kNk.", "..kNk.", ".kkkk.", "k332k.", "k3322k", "k3322k", "k3222k", "k222k.", ".kkk.."]], back: [8, 13, ["kkk............", "kNNk...........", ".kNNk..........", "..kNNk.........", "...kNNk........", "....kNNkkk.....", ".....k3333kk...", "....k33GG322k..", "....k33GG3222k.", ".....k333322 2k.".replace(" ", ""), ".....kk322222k.", ".......k2222k..", "........kkkk..."]] },
  { slot: "bag", style: "fox-tail", color: "orange", behind: true, front: [22, 20, ["..kk..", ".kwwk.", ".kw3k.", "k333k.", "k332k.", "k32k..", ".kk..."]], left: [17, 18, [".....kkk..", "....kwwwk.", "....kwwwwk", "....k33w3k", "...k33333k", ".kk33332k.", "k333322k..", "k2222kk...", ".kkkk....."]], back: [12, 18, ["...kkk....", "..kwwwk...", "..kwwwwk..", "..k3w33k..", "..k3333k..", "..k3333k..", "..k3332k..", "...k322k..", "...k22k...", "....kk...."]] },
  { slot: "bag", style: "jetpack", color: "grey", behind: true, front: null, left: [15, 20, [".kkkk", "k3322k", "k3322k", "k3322k", "k3222k", ".kkkk.", ".kyyk.", "..ak.."]], back: [10, 19, [".kkk...kkk.", "k332k.k322k", "k332kkk322k", "k332k3k322k", "k332k2k322k", "k322kkk221k", "k222k.k221k", ".kkk...kkk.", ".kyk...kyk.", "..a.....a.."]] },
];

// Estampas aplicadas ao tecido de uma peça do pacote. (x, y) contam a partir do canto do tecido em cada quadro;
// devolve uma cor fixa, "dark" (sombra da própria cor) ou nada para manter.
const W = "#f8f8f8";
export const striped = (_, y) => (y % 2 ? W : null);
const pinstripe = (px) => (px % 2 ? null : "dark");
const twoTone = (_, y, __, h) => (y >= h / 2 ? W : null);
const split = (px, _, w) => (px >= w / 2 ? W : null);
export const plaid = (px, y) => (px % 3 === 0 || y % 3 === 0 ? "dark" : null);
const camo = (px, y) => ((px * 7 + y * 5 + ((px >> 1) * (y + 3))) % 5 < 2 ? "dark" : null);
export const dots = (px, y) => (px % 3 === 1 && y % 2 === 1 ? W : null);
const festive = (px, y) => (y % 3 === 1 ? (px % 2 ? W : "#38804c") : null);
export const PATTERNS = [
  ["top", "t-shirt", "t-shirt-striped", striped], ["top", "t-shirt", "t-shirt-two-tone", twoTone], ["top", "t-shirt", "t-shirt-split", split], ["top", "t-shirt", "t-shirt-camo", camo], ["top", "t-shirt", "t-shirt-dots", dots],
  ["top", "tank-top", "tank-top-striped", striped], ["top", "tank-top", "tank-top-two-tone", twoTone],
  ["top", "hoodie", "hoodie-striped", striped], ["top", "hoodie", "hoodie-camo", camo], ["top", "hoodie", "hoodie-two-tone", twoTone],
  ["top", "turtleneck-f", "sweater-striped", striped], ["top", "turtleneck-f", "sweater-festive", festive],
  ["top", "collared-shirt", "shirt-plaid", plaid], ["top", "collared-shirt", "shirt-dots", dots], ["top", "collared-shirt", "shirt-pinstripe", pinstripe],
  ["top", "trenchcoat", "trenchcoat-plaid", plaid], ["top", "trenchcoat", "trenchcoat-camo", camo],
  ["bottom", "jeans", "jeans-two-tone", twoTone], ["bottom", "jeans", "jeans-camo", camo], ["bottom", "jeans", "jeans-striped", pinstripe], ["bottom", "jeans", "jeans-plaid", plaid],
  ["bottom", "shorts", "shorts-striped", striped], ["bottom", "shorts", "shorts-camo", camo], ["bottom", "shorts", "shorts-split", split],
  ["bottom", "long-skirt", "long-skirt-plaid", plaid], ["bottom", "long-skirt", "long-skirt-striped", striped], ["bottom", "long-skirt", "long-skirt-dots", dots],
  ["bottom", "capris", "capris-plaid", plaid],
];
// Duas peças do pacote, uma sobre a outra: [slot, nome, peça de baixo, cor dela, peça de cima].
export const COMBOS = [
  ["top", "tee-over-turtleneck", "turtleneck-f", "white", "t-shirt"], ["top", "tee-over-shirt", "collared-shirt", "white", "t-shirt"],
  ["top", "tank-over-tee", "t-shirt", "white", "tank-top"], ["top", "tank-over-turtleneck", "turtleneck-f", "beige", "tank-top"],
];
