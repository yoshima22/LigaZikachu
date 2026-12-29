// Cabelos masculinos, no padrão dos sprites de mapa de GBA/DS: rente à cabeça, mechas curtas e grossas,
// faixa de brilho no alto e franja que encosta no rosto com sombra marrom (sem linha preta na testa).
import { x } from "./trainer-creator-extras.mjs";

const SKULL = { front: [15, 14, 8.6, 7.4], left: [16.3, 14, 8.3, 7.4], back: [15, 14.2, 8.6, 7.6] };
const rad = (deg) => (deg * Math.PI) / 180;
const line = (px, py, x1, y1, x2, y2) => (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
const inTri = (t, px, py) => {
  const s = [line(px, py, t[0], t[1], t[2], t[3]), line(px, py, t[2], t[3], t[4], t[5]), line(px, py, t[4], t[5], t[0], t[1])];
  return !(s.some((v) => v < 0) && s.some((v) => v > 0));
};
/** Ponto do contorno da cabeça; ângulo em graus: -90 é o alto, 0 a direita. */
const edge = ([cx, cy, rx, ry], deg, k = 1) => [cx + rx * k * Math.cos(rad(deg)), cy + ry * k * Math.sin(rad(deg))];
/** Fileira de bolas acompanhando o contorno. */
export const arc = (which, from, to, n, r, k = 0.9) => Array.from({ length: n }, (_, i) => [...edge(SKULL[which], from + ((to - from) * i) / (n - 1), k), r]);

/**
 * Um lado do cabelo. spikes = mechas [ângulo, comprimento, inclinação, meia largura] que saem do contorno;
 * tris = triângulos [ponta, base, base]; balls = volumes [x, y, raio]; show = até onde o cabelo vai.
 * skull inclui a cabeça inteira; curly sombreia cada bola; stripes separa em mechas verticais.
 */
export function draw(which, { spikes = [], tris = [], balls = [], skull = true, curly = false, stripes = false }, show) {
  const head = SKULL[which];
  const [cx, cy, rx, ry] = head;
  const locks = [...tris, ...spikes.map(([deg, length, tilt = 0, w = 15]) => {
    const [ex, ey] = edge(head, deg);
    return [ex + length * Math.cos(rad(deg + tilt)), ey + length * Math.sin(rad(deg + tilt)), ...edge(head, deg - w, 0.93), ...edge(head, deg + w, 0.93)];
  })];
  const inSkull = (px, py) => skull && ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1;
  const ballAt = (px, py) => balls.filter(([bx, by, r]) => (px - bx) ** 2 + (py - by) ** 2 <= r * r)
    .sort((a, b) => ((px - a[0]) ** 2 + (py - a[1]) ** 2) / a[2] ** 2 - ((px - b[0]) ** 2 + (py - b[1]) ** 2) / b[2] ** 2)[0];
  const extra = (px, py) => Boolean(ballAt(px, py)) || locks.some((t) => inTri(t, px, py));
  const solid = (px, py) => inSkull(px, py) || extra(px, py);
  // sulco entre duas mechas vizinhas
  const angles = spikes.map(([deg]) => deg).sort((a, b) => a - b);
  const valleys = angles.slice(1).map((deg, i) => (deg + angles[i]) / 2);
  const groove = (px, py) => valleys.some((deg) => [0.6, 0.72, 0.84].some((k) => { const [gx, gy] = edge(head, deg, k); return Math.round(gx) === px && Math.round(gy) === py; }));
  const near = [[1, 0], [-1, 0], [0, -1], [0, 1]];
  const top = Math.min(skull ? cy - ry : 32, ...balls.map((b) => b[1] - b[2]));
  const right = Math.max(cx + rx, ...balls.map((b) => b[0] + b[2]));
  const rows = Array.from({ length: 32 }, (_, py) => Array.from({ length: 32 }, (_, px) => {
    if (!show(px, py)) return ".";
    const outline = py <= 9 || !show(px, py + 1) ? "1" : "k";
    if (!solid(px, py)) return near.some(([dx, dy]) => extra(px + dx, py + dy) && show(px + dx, py + dy)) ? outline : ".";
    if (!extra(px, py) && near.some(([dx, dy]) => !solid(px + dx, py + dy))) return outline;
    if (near.some(([dx, dy]) => dy >= 0 && !show(px + dx, py + dy))) return "2"; // encosta no rosto
    const ball = ballAt(px, py);
    if (curly && ball) {
      // cada cacho é uma vírgula: brilho no alto à esquerda e sombra embaixo à direita
      const dx = px - ball[0], dy = py - ball[1], far = Math.hypot(dx, dy) > ball[2] - 1.1;
      return far && dx + dy > 1 && dy > -1 ? "2" : dx < 0 && dy < 0 && !far ? "4" : "3";
    }
    if (groove(px, py)) return "2";
    if (stripes && px % 3 === 0 && py > top + 3) return "2";
    const lock = !inSkull(px, py) && locks.find((t) => inTri(t, px, py));
    if (lock) { // cada mecha tem o seu lado de luz e o de sombra
      const [tx, ty, ax, ay, bx, by] = lock;
      const side = line(px, py, tx, ty, (ax + bx) / 2, (ay + by) / 2) * Math.sign(line(bx, by, tx, ty, (ax + bx) / 2, (ay + by) / 2));
      return side > 0.6 && px > cx - 3 ? "2" : "3";
    }
    const depth = py - top + Math.abs(px - cx + 1.5) * 0.35;
    if (depth > 3 && depth < 5.2 && Math.abs(px - cx + 1.5) < 5) return "4";
    // sombra que acompanha a curva da cabeça e termina em pontas, nunca em linha reta
    const wide = right - cx, low = (py - cy) / ry;
    return low * 0.9 + ((px - cx) / wide) * 0.4 > 0.72 + [0, 0.12, 0.24, 0.12][px % 4] ? "2" : "3";
  }).join(""));
  return [0, 0, rows];
}

// Franja: um algarismo por coluna (10 + n = última linha de cabelo). Frente: x 8 a 22. Lado: x 8 a 15.
const front = (code, burn) => (px, py) => py <= (px < 8 || px > 22 ? burn : 10 + Number(code[px - 8]));
const side = (code, burn, nape) => (px, py) => py <= (px < 8 ? 10 + Number(code[0]) : px < 16 ? 10 + Number(code[px - 8]) : px < 18 ? burn : nape);
const onSide = (v) => ({ ...v, spikes: v.spikes?.filter(([deg]) => deg > -150), balls: v.balls?.map(([bx, by, r]) => [bx + 1, by, r]) });
/** Corte completo: a mesma ideia de volume nos três lados. */
function cut(f, l, { burn = 16, nape = 20, side: sideVolume, back, ...volume } = {}) {
  return {
    front: draw("front", volume, front(f, burn)),
    left: draw("left", { ...onSide(volume), ...sideVolume }, side(l, burn, nape)),
    back: draw("back", { ...volume, ...back }, (_, py) => py <= nape),
  };
}
/** Só o alto da cabeça, para usar sobre o raspado. */
function crown({ side: sideVolume, back, ...volume }, to = 11) {
  const above = (limit, x0 = 8) => (px, py) => px >= x0 && px <= x0 + 14 && py <= limit - (px % 2); // a borda serrilhada funde com o raspado
  return { front: draw("front", volume, above(to)), left: draw("left", { ...onSide(volume), ...sideVolume }, above(to, 9)), back: draw("back", { ...volume, ...back }, above(to + 1)) };
}

const crew = [[-160, 2], [-125, 2.5], [-90, 2.5], [-55, 2.5], [-20, 2]]; // pontas curtas
const swept = [[-120, 3, 40], [-85, 4, 40], [-50, 4, 35], [-15, 4, 25], [15, 3, 15]]; // de lado: tudo para trás
const slick = "765444444444567", slickSide = "44444456";
const tail = [...x("k343k", 4), "k332k", ".k2k.", "..k.."];
const thickBraid = ["k343k", "k434k", ".k2k.", "k343k", "k434k", ".k2k.", "k332k", ".k2k.", "..k.."];
const all = () => true;
const mohawk = (length) => ({
  front: draw("front", { skull: false, balls: [[15, 7, 2.3], [15, 9.5, 2.1]], spikes: length ? [[-90, length + 1, 0, 16]] : [] }, (_, py) => py <= 11),
  left: draw("left", { skull: false, balls: arc("left", -135, -12, 14, 1.9, 0.97), spikes: length ? [-125, -98, -71, -44, -17].map((deg) => [deg, length + 1.5, 20, 13]) : [] }, all),
  back: draw("back", { skull: false, tris: [[13.5, 6, 16.5, 6, 13.5, 17], [16.5, 6, 16.5, 17, 13.5, 17]], spikes: length ? [[-90, length + 1, 0, 16]] : [] }, all),
});
const curls = arc("front", -200, 20, 8, 2.7, 0.88), curlTop = [[11, 11, 2.6], [15, 10, 2.6], [19, 11, 2.6]];

const hair = (style, label, from, ...parts) => ({ style: String(style), label, group: "m", from: from && String(from), parts });
// Um id nunca muda de dono: os que faltam (39, 40, 74, 76, 82) eram cortes retirados.
export const MALE_HAIRS = [
  // ---- curtos
  hair(28, "Escovinha", 23, crown({ spikes: [-150, -130, -110, -90, -70, -50, -30].map((deg) => [deg, 1.3, 0, 9]) })),
  hair(25, "Undercut", 23, crown({ balls: [[11, 9, 3], [15, 8, 3.2], [19, 9, 3]] })),
  hair(83, "Topete arrepiado", 23, crown({ spikes: [[-140, 2.5, 20], [-105, 3.5, 15], [-70, 3.5, 10], [-35, 2.5]] })),
  hair(29, "Espetado curto", null, cut("654535345353456", "45454556", { spikes: crew })),
  hair(68, "Bagunçado", null, cut("764635443654357", "56465456", { spikes: [[-165, 2.5, 30], [-130, 2, -25], [-98, 3.5, 25], [-60, 2.5, -20], [-30, 3, 20], [0, 2.5, 25]] })),
  hair(38, "Tigelinha", null, cut("777666666666777", "66666777", { burn: 17 })),
  hair(32, "Calvo", null, { front: [7, 14, ["22...........22", "32...........23", "32...........23", "22...........22"]], left: [15, 14, ["...33333", ".3333332", "33333332", "23333322", ".2233222"]], back: [8, 14, ["333333333333333", "343334333433343", "333333333333333", "233323332333232", ".2222222222222."]] }),
  // ---- topetes e penteados
  hair(24, "Topete", null, cut(slick, "44444556", { balls: [[12, 8.5, 3], [16.5, 7.5, 3.4]], side: { balls: [[11, 8.5, 3], [15, 8, 3]] } , back: { balls: [] } })),
  hair(71, "Rockabilly", null, cut(slick, slickSide, { balls: [[11, 8, 3.2], [15, 6.5, 3.6], [19, 8, 3.2]], side: { balls: [[9.5, 8, 3.2], [13, 6.5, 3.2], [17, 7.5, 3]] }, back: { balls: [] } })),
  hair(30, "Penteado para trás", null, cut(slick, slickSide)),
  hair(79, "Vampiro", null, cut("764334565433467", "54433456")),
  hair(78, "Partido de lado", null, cut("765334455667788", "55544556")),
  hair(77, "Partido ao meio", null, cut("888765434567888", "77654556", { burn: 17 })),
  hair(33, "Franja de lado", null, cut("764455566665566", "66655556")),
  hair(70, "Franja emo", null, { ...cut("754455567899988", "99998776", { burn: 17 }), right: draw("left", {}, side("33344556", 17, 20)) }),
  // ---- espetados
  hair(17, "Arrepiado", null, cut("864535343535468", "56454556", { spikes: [[-155, 3, 20], [-122, 4], [-90, 4.5], [-58, 4], [-25, 3, -20]], burn: 17 })),
  hair(69, "Protagonista", null, cut("877443787344778", "76478556", { spikes: [[-170, 2.5, 30], [-135, 3, 20], [-100, 3.5, 15], [-65, 3, -10], [-30, 3, -10], [5, 2.5, -20]], burn: 17 })),
  hair(65, "Ninja", null, cut("864543434345468", "56454556", { spikes: [[-185, 3, 20], [-155, 4, 10], [-122, 4], [-90, 4], [-58, 4], [-25, 4, -10], [5, 3, -20]], side: { spikes: [[-125, 3.5], [-92, 4, 10], [-60, 4.5, 10], [-28, 4.5, 5], [5, 4, 5], [32, 3]] }, burn: 17 })),
  hair(64, "Super guerreiro", null, cut("866343343343668", "56434556", { spikes: [[-178, 4, 35], [-148, 4.5, 25], [-118, 5, 12], [-88, 5.5], [-58, 5, -12], [-30, 4.5, -25], [-2, 4, -35]], side: { spikes: [[-130, 4, 20], [-100, 5.5, 10], [-70, 5.5], [-40, 5, -10], [-10, 4.5, -25]] }, burn: 17 })),
  hair(66, "Porco-espinho", null, cut("764535343535467", "45454556", { spikes: crew, side: { spikes: swept }, back: { spikes: [[-200, 3, -10], ...crew, [20, 3, 10]] } })),
  hair(67, "Vento", null, cut("766555444333456", "44455566", { spikes: [[-125, 2.5, 45], [-90, 4, 45], [-55, 4, 40], [-20, 3.5, 15]], side: { spikes: swept.slice(0, 4) }, back: { spikes: [[-55, 2.5, -45], [-90, 4, -45], [-125, 4, -40], [-160, 3.5, -15]] } })),
  hair(36, "Chama", null, cut("864545454545468", "56454556", { spikes: [[-150, 3, 35], [-120, 4, 25], [-90, 6, 0, 24], [-60, 4, -25], [-30, 3, -35]], burn: 17 })),
  hair(84, "Guitarrista", null, cut("866654343456668", "66554556", { spikes: [[-180, 3.5, 5], [-145, 3.5, -10], [-112, 4, -10], [-68, 4, 10], [-35, 3.5, 10], [0, 3.5, -5]], burn: 17 })),
  hair(85, "Espetado para trás", null, cut("765444444444567", "44444556", { spikes: [[-125, 2.5], [-90, 3], [-55, 2.5]], side: { spikes: swept.slice(1, 4) } })),
  // ---- moicanos
  hair(12, "Moicano careca", null, mohawk()),
  hair(26, "Moicano curto", 23, mohawk()),
  hair(27, "Moicano alto", 23, mohawk(3)),
  // ---- crespos, cacheados e tranças
  hair(13, "Black power", null, cut("665555555555566", "55555566", { balls: [[15, 12, 9.6]], side: { balls: [[16.5, 12, 9.4]] }, burn: 18 })),
  hair(86, "Black power baixo", null, cut("765444444444567", "44444566", { balls: [[15, 13, 8.3]], side: { balls: [[16.5, 13, 8.2]] }, burn: 17 })),
  hair(72, "Cacheado curto", null, cut("655455454554556", "45455556", { balls: [...curls, ...curlTop], curly: true, side: { balls: [...arc("left", -160, 45, 8, 2.7, 0.88), [13, 11, 2.6], [17, 11, 2.6], [20, 14, 2.6], [18, 17, 2.6]] }, back: { balls: [...arc("back", -210, 30, 9, 2.7, 0.88), ...curlTop, [12, 15, 2.6], [18, 15, 2.6], [15, 18, 2.6]] } })),
  hair(37, "Twists", 23, crown({ balls: [...arc("front", -140, -40, 5, 1.8), [12, 10.5, 1.9], [15, 10, 1.9], [18, 10.5, 1.9]], curly: true })),
  hair(73, "Dreads curtos", null, cut("665656565656566", "56565666", { stripes: true, burn: 17 })),
  hair(75, "Trança nagô", 23, { front: [8, 8, ["..3.3.3.3.3.3..", ".3.3.3.3.3.3.3.", ".4.4.4.4.4.4.4."]], left: [11, 9, ["3343334333", ".", ".4333433343", ".", "...333433343"]], back: [8, 8, ["..3.3.3.3.3.3..", ...x(".3.3.3.3.3.3.3.", 4), ...x(".4.3.4.3.4.3.4.", 4), "..3.3.3.3.3.3..", "..k3k3k3k3k3k..", "..k2k2k2k2k2k..", "...k.k.k.k.k..."]] }),
  // ---- presos e compridos
  hair(31, "Samurai", 30, { front: draw("front", { skull: false, balls: [[15, 5, 2.2]] }, (_, py) => py <= 7), left: draw("left", { skull: false, balls: [[20.5, 6, 2.3]] }, all), back: draw("back", { skull: false, balls: [[15, 7, 2.4]] }, all) }),
  hair(80, "Rabo de guerreiro", 30, { front: null, left: [21, 15, ["kk...", "k33k.", "k343k", ".k33k", ".k32k", "..kk."]], back: [13, 15, tail] }),
  hair(81, "Viking", 25, { front: null, left: [20, 14, thickBraid], back: [13, 14, thickBraid] }),
  hair(35, "Mullet", null, cut("654535345353456", "45454556", { nape: 21 }), { front: null, left: [18, 18, ["33332k", "33332k", "k3332k", ".k32k.", "..kk.."]], back: [9, 19, [...x("k33433343332k", 3), "k33233323322k", ".k2k2k2k2k2k."]] }),
  hair(34, "Surfista", 1, { front: [5, 17, [...x("k332.............233k", 2), ".kk...............kk."]], left: [14, 17, [...x("k3343332k", 2), ".k333322k", "..kkkkkk."]], back: [6, 17, [...x("k33343333334333332k", 2), ".k22k222k222k222kk.", "..kk.kkk.kkk.kkk..."]] }),
  hair(87, "Cientista", null, cut("876543334455678", "55544556", { spikes: [[-195, 3, 10], [-165, 3.5, 10], [-140, 2.5, 10], [-40, 2.5, -10], [-15, 3.5, -10], [15, 3, -10]], side: { spikes: [[-45, 2.5], [-15, 3.5], [15, 3.5], [38, 2.5]] }, burn: 17 })),
];
