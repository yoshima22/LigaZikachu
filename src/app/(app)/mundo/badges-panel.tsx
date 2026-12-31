"use client";

import { Lock } from "lucide-react";
import { typeLabel } from "@/lib/world-map/battle";
import { REGIONS, REGION_IDS } from "@/lib/world-map/content";
import { badgesIn, reached, type Save } from "@/lib/world-map/game";
import { badgeUrl, leaderUrl } from "@/lib/world-map/spots";
import { CARD, PlaceLink, plural } from "./ui";

/** Estojo de insígnias. Uma região nova em REGIONS aparece aqui sozinha. */
export function BadgesPanel({ save, onLocate }: { save: Save; onLocate: (id: string) => void }) {
  const open = REGION_IDS.filter((id) => reached(save, id)), won = open.reduce((sum, id) => sum + badgesIn(save, id), 0);
  return (
    <div className="space-y-4 text-sm leading-6 text-slate-300">
      <section className={`${CARD} flex flex-wrap items-center justify-between gap-3`}><div><h2 className="text-xl font-black text-white">Estojo de insígnias</h2><p>{won ? `Você já tem ${plural(won, "insígnia", "insígnias")}. Toque num local para ver o ginásio no mapa.` : "Vença o primeiro líder para começar a coleção."}</p></div>
        <ul className="flex flex-wrap gap-2">{REGION_IDS.map((id) => <li key={id}><a href={`#insignias-${id}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-700 px-3 font-semibold text-slate-100 hover:border-yellow-200">{!open.includes(id) && <Lock size={13} aria-hidden />}{REGIONS[id].name} <span className="tabular-nums text-yellow-200">{badgesIn(save, id)}/{REGIONS[id].gyms.length}</span></a></li>)}</ul>
      </section>
      {REGION_IDS.map((id) => { const { name, gyms } = REGIONS[id], badges = badgesIn(save, id), here = open.includes(id); return (
        <section key={id} id={`insignias-${id}`} className="scroll-mt-20 rounded-3xl border-2 border-[#6b4a24] bg-[linear-gradient(145deg,#2c1b10,#18100a)] p-3 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1"><h3 className="text-lg font-black text-amber-100">{name}</h3><div role="progressbar" aria-label={`Insígnias de ${name}`} aria-valuenow={badges} aria-valuemax={gyms.length} className="h-2 min-w-32 flex-1 overflow-hidden rounded-full bg-black/50"><div className="h-full bg-gradient-to-r from-amber-400 to-yellow-200" style={{ width: `${(badges / gyms.length) * 100}%` }} /></div><strong className="tabular-nums text-amber-100">{badges} de {gyms.length}</strong></div>
          {!here && <p className="mb-3 flex items-center gap-1.5 text-amber-200/80"><Lock size={14} aria-hidden /> Os líderes daqui se revelam quando você chegar a {name}.</p>}
          <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{gyms.map((gym, i) => { const has = save.badges.includes(gym.id), next = here && i === badges; return (
            <li key={gym.id} className={`relative overflow-hidden rounded-2xl border p-3 text-center ${has ? "border-yellow-300/60 bg-[radial-gradient(circle_at_50%_25%,rgba(253,224,71,.28),transparent_65%)]" : next ? "border-cyan-300/60 bg-cyan-950/20" : "border-white/10 bg-black/25"}`}>
              <span className="absolute left-2.5 top-1.5 text-xs font-bold text-amber-100/60">{i + 1}</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={badgeUrl(gym.id)} alt={has ? `Insígnia de ${gym.name}` : "Insígnia que falta"} className={`mx-auto h-20 w-20 object-contain ${has ? "drop-shadow-[0_0_12px_rgba(253,224,71,.6)]" : here ? "opacity-25 grayscale" : "opacity-40 brightness-0"}`} />
              {here ? <div className="mt-1 flex items-center justify-center gap-2 text-left text-xs leading-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={leaderUrl(gym.id)} alt="" className="h-12 w-12 shrink-0 object-contain [image-rendering:pixelated]" />
                <p className="min-w-0"><strong className="block text-sm text-white">{gym.name}</strong>Tipo {typeLabel(gym.type)}<br /><PlaceLink id={gym.place} onLocate={onLocate} /></p>
              </div> : <p className="mt-1 font-bold text-amber-100/50">?</p>}
              {here && <p className={`mt-1 text-xs font-semibold ${has ? "text-yellow-200" : next ? "text-cyan-200" : "text-slate-500"}`}>{has ? "Conquistada" : next ? "É a próxima" : `Depois de ${gyms[i - 1]?.name ?? "outro líder"}`}</p>}
            </li>); })}</ol>
        </section>); })}
    </div>
  );
}
