"use client";

import { useEffect, useRef } from "react";
import { layersFor, type Layer, type Trainer, type View } from "@/lib/trainer-creator/trainer";

export type Direction = 0 | 1 | 2 | 3; // linhas da folha: frente, esquerda, direita, costas
const FRAME = 64; // folha 4x4: 4 quadros por direção
const FACE = { x: 14, y: 18, size: 34 }; // recorte do rosto, para olhos e itens pequenos
const FRAME_MS: Record<View, number> = { w: 180, r: 120, k: 140 };

type Sheet = HTMLImageElement | HTMLCanvasElement;
const images = new Map<string, Promise<HTMLImageElement | null>>();
function loadImage(url: string) {
  let image = images.get(url);
  if (!image) {
    image = new Promise((resolve) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => { images.delete(url); resolve(null); };
      element.src = url;
    });
    images.set(url, image);
  }
  return image;
}

// Troca cor por cor na folha inteira. O cache cresce só com o que a pessoa experimenta.
const sheets = new Map<string, HTMLCanvasElement>();
async function load({ url, recolor }: Layer): Promise<Sheet | null> {
  const image = await loadImage(url);
  if (!image || !recolor) return image;
  const key = url + JSON.stringify(recolor);
  const cached = sheets.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return image;
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const map = new Map(Object.entries(recolor).map(([from, to]) => [parseInt(from.slice(1), 16), parseInt(to.slice(1), 16)]));
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const to = data[i + 3] ? map.get((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) : undefined;
    if (to !== undefined) { data[i] = to >> 16; data[i + 1] = (to >> 8) & 255; data[i + 2] = to & 255; }
  }
  context.putImageData(pixels, 0, 0);
  sheets.set(key, canvas);
  return canvas;
}

function draw(context: CanvasRenderingContext2D, layers: (Sheet | null)[], frame: number, direction: Direction, size: number, crop = { x: 0, y: 0, size: FRAME }) {
  context.imageSmoothingEnabled = false;
  context.clearRect(0, 0, size, size);
  for (const sheet of layers) if (sheet) context.drawImage(sheet, frame * FRAME + crop.x, direction * FRAME + crop.y, crop.size, crop.size, 0, 0, size, size);
}

export function TrainerCanvas({ trainer, view = "w", direction = 0, animated = false, face = false, label, className }: {
  trainer: Trainer; view?: View; direction?: Direction; animated?: boolean; face?: boolean; label?: string; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    void Promise.all(layersFor(trainer, view).layers.map(load)).then((layers) => {
      const context = ref.current?.getContext("2d");
      if (cancelled || !context) return;
      let frame = 0;
      const next = () => { draw(context, layers, frame, direction, face ? FACE.size : FRAME, face ? FACE : undefined); frame = (frame + 1) % 4; };
      next();
      if (animated && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) timer = window.setInterval(next, FRAME_MS[view]);
    });
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [trainer, view, direction, animated, face]);

  return <canvas ref={ref} width={face ? FACE.size : FRAME} height={face ? FACE.size : FRAME} role={label ? "img" : undefined} aria-label={label} aria-hidden={!label} className={`[image-rendering:pixelated] ${className ?? ""}`} />;
}

export async function downloadTrainer(trainer: Trainer) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = FRAME * 10;
  const context = canvas.getContext("2d");
  if (!context) return;
  draw(context, await Promise.all(layersFor(trainer, "w").layers.map(load)), 0, 0, canvas.width);
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = "meu-treinador.png";
  link.click();
}
