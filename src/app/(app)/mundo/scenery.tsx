"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PORTS, art, type RegionId } from "@/lib/world-map/content";
import { COURSES, MAPS, isRevealed, isUnder, regionOf, type Point, type RegionMap } from "@/lib/world-map/map";
import { SPOTS } from "@/lib/world-map/spots";

const TILE = 16, FRAMES = 8, STEP = 220; // ms por quadro, perto do ritmo dos jogos
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Água, margens e flores em movimento, só no pedaço do mapa que está na tela. `x`, `y`, `w` e `h` em quadros do mapa. */
export function LiveTiles({ region, map, x, y, w, h }: { region: RegionId; map: RegionMap; x: number; y: number; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [tiles, setTiles] = useState<{ atlas: HTMLImageElement; rows: Uint16Array } | null>(null);
  useEffect(() => {
    if (still()) return;
    let on = true;
    const load = async (name: string) => { const image = new Image(); image.src = art(`${region}/${name}.webp`); await image.decode(); return image; };
    void Promise.all([load("agua"), load("agua-mapa")]).then(([atlas, index]) => {
      const canvas = document.createElement("canvas"); canvas.width = map.width; canvas.height = map.height;
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(index, 0, 0);
      const { data } = context.getImageData(0, 0, map.width, map.height); // linha do atlas nos canais vermelho e verde
      if (on) setTiles({ atlas, rows: Uint16Array.from({ length: map.width * map.height }, (_, i) => data[i * 4] * 256 + data[i * 4 + 1]) });
    }).catch(() => undefined); // sem o arquivo, o mapa só fica parado
    return () => { on = false; };
  }, [region, map]);
  // Antes de pintar a tela: a camada já mudou de lugar, e o desenho do lugar anterior não pode aparecer nela.
  useLayoutEffect(() => {
    const context = ref.current?.getContext("2d");
    if (!context || !tiles) return;
    context.clearRect(0, 0, w * TILE, h * TILE);
    const cells: [number, number, number][] = [];
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const row = tiles.rows[(y + v) * map.width + x + u]; if (row) cells.push([u * TILE, v * TILE, (row - 1) * TILE]); }
    const draw = () => { const frame = Math.floor(Date.now() / STEP) % FRAMES * TILE; for (const [left, top, row] of cells) context.drawImage(tiles.atlas, frame, row, TILE, TILE, left, top, TILE, TILE); };
    draw();
    const timer = window.setInterval(() => { if (!document.hidden) draw(); }, STEP);
    return () => window.clearInterval(timer);
  }, [tiles, map, x, y, w, h]);
  return <canvas ref={ref} width={w * TILE} height={h * TILE} aria-hidden className="absolute max-w-none" style={{ left: x * TILE, top: y * TILE }} />;
}

const CLOUD = 3, SIDE = 512; // pontos por quadro do mapa e lado do desenho de nuvem, que se repete sem emenda
let sheet: { height: Float32Array; light: Float32Array } | undefined;
/** Relevo de nuvem visto de cima: cúpulas de vários tamanhos somadas, com a luz vindo do alto à esquerda. */
function cloudSheet() {
  if (sheet) return sheet;
  const height = new Float32Array(SIDE * SIDE), turn = (Math.PI * 2) / SIDE;
  let seed = 7;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (const [cells, weight, bend] of [[11, 0.5, 9], [25, 0.27, 6], [54, 0.15, 3], [110, 0.08, 1]]) {
    const dots = Float32Array.from({ length: cells * cells * 2 }, random), size = SIDE / cells;
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const u = (x + bend * Math.sin(turn * (2 * x + 3 * y)) + bend * 0.5 * Math.sin(turn * (5 * x - 4 * y) + 1)) / size + cells, v = (y + bend * Math.sin(turn * (2 * y - 3 * x) + 2) + bend * 0.5 * Math.sin(turn * (4 * x + 6 * y) + 3)) / size + cells, cx = Math.floor(u), cy = Math.floor(v);
      let near = 1;
      for (let b = cy - 1; b <= cy + 1; b++) for (let a = cx - 1; a <= cx + 1; a++) { const at = ((b % cells) * cells + (a % cells)) * 2, dx = a + dots[at] - u, dy = b + dots[at + 1] - v, far = dx * dx + dy * dy; if (far < near) near = far; }
      height[y * SIDE + x] += (1 - near) * weight;
    }
  }
  const wrap = (x: number, y: number) => height[((y + SIDE) % SIDE) * SIDE + ((x + SIDE) % SIDE)];
  const light = Float32Array.from(height, (value, i) => { const x = i % SIDE, y = Math.floor(i / SIDE); return Math.min(1, Math.max(0, 0.28 + value * 0.62 + (wrap(x + 2, y + 2) - wrap(x - 2, y - 2)) * 1.1)); });
  return (sheet = { height, light });
}
const between = (value: number, from: number, to: number) => Math.min(1, Math.max(0, (value - from) / (to - from)));

