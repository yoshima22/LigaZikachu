// Roupas montadas para a Liga: tecidos do pacote recoloridos + desenhos próprios por cima, na ordem de `steps`.
// [slot, estilo, tom, opções]: peça do pacote. tom "main" segue a cor escolhida; outro nome é uma cor fixa da paleta.
//   opções: pattern (ver trainer-creator-extras.mjs; "clear" apaga), flare (alarga as últimas n linhas da perna).
// { front, left, back }: desenho preso ao corpo; só andando e correndo (na bicicleta vale a peça do pacote).
import { dots, plaid, striped, x } from "./trainer-creator-extras.mjs";

const W = "#f8f8f8", PINK = "#f0a0b8", YELLOW = "#f8d850";
const cropped = (_, y) => (y >= 2 ? "clear" : null);
const lace = (_, y, __, h) => (y >= h - 1 ? W : null);
const floral = (px, y) => ((px * 2 + y * 3) % 7 === 0 ? PINK : (px * 2 + y * 3) % 7 === 3 ? W : null);
const stars = (px, y) => ((px + y * 2) % 5 === 0 ? YELLOW : null);
const sideStripe = (px, _, w) => (px === 0 || px === w - 1 ? W : null);
const tieDye = (px, y) => [PINK, null, "#a8d8f0", W][(px + y * 2) % 4];
const vertical = (px) => (px % 2 ? W : null);

const same = (front, left, back = front) => ({ front, left, back });
// ---- saias
const flared = same([9, 25, ["..k2333332k..", ".k233333332k.", "k22322322322k"]], [9, 25, ["...k233k..", "..k23333k.", ".k2232232k"]]);
const flaredDots = same([9, 25, ["..k2w333w2k..", ".k23w333w32k.", "k2w22w2w22w2k"]], [9, 25, ["...k2w3k..", "..k3w33wk.", ".k2w23w32k"]]);
const flaredPlaid = same([9, 25, ["..k3131313k..", ".k111111111k.", "k31331313313k"]], [9, 25, ["...k313k..", "..k11111k.", ".k3133133k"]]);
const pleated = same([9, 25, ["..k3131313k..", ".k313131313k.", "k31313131313k"]], [9, 25, ["...k313k..", "..k31313k.", ".k3131313k"]]);
const mini = same([10, 25, [".k2333332k.", "k223232322k"]], [10, 25, [".k2333k.", "k223232k"]]);
const gown = same([9, 25, ["..k2333332k..", ".k233333332k.", ".k233323332k.", "k22332323322k", ".kkkkkkkkkkk."]], [9, 25, ["...k233k..", "..k23333k.", "..k23323k.", ".k2332332k", "..kkkkkkk."]]);
const ballGown = same(
  [7, 24, ["....k2333332k....", "...k233333332k...", "..k22333333322k..", ".k2233332333322k.", "k223332333233322k", ".kkkkkkkkkkkkkkk."]],
  [8, 24, ["....k233k....", "...k23333k...", "..k2233332k..", ".k223323322k.", "k22332332332k", ".kkkkkkkkkkk."]]);
const tutu = same([8, 25, ["..k333333333k..", "k3w33w333w33w3k", ".k2k22k2k22k2k."]], [9, 25, ["..k33333k..", "k3w33w33w3k", ".k2k222k2k."]]);
const ruffles = same([9, 25, ["..k3333333k..", ".k113131311k.", "k33333333333k", "k11313131311k"]], [9, 25, ["...k333k..", "..k11311k.", ".k3333333k", ".k1131311k"]]);
const mermaid = same([10, 25, ["..2333332..", "..2333332..", ".k2333332k.", "k233333332k", ".kkkkkkkkk."]], [10, 25, [".k2332..", ".k2332..", ".k2332k.", "k233332k", ".kkkkkk."]]);
const straight = same([10, 25, [".k2333332k.", ".k2313332k.", ".k2331332k.", ".k2333132k.", "..kkkkkkk.."]], [10, 25, [...x(".k2332k.", 4), "..kkkk.."]], [10, 25, [...x(".k2333332k.", 4), "..kkkkkkk.."]]);
// ---- detalhes no peito e na cintura
const bow = (c) => ({ front: [13, 23, [`${c}${c}k${c}${c}`, `.${c}.${c}.`]], left: [11, 23, [`${c}${c}`]], back: null });
const belt = (c) => same([12, 25, [c.repeat(7)]], [12, 25, [c.repeat(5)]]);
const hem = same([10, 27, ["wwwwwwwwwww"]], [11, 27, ["wwwwwww"]]);
const heart = { front: [14, 23, ["p.p", "ppp", ".p."]], left: [12, 24, ["p"]], back: null };
const apron = { front: [12, 24, [".wwwww.", ".wwwww.", "wwwwwww", "swwwwws"]], left: [11, 25, ["ww", "www", "sww"]], back: [13, 25, ["wwwww", ".w.w."]] };
const sailor = { front: [12, 23, ["1w...w1", ".11a11.", "...a..."]], left: [12, 23, ["111", "a.."]], back: [11, 23, ["111111111", "1wwwwwww1"]] };
const buttons = { front: [15, 23, ["w", "s", "w"]], left: null, back: null };
const frill = { front: [12, 23, ["wwwwwww", ".s.s.s."]], left: [11, 23, ["wwww"]], back: [12, 23, ["wwwwwww"]] };
const shoulders = { front: [11, 23, ["w.w...w.w"]], left: [12, 23, ["w.w"]], back: [11, 23, ["w.w.w.w.w"]] };

