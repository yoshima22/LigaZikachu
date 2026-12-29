/** Cenário das lutas: a imagem de `public/mundo/cenas` que combina com o lugar, e a luz da hora. */
import { elementsAt } from "./life";

export type Scene = "field" | "forest" | "mountain" | "beach" | "desert" | "cave" | "ice" | "lava" | "indoor";

const NAMED: [RegExp, Scene][] = [
  [/ice-path|seafoam|shoal/, "ice"], [/fiery|chimney/, "lava"], [/desert|route-111$/, "desert"],
  [/forest|woods|park|safari/, "forest"], [/plant|mauville|tower|ship|pillar|institute|league|ruins/, "indoor"],
  [/cave|tunnel|mt-moon|mt-mortar|road|falls|well|islands/, "cave"], [/mt-|route-(3|9|10|23|45|46|114|115)$/, "mountain"], [/lake/, "beach"],
];
export const sceneOf = (place: string): Scene => NAMED.find(([name]) => name.test(place))?.[1] ?? (elementsAt(place)[0] === "water" ? "beach" : "field");

/** Cor da plataforma onde cada um pisa. */
export const PADS: Record<Scene, string> = {
  field: "#a5dc78", forest: "#86bd5e", mountain: "#9ccb6c", beach: "#fbeec4", desert: "#f4d79f", cave: "#a08fa6", ice: "#f3fcff", lava: "#8d7f9c", indoor: "#bac3d2",
};

/** Cor que escurece a cena (multiplicada sobre a imagem) no fim da tarde e à noite. Lugar fechado não muda. */
export function lightOf(scene: Scene, hour: number) {
  if (scene === "cave" || scene === "ice" || scene === "lava" || scene === "indoor") return null;
  return hour >= 19 || hour < 5 ? "#5a68b0" : hour >= 17 || hour < 7 ? "#ffc39a" : null;
}