/** Distância de cada quadro do mapa até o ponto marcado mais próximo, em quadros. */
function distances(width: number, height: number, marked: Point[]) {
  const far = new Float32Array(width * height).fill(1e6);
  for (const [x, y] of marked) far[Math.round(y) * width + Math.round(x)] = 0;
  const near = (x: number, y: number, side: 1 | -1) => {
    const at = y * width + x, row = y - side, back = x - side, front = x + side, has = row >= 0 && row < height;
    if (back >= 0 && back < width) far[at] = Math.min(far[at], far[at - side] + 1, has ? far[row * width + back] + 1.4 : 1e6);
    if (has) far[at] = Math.min(far[at], far[row * width + x] + 1, front >= 0 && front < width ? far[row * width + front] + 1.4 : 1e6);
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) near(x, y, 1);
  for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) near(x, y, -1);
  return far;
}
/** Por onde passa cada ligação e onde fica cada local, separados entre os já revelados e os que não. */
function territory(map: RegionMap, badges: number) {
  const open: Point[] = [], closed: Point[] = [];
  for (const node of map.nodes) (isRevealed(node.id, badges) ? open : closed).push([node.x, node.y]);
  for (const spot of SPOTS) if (MAPS[regionOf(spot.place)] === map) (isRevealed(spot.place, badges) ? open : closed).push([spot.x, spot.y]); // prédios e pessoas são parte do local
  for (const edge of map.edges) {
    const a = isRevealed(edge.a, badges), b = isRevealed(edge.b, badges);
    if (a === b) edge.path.slice(1).forEach((to, i) => { const from = edge.path[i], size = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])); if (!isUnder(from, to)) for (let k = 0; k <= size; k++) (a ? open : closed).push([from[0] + ((to[0] - from[0]) * k) / (size || 1), from[1] + ((to[1] - from[1]) * k) / (size || 1)]); });
  }
  return [distances(map.width, map.height, open), distances(map.width, map.height, closed)];
}

/** Quanto cada ponto da imagem das nuvens está descoberto, de 0 a 255: tudo que fica mais perto de um local revelado do que de um escondido, e sempre uma faixa em volta dos caminhos. */
function clearing(map: RegionMap, badges: number) {
  const width = map.width * CLOUD, height = map.height * CLOUD;
  if (map.nodes.every((node) => isRevealed(node.id, badges))) return new Uint8Array(width * height).fill(255);
  const mask = document.createElement("canvas"); mask.width = map.width; mask.height = map.height;
  const open = mask.getContext("2d")!, ground = open.createImageData(map.width, map.height), [mine, theirs] = territory(map, badges);
  mine.forEach((far, i) => { ground.data[i * 4 + 3] = between(theirs[i] - far, 0, 24) * 255; });
  open.putImageData(ground, 0, 0);
  open.lineCap = open.lineJoin = "round"; open.globalCompositeOperation = "lighter"; open.strokeStyle = "rgb(255 255 255 / 0.0667)";
  open.beginPath();
  for (const edge of map.edges) if (isRevealed(edge.a, badges) && isRevealed(edge.b, badges)) edge.path.forEach(([x, y], i) => (i && !isUnder(edge.path[i - 1], edge.path[i]) ? open.lineTo(x, y) : open.moveTo(x, y)));
  for (const { id, x, y } of map.nodes) if (isRevealed(id, badges)) { open.moveTo(x, y); open.lineTo(x, y); }
  // Barcos e portos também ficam descobertos, para nenhum navegar por cima das nuvens.
  const trace = (points: Point[]) => points.forEach(([x, y], i) => (i ? open.lineTo(x, y) : open.moveTo(x, y)));
  for (const line of COURSES) if (MAPS[line.region] === map && line.via.every((id) => isRevealed(id, badges))) line.lanes.forEach(trace);
  for (const port of PORTS) for (const [place, [x, y, out]] of Object.entries(port.ship?.docks ?? {})) if (MAPS[regionOf(place)] === map && isRevealed(place, badges)) trace([[x, y], [x + 14 * out, y + 5]]);
  for (let wide = 58; wide >= 30; wide -= 2) { open.lineWidth = wide; open.stroke(); }
  const large = document.createElement("canvas"); large.width = width; large.height = height;
  const image = large.getContext("2d", { willReadFrequently: true })!; image.drawImage(mask, 0, 0, width, height);
  const { data } = image.getImageData(0, 0, width, height);
  return Uint8Array.from({ length: width * height }, (_, i) => data[i * 4 + 3]);
}