const tank = ["top", "tank-top", "main"], tee = ["top", "t-shirt", "main"], long = ["top", "turtleneck-f", "main"];
const skirt = ["bottom", "long-skirt", "main"], jeans = ["bottom", "jeans", "main"], shorts = ["bottom", "shorts", "main"];
const on = ([slot, style, tone], opts) => [slot, style, tone, opts];
const toned = ([slot, style], tone, opts) => [slot, style, tone, opts];
const top = (style, label, color, ...steps) => ({ slot: "top", style, label, color, group: "f", steps });
const bottom = (style, label, color, ...steps) => ({ slot: "bottom", style, label, color, group: "f", steps });

export const CLOTHES = [
  // ---- vestidos (ficam na aba de blusas e cobrem a parte de baixo)
  top("dress-flared", "Vestido rodado", "pink", skirt, flared, tank),
  top("dress-sleeves", "Vestido de manga longa", "wine", skirt, flared, long),
  top("dress-dots", "Vestido de bolinhas", "red", skirt, flaredDots, on(tank, { pattern: dots })),
  top("dress-plaid", "Vestido xadrez", "green", skirt, flaredPlaid, on(tee, { pattern: plaid })),
  top("dress-short", "Vestido curto", "black", skirt, mini, tank),
  top("dress-ruffles", "Vestido de babados", "orange", skirt, ruffles, tank),
  top("dress-long", "Vestido longo", "purple", skirt, gown, tank),
  top("dress-ball", "Vestido de princesa", "blue", skirt, ballGown, tee, belt("y")),
  top("dress-mermaid", "Vestido sereia", "teal", skirt, mermaid, tank),
  top("dress-maid", "Vestido com avental", "black", skirt, flared, tee, apron),
  top("dress-two-tone", "Vestido bicolor", "navy", skirt, flared, toned(tee, "white")),
  top("dress-overall", "Jardineira com saia", "blue", skirt, flared, toned(long, "white"), tank, { front: [13, 23, ["y...y"]], left: null, back: null }),
  top("dress-santa", "Vestido de Natal", "red", skirt, flared, hem, long, shoulders),
  top("dress-kimono", "Quimono", "magenta", skirt, straight, on(long, { pattern: floral }), belt("y")),
  top("dress-ballet", "Roupa de balé", "pink", skirt, tutu, tank),
  // ---- blusas
  top("crop-tank", "Cropped", "orange", on(tank, { pattern: cropped })),
  top("crop-tee", "Cropped de manga", "lilac", on(tee, { pattern: cropped })),
  top("crop-long", "Cropped de manga longa", "red", on(long, { pattern: cropped })),
  top("blouse-bow", "Blusa com laço", "red", toned(long, "white"), bow("3")),
  top("blouse-sailor", "Blusa marinheiro", "navy", toned(tee, "white"), sailor),
  top("blouse-corset", "Espartilho com blusa", "wine", toned(long, "white"), on(tank, { pattern: (px) => (px % 2 ? "dark" : null) })),
  top("blouse-frill", "Blusa de babado", "pink", tee, frill),
  top("blouse-heart", "Camiseta de coração", "black", tee, heart),
  top("blouse-floral", "Blusa floral", "teal", on(tee, { pattern: floral })),
  top("blouse-lace", "Regata de renda", "purple", on(tank, { pattern: lace })),
  top("blouse-tie-dye", "Camiseta tie-dye", "lilac", on(tee, { pattern: tieDye })),
  top("blouse-stars", "Blusa de estrelas", "navy", on(long, { pattern: stars })),
  top("cardigan", "Cardigã", "beige", long, { front: [14, 23, ["www", "www", "www"]], left: [12, 23, ["w", "w"]], back: null }),
  top("blouse-buttons", "Blusa de botões", "green", long, buttons),
  top("blouse-tied", "Blusa amarrada", "orange", on(tee, { pattern: cropped }), { front: [14, 25, ["2k2", "2.2"]], left: null, back: null }),
  // ---- saias
  bottom("skirt-flared", "Saia rodada", "pink", skirt, flared),
  bottom("skirt-pleated", "Saia plissada", "navy", skirt, pleated),
  bottom("skirt-mini", "Minissaia", "red", skirt, mini),
  bottom("skirt-ruffles", "Saia de babados", "lime", skirt, ruffles),
  bottom("skirt-tutu", "Tutu", "lilac", skirt, tutu),
  bottom("skirt-maxi", "Saia até o pé", "purple", skirt, gown),
  bottom("skirt-mermaid", "Saia sereia", "teal", skirt, mermaid),
  bottom("skirt-flared-dots", "Saia rodada de bolinhas", "red", skirt, flaredDots),
  bottom("skirt-flared-plaid", "Saia rodada xadrez", "green", skirt, flaredPlaid),
  bottom("skirt-lace", "Saia com barra branca", "blue", skirt, flared, hem),
  bottom("skirt-leggings", "Minissaia com legging", "magenta", toned(jeans, "black"), mini),
  bottom("skirt-striped-tights", "Minissaia com meia listrada", "purple", toned(jeans, "black", { pattern: striped }), mini),
  // ---- calças e shorts
  bottom("pants-wide", "Pantalona", "beige", on(jeans, { flare: 2 })),
  bottom("pants-flare", "Calça boca de sino", "orange", on(jeans, { flare: 1 })),
  bottom("pants-wide-striped", "Pantalona listrada", "navy", on(jeans, { flare: 2, pattern: vertical })),
  bottom("pants-wide-floral", "Pantalona floral", "teal", on(jeans, { flare: 2, pattern: floral })),
  bottom("pants-high-waist", "Calça cintura alta", "blue", jeans, belt("y")),
  bottom("pants-side-stripe", "Legging com faixa", "black", on(jeans, { pattern: sideStripe })),
  bottom("pants-stars", "Legging de estrelas", "navy", on(jeans, { pattern: stars })),
  bottom("pants-floral", "Calça floral", "pink", on(jeans, { pattern: floral })),
  bottom("pants-tie-dye", "Calça tie-dye", "lilac", on(jeans, { pattern: tieDye })),
  bottom("pants-lace", "Calça com barra de renda", "purple", on(jeans, { pattern: lace })),
  bottom("pants-dots", "Calça de bolinhas", "red", on(jeans, { pattern: dots })),
  bottom("shorts-tights", "Shorts com meia-calça", "red", toned(jeans, "black"), shorts),
  bottom("shorts-striped-tights", "Shorts com meia listrada", "pink", toned(jeans, "black", { pattern: striped }), shorts),
  bottom("shorts-floral", "Shorts floral", "teal", on(shorts, { pattern: floral })),
  bottom("shorts-high-waist", "Shorts cintura alta", "blue", shorts, belt("y")),
  bottom("shorts-lace", "Shorts com barra de renda", "magenta", on(shorts, { pattern: lace })),
  bottom("capris-dots", "Capri de bolinhas", "red", ["bottom", "capris", "main", { pattern: dots }]),
  bottom("capris-floral", "Capri floral", "pink", ["bottom", "capris", "main", { pattern: floral }]),
];

// Grupo das roupas que já existiam; o que não está aqui serve para os dois.
const MALE = { top: ["beach", "classy", "formal", "lord-suit", "school-uniform"], bottom: ["beach", "classy", "formal", "lord-suit", "school-uniform"] };
export const clothesGroup = (slot, style) => (MALE[slot].includes(style) ? "m" : /-f$|skirt|capris/.test(style) ? "f" : "u");
