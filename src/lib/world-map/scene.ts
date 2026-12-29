/** Cenário das lutas: um desenho pequeno em pixels, escolhido pelo lugar. Não usa imagem nenhuma. */
import { elementsAt } from "./life";

export type Scene = "field" | "forest" | "mountain" | "beach" | "desert" | "cave" | "ice" | "lava" | "indoor";
export const SCENE = { width: 320, height: 120, horizon: 62 };

const NAMED: [RegExp, Scene][] = [
  [/ice-path|seafoam|shoal/, "ice"], [/fiery|chimney/, "lava"], [/desert|route-111$/, "desert"],
  [/forest|woods|park|safari/, "forest"], [/plant|mauville|tower|ship|pillar|institute|league|ruins/, "indoor"],
  [/cave|tunnel|mt-moon|mt-mortar|road|falls|well|islands/, "cave"], [/mt-|route-(3|9|10|23|45|46|114|115)$/, "mountain"], [/lake/, "beach"],
];
export const sceneOf = (place: string): Scene => NAMED.find(([name]) => name.test(place))?.[1] ?? (elementsAt(place)[0] === "water" ? "beach" : "field");

type Look = { sky: string[]; far: string; near: string; ground: string[]; detail: string; pad: [light: string, dark: string] };
const LOOKS: Record<Scene, Look> = {
  field: { sky: ["#4aa8e8", "#74c2f0", "#a4dbf5", "#d3f0f7"], far: "#7fb8a4", near: "#4f9a5b", ground: ["#7cc25a", "#6db34f", "#5da145", "#4d8e3b"], detail: "#94d66c", pad: ["#a5dc78", "#568f3f"] },
  forest: { sky: ["#3f8f8a", "#5fae97", "#8ccba3", "#b9e2b0"], far: "#3c7a5c", near: "#23573f", ground: ["#5c9a48", "#4f8a40", "#427838", "#366630"], detail: "#7dba57", pad: ["#86bd5e", "#3b6a30"] },
  mountain: { sky: ["#5aa2dc", "#86bfe8", "#b5d9f0", "#e3f0f3"], far: "#93a5b8", near: "#9b8064", ground: ["#c1a273", "#b19264", "#9e8157", "#896e4a"], detail: "#d6bb8c", pad: ["#dcc597", "#8f7450"] },
  beach: { sky: ["#3f9fe6", "#6dbcf0", "#a2d9f6", "#dff3f5"], far: "#2f7fc4", near: "#3f98d6", ground: ["#f0dca0", "#e8d08e", "#dcc07c", "#cbad69"], detail: "#fbedc0", pad: ["#fbeec4", "#c8a865"] },
  desert: { sky: ["#f0b765", "#f4c983", "#f8dca6", "#fcecc9"], far: "#dba765", near: "#cb9050", ground: ["#e5bd76", "#dab068", "#cc9f58", "#ba8c49"], detail: "#f1d196", pad: ["#f4d79f", "#b28444"] },
  cave: { sky: ["#2a2438", "#342d44", "#3f3750", "#4a415c"], far: "#574c69", near: "#251f32", ground: ["#7a6b80", "#6c5e73", "#5d5065", "#4d4256"], detail: "#94839a", pad: ["#a08fa6", "#51455a"] },
  ice: { sky: ["#1f3d5c", "#2f5a7c", "#457a9c", "#63a0bd"], far: "#7fbad2", near: "#2a5273", ground: ["#d6eff6", "#c0e2ee", "#a7d1e3", "#8dbdd4"], detail: "#f5fdff", pad: ["#f3fcff", "#86b4cc"] },
  lava: { sky: ["#2c1518", "#46201d", "#6b2e20", "#9c4423"], far: "#702f22", near: "#33191a", ground: ["#86564a", "#75483f", "#633b35", "#50302c"], detail: "#f28a35", pad: ["#a87362", "#54312c"] },
  indoor: { sky: ["#3a4256", "#434c62", "#4d576f", "#58637c"], far: "#66728d", near: "#2d3446", ground: ["#9aa3b5", "#8b94a7", "#7b8498", "#6a7388"], detail: "#b2bacb", pad: ["#bac3d2", "#626b80"] },
};
export const padOf = (scene: Scene) => LOOKS[scene].pad;

/** Sorteio com semente: o mesmo lugar sai sempre igual. */
function dice(seed: string) {
  let state = [...seed].reduce((sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 16777619), 2166136261);
  return () => ((state = Math.imul(state ^ (state >>> 15), 2246822507) + 0x9e3779b9), ((state ^ (state >>> 13)) >>> 0) / 4294967296);
}

