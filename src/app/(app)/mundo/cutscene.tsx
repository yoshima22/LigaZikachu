"use client";

import { useEffect, useRef, useState } from "react";
import { REGIONS, art, type RegionId } from "@/lib/world-map/content";
import { MAPS } from "@/lib/world-map/map";
import { Clouds } from "./scenery";

/** Quando começa cada momento, em ms: tela preta, mapa inteiro, nuvens saindo, tela preta de novo, volta ao jogo e fim. */
const MOMENTS = [30, 800, 1900, 5700, 6500, 7200], ARRIVAL = [0, 2600, 3600, 8000, 8800, 9500];
/** `arrival`: local da chegada, quando a cena é a de uma região nova; o mapa começa todo coberto (`from` -1). */
export type Reveal = { region: RegionId; from: number; to: number; names: string[]; arrival?: string };

/** Cena de uma área nova, dentro da janela do mapa: escurece, mostra o mapa inteiro da região, as nuvens saem e volta para onde o jogador estava. `onDark` avisa que o mapa de baixo pode mudar sem ninguém ver. */
export function RevealScene({ scene: { region, from, to, names, arrival }, onDark, onEnd }: { scene: Reveal; onDark: () => void; onEnd: () => void }) {
  const [step, setStep] = useState(arrival ? 1 : 0), calls = useRef({ onDark, onEnd }), map = MAPS[region], root = useRef<HTMLDivElement>(null);
  calls.current = { onDark, onEnd };
  useEffect(() => {
    root.current!.scrollIntoView({ block: "center", behavior: "smooth" });
    const timers = (arrival ? ARRIVAL : MOMENTS).map((time, i) => window.setTimeout(() => setStep((now) => Math.max(now, i + 1)), time)), skip = (event: KeyboardEvent) => { if (event.key === "Escape") setStep(6); };
    window.addEventListener("keydown", skip);
    return () => { timers.forEach(window.clearTimeout); window.removeEventListener("keydown", skip); };
  }, []);
  useEffect(() => { if (step >= 2) calls.current.onDark(); if (step >= 6) calls.current.onEnd(); }, [step]);
  const landed = arrival ? map.nodes.find((node) => node.id === arrival) : undefined;
  const lit = step === 2 || step === 3;
  return (
    <div ref={root} data-scene onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()} className={`absolute inset-0 z-30 grid cursor-default place-items-center [container-type:size] overflow-hidden bg-black transition-opacity duration-700 ${step >= 1 && step <= 4 ? "opacity-100" : "opacity-0"}`}>
      {step >= 1 && (
        <div className={`relative overflow-hidden transition-opacity duration-700 ${lit ? "opacity-100" : "opacity-0"}`} style={{ aspectRatio: `${map.width} / ${map.height}`, width: `min(100cqw, ${(100 * map.width) / map.height}cqh)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art(`${region}/geral.webp`)} alt="" className="absolute inset-0 h-full w-full" />
          <Clouds map={map} badges={step >= 3 ? to : from} slow={3700} origin={arrival} />
          {landed && step >= 3 && <span style={{ left: `${(landed.x / map.width) * 100}%`, top: `${(landed.y / map.height) * 100}%` }} className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"><span className="grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-emerald-400"><span className="h-6 w-6 rounded-full bg-emerald-300 motion-safe:animate-ping" /></span><span className="mt-1 whitespace-nowrap rounded bg-emerald-300 px-1.5 text-[11px] font-bold text-slate-950">Você chegou aqui</span></span>}
        </div>
      )}
      {arrival && step === 1 && <div className="absolute inset-0 grid place-items-center text-center motion-safe:animate-in motion-safe:fade-in motion-safe:duration-1000"><div><p className="text-sm font-semibold text-cyan-200">Um novo continente</p><h2 className="text-6xl font-black text-white sm:text-8xl">{REGIONS[region].name}</h2></div></div>}
      <p role="status" className={`absolute inset-x-4 bottom-4 mx-auto w-fit rounded-xl border-2 border-white/80 bg-slate-950/90 px-6 py-3 text-center lg:right-auto transition-opacity duration-700 ${step === 3 ? "opacity-100" : "opacity-0"}`}>{step >= 3 && <><span className="block text-xs text-cyan-200">{arrival ? `Sua jornada em ${REGIONS[region].name} começa por` : `As nuvens de ${REGIONS[region].name} se abriram`}</span><strong className="text-xl font-black text-white">{names.join(", ")}</strong></>}</p>
      <button type="button" autoFocus onClick={() => setStep(6)} className="absolute right-4 top-4 rounded-lg border border-white/30 bg-black/60 px-3 py-1.5 text-xs font-semibold text-white hover:border-white">Pular</button>
    </div>
  );
}