/** Pinta as nuvens (`base`) e os tufos soltos (`top`) nos pontos pedidos, conforme o que está descoberto em `seen`. */
function paint(seen: Uint8Array, width: number, base: Uint8ClampedArray, top: Uint8ClampedArray, spots: Uint32Array | null) {
  const { height: relief, light } = cloudSheet(), count = spots?.length ?? seen.length;
  const solid = (x: number, y: number) => (x < 0 || y < 0 ? 1 : between((1 - seen[y * width + x] / 255) * 1.7 - 1.12 + relief[(y % SIDE) * SIDE + (x % SIDE)] * 0.9, 0.26, 0.42));
  for (let i = 0; i < count; i++) {
    const at = spots ? spots[i] : i, x = at % width, y = (at - x) / width, alpha = solid(x, y);
    const all = alpha < 1 ? alpha + solid(x - 5, y - 8) * 0.34 * (1 - alpha) : 1; // com a sombra que a nuvem faz no chão
    base[at * 4 + 3] = all * 255; top[at * 4 + 3] = 0;
    if (!all) continue;
    const lit = light[(y % SIDE) * SIDE + (x % SIDE)], dark = Math.min(1, lit / 0.6), bright = between(lit, 0.6, 1), mix = alpha / all;
    base[at * 4] = (128 + 90 * dark + 36 * bright) * mix + 12 * (1 - mix); base[at * 4 + 1] = (152 + 77 * dark + 24 * bright) * mix + 26 * (1 - mix); base[at * 4 + 2] = (202 + 44 * dark + 9 * bright) * mix + 56 * (1 - mix);
    // Tufos soltos por cima, de outro pedaço do desenho.
    const spot = ((y + 190) % SIDE) * SIDE + ((x + 260) % SIDE), tuft = between(relief[spot], 0.62, 0.86) * between(1 - seen[at] / 255, 0.7, 1) * 0.85;
    if (tuft) { const glow = light[spot]; top[at * 4] = 205 + 50 * glow; top[at * 4 + 1] = 218 + 37 * glow; top[at * 4 + 2] = 244 + 11 * glow; top[at * 4 + 3] = tuft * 255; }
  }
}

/** Mar de nuvens sobre o que ainda não foi revelado. A mesma imagem vale para qualquer zoom; a camada de cima balança devagar. Com `slow` (ms), quando `badges` aumenta a parte liberada se desfaz aos poucos, da borda já aberta para dentro; o resto não se mexe. `badges` -1 cobre tudo; `origin` é o local em volta do qual o mapa se abre na chegada. */
export function Clouds({ map, badges, slow = 0, origin }: { map: RegionMap; badges: number; slow?: number; origin?: string }) {
  const low = useRef<HTMLCanvasElement>(null), high = useRef<HTMLCanvasElement>(null), last = useRef<{ badges: number; seen: Uint8Array } | null>(null);
  const width = map.width * CLOUD, height = map.height * CLOUD;
  useEffect(() => {
    const below = low.current?.getContext("2d"), above = high.current?.getContext("2d");
    if (!below || !above) return;
    const goal = clearing(map, badges), old = last.current, base = below.createImageData(width, height), top = above.createImageData(width, height);
    const show = () => { below.putImageData(base, 0, 0); above.putImageData(top, 0, 0); };
    last.current = { badges, seen: goal };
    if (!slow || !old || badges <= old.badges || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { paint(goal, width, base.data, top.data, null); return show(); }
    paint(old.seen, width, base.data, top.data, null);
    // Só os pontos que mudam (e o chão que recebe a sombra deles) são refeitos a cada quadro.
    const from = old.seen, seen = from.slice(), changed = (at: number) => goal[at] !== from[at], door = origin && map.nodes.find((node) => node.id === origin), far = door ? distances(map.width, map.height, [[door.x, door.y]]) : territory(map, old.badges)[0];
    const spots = Uint32Array.from(seen.keys()).filter((at) => changed(at) || (at % width >= 5 && at >= width * 8 && changed(at - width * 8 - 5)));
    const wait = Float32Array.from(spots, (at) => far[Math.floor(at / width / CLOUD) * map.width + Math.floor((at % width) / CLOUD)]), most = wait.reduce((a, b) => Math.max(a, b), 1);
    let frame = 0, start = 0;
    const step = (time: number) => {
      start ||= time;
      const done = Math.min(1, (time - start) / slow);
      spots.forEach((at, i) => { seen[at] = from[at] + (goal[at] - from[at]) * between(done * 2 - wait[i] / most, 0, 1); });
      paint(seen, width, base.data, top.data, spots); show();
      if (done < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [map, badges, slow, origin, width, height]);
  return <><canvas ref={low} width={width} height={height} aria-hidden className="absolute inset-0 h-full w-full" /><canvas ref={high} width={width} height={height} aria-hidden className="cloud-sway absolute inset-0 h-full w-full" /></>;
}

/** Sombras de nuvens que atravessam o mapa bem devagar. */
export const CloudShadows = () => <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">{[[12, 0, 34], [38, -60, 26], [66, -110, 40], [84, -30, 22]].map(([top, delay, size]) => <span key={top} className="cloud-shadow absolute rounded-[50%]" style={{ top: `${top}%`, width: size * TILE, height: size * 0.5 * TILE, animationDelay: `${delay}s` }} />)}</div>;
