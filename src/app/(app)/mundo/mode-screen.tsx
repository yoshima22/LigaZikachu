"use client";

import { CalendarDays, Infinity as InfinityIcon } from "lucide-react";
import { worldModeAsset } from "@/world-data/assets";
import { VARIANTS, type VariantId } from "@/lib/world-map/play";
import { MAIN_BUTTON, plural } from "./ui";

const ICONS = { padrao: CalendarDays, estendido: InfinityIcon };
const ART = { padrao: "battle-grassland.webp", estendido: "battle-mountain.webp" };

/** Padrão ou Estendido: cada um tem seu próprio progresso. */
export function ModeScreen({ counts, onChoose }: { counts: Record<VariantId, number>; onChoose: (id: VariantId) => void }) {
  return (
    <section className="rounded-3xl border border-cyan-300/20 bg-[#070d1c] p-5 md:p-10">
      <h2 className="text-3xl font-black text-white md:text-4xl">Como você quer viajar?</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">A jornada começa em Kanto e segue para Johto e Hoenn. Cada modo guarda o próprio progresso. Você pode alternar entre eles quando quiser.</p>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {(Object.keys(VARIANTS) as VariantId[]).map((id) => {
          const Icon = ICONS[id], { name, text } = VARIANTS[id];
          return (
            <article key={id} className="overflow-hidden rounded-3xl border border-white/10 bg-slate-950">
              <div aria-hidden className="h-36 bg-cover bg-center" style={{ backgroundImage: `linear-gradient(transparent 40%, rgb(2 6 23)), url(${worldModeAsset(ART[id])})` }} />
              <div className="space-y-3 p-5 pt-2 text-sm text-slate-300">
                <h3 className="flex items-center gap-2 text-2xl font-black text-white"><Icon size={22} className="text-cyan-300" /> {name}</h3>
                <p>{text}</p>
                <p className="text-xs text-slate-400">{counts[id] ? `${plural(counts[id], "mascote seu pode", "mascotes seus podem")} aparecer pelo caminho para ser capturado.` : "Você ainda não tem mascotes para este modo. No teste, os de exemplo aparecem no lugar."}</p>
                <button type="button" className={`${MAIN_BUTTON} w-full`} onClick={() => onChoose(id)}>Jogar no {name}</button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