export function paintScene(context: CanvasRenderingContext2D, place: string, hour: number) {
  const scene = sceneOf(place), { sky, far, near, ground, detail } = LOOKS[scene], { width, height, horizon } = SCENE, random = dice(place);
  const box = (color: string, x: number, y: number, w: number, h: number) => { context.fillStyle = color; context.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const closed = scene === "cave" || scene === "ice" || scene === "lava" || scene === "indoor", night = hour >= 19 || hour < 5;
  sky.forEach((color, i) => box(color, 0, (horizon / sky.length) * i, width, horizon / sky.length + 1));

  if (!closed) {
    if (night) for (let i = 0; i < 45; i++) box("#ffffff", random() * width, random() * 34, 1, 1);
    for (let i = 0; i < 6; i++) { // nuvens
      const x = random() * width, y = 5 + random() * 22, size = 14 + random() * 18;
      box("rgba(255,255,255,.75)", x, y, size, 4); box("rgba(255,255,255,.75)", x + size * 0.2, y - 3, size * 0.5, 3); box("rgba(255,255,255,.4)", x + 3, y + 4, size * 0.8, 2);
    }
  }
  const [a, b, c] = [random() * 9, random() * 9, random() * 9];
  const ridge = (color: string, base: number, tall: number, sharp: boolean) => { for (let x = 0; x < width; x++) { const wave = sharp ? Math.abs(((x / 34 + a) % 2) - 1) * 0.7 + Math.abs(((x / 13 + b) % 2) - 1) * 0.3 : (Math.sin(x / 31 + a) + Math.sin(x / 17 + b) * 0.5 + 1.5) / 3; const top = base - wave * tall; box(color, x, top, 1, horizon - top); } };
  if (scene === "beach") {
    box(far, 0, horizon - 20, width, 20); box(near, 0, horizon - 8, width, 8);
    for (let i = 0; i < 40; i++) box("rgba(255,255,255,.45)", random() * width, horizon - 18 + random() * 15, 3 + random() * 8, 1);
    for (let x = 0; x < width; x++) box("#ffffff", x, horizon - 1 + Math.round(Math.sin(x / 9 + c)), 1, 2);
  } else if (scene === "indoor") {
    for (let x = 0; x < width; x += 32) { box(near, x, 0, 2, horizon); box(far, x + 6, 10, 20, 26); box(near, x + 8, 12, 16, 22); box(random() < 0.4 ? "#7ce0d2" : far, x + 11, 16, 4, 2); }
    box(far, 0, horizon - 7, width, 7); box(near, 0, horizon - 8, width, 1);
  } else if (closed) {
    ridge(far, horizon, 34, true);
    for (let x = 0; x < width; x += 9) { const long = 6 + random() * 24; for (let step = 0; step < 5; step++) box(near, x + step, (long / 5) * step - 1, 10 - step * 2, long / 5 + 1); }
    for (let i = 0; i < 12; i++) { const x = random() * width, y = 28 + random() * 28; box(scene === "cave" ? "#a78bda" : detail, x, y, 2, 3); box("rgba(255,255,255,.7)", x, y, 1, 1); }
  } else {
    ridge(far, horizon, scene === "mountain" ? 44 : 26, scene === "mountain");
    if (scene === "field" || scene === "forest") {
      const gap = scene === "forest" ? 9 : 15;
      for (let x = -8; x < width; x += gap + random() * 5) { // copas redondas
        const size = (scene === "forest" ? 22 : 13) + random() * 9;
        box("#5b4230", x + size / 2 - 1, horizon - size * 0.4, 3, size * 0.4);
        for (let row = 0; row < size * 0.8; row++) { const half = Math.sqrt(1 - ((row / (size * 0.8)) * 2 - 1) ** 2) * (size / 2); box(near, x + size / 2 - half, horizon - size + row, half * 2, 1); box("rgba(255,255,255,.13)", x + size / 2 - half, horizon - size + row, half * 0.8, 1); }
      }
    } else ridge(near, horizon, 15, scene === "mountain");
  }

  ground.forEach((color, i) => { const top = horizon + ((height - horizon) * i * (i + 1)) / (ground.length * (ground.length + 1)); box(color, 0, top, width, height - top); });
  if (scene === "indoor") for (let x = -160; x < width + 160; x += 26) for (let y = horizon; y < height; y++) box("rgba(20,26,40,.18)", width / 2 + (x - width / 2) * (0.7 + (y - horizon) / 90), y, 1, 1);
  else for (let i = 0; i < 110; i++) {
    const depth = random(), x = random() * width, y = horizon + 3 + depth * (height - horizon - 6), size = 1 + Math.round(depth * 2);
    if (scene === "field" || scene === "forest") { box(detail, x, y - size, 1, size + 1); box(detail, x + 2, y - size - 1, 1, size + 2); box(detail, x + 4, y - size, 1, size + 1); }
    else { box("rgba(30,20,20,.18)", x, y + 1, size * 2 + 1, 1); box(detail, x, y, size * 2, 1); }
  }
  if (scene === "field") for (let i = 0; i < 14; i++) { const x = random() * width, y = horizon + 8 + random() * 44; box(["#ffe066", "#ff9ec4", "#ffffff"][i % 3], x, y, 2, 2); }
  if (!closed && (night || hour >= 17 || hour < 7)) box(night ? "rgba(25,25,85,.42)" : "rgba(255,140,60,.2)", 0, 0, width, height);
}
