"use client";

import { useEffect, useRef, useState } from "react";
import { REGIONS, art, type RegionId } from "@/lib/world-map/content";
import { MAPS } from "@/lib/world-map/map";
import { Clouds } from "./scenery";

/** Quando começa cada momento, em ms: tela preta, mapa inteiro, nuvens saindo, tela preta de novo, volta ao jogo e fim. */
const MOMENTS = [30, 800, 1900, 5700, 6500, 7200];
export type Reveal = { region: RegionId; from: number; to: number; names: string[] };

/** Cena de uma área nova, dentro da janela do mapa: escurece, mostra o mapa inteiro da região, as nuvens saem e volta para onde o jogador estava. `onDark` avisa que o mapa de baixo pode mudar sem ninguém ver. */
export function RevealScene({ scene: { region, from, to, names }, onDark, onEnd }: { scene: Reveal; onDark: () => void; onEnd: () => void }) {
  const [step, setStep] = useState(0), calls = useRef({ onDark, onEnd }), map = MAPS[region], root = useRef<HTMLDivElement>(null);
  calls.current = { onDark, onEnd };
  useEffect(() => {
    root.current!.scrollIntoView({ block: "center", behavior: "smooth" });
    const timers = MOMENTS.map((time, i) => window.setTimeout(() => setStep((now) => Math.max(now, i + 1)), time)), skip = (event: KeyboardEvent) => { if (event.key === "Escape") setStep(6); };
    window.addEventListener("keydown", skip);
    return () => { timers.forEach(window.clearTimeout); window.removeEventListener("keydown", skip); };
  }, []);
  useEffect(() => { if (step >= 2) calls.current.onDark(); if (step >= 6) calls.current.onEnd(); }, [step]);
  const lit = step === 2 || step === 3;
  return (
    <div ref={root} data-scene onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()} className={`absolute inset-0 z-30 grid cursor-default place-items-center [container-type:size] overflow-hidden bg-black transition-opacity duration-700 ${step >= 1 && step <= 4 ? "opacity-100" : "opacity-0"}`}>
      {step >= 1 && (
        <div className={`relative overflow-hidden transition-opacity duration-700 ${lit ? "opacity-100" : "opacity-0"}`} style={{ aspectRatio: `${map.width} / ${map.height}`, width: `min(100cqw, ${(100 * map.width) / map.height}cqh)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art(`${region}/geral.webp`)} alt="" className="absolute inset-0 h-full w-full" />
          <Clouds map={map} badges={step >= 3 ? to : from} slow={3700} />
        </div>
      )}
      <p role="status" className={`absolute inset-x-4 bottom-4 mx-auto w-fit rounded-xl border-2 border-white/80 bg-slate-950/90 px-6 py-3 text-center lg:right-auto transition-opacity duration-700 ${step === 3 ? "opacity-100" : "opacity-0"}`}>{step >= 3 && <><span className="block text-xs text-cyan-200">As nuvens de {REGIONS[region].name} se abriram</span><strong className="text-xl font-black text-white">{names.join(", ")}</strong></>}</p>
      <button type="button" autoFocus onClick={() => setStep(6)} className="absolute right-4 top-4 rounded-lg border border-white/30 bg-black/60 px-3 py-1.5 text-xs font-semibold text-white hover:border-white">Pular</button>
    </div>
  );
}
