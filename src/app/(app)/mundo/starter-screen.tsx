"use client";

import { AbilityStateChip } from "@/components/ability-lineup";
import { TypeBadges } from "@/components/mascot/type-badges";
import { PERSONALITY_LABEL } from "@/lib/mascot-data";
import { getCombatRoleLabel } from "@/lib/combat-roles";
import { art, STARTERS } from "@/lib/world-map/content";
import { starterOf } from "@/lib/world-map/game";
import { Sprite } from "./mascot-card";
import { MAIN_BUTTON } from "./ui";

export function StarterScreen({ onChoose }: { onChoose: (index: number) => void }) {
  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-fuchsia-300/25 bg-[radial-gradient(circle_at_15%_15%,rgba(217,70,239,.2),transparent_35%),radial-gradient(circle_at_85%_20%,rgba(250,204,21,.12),transparent_35%),#050b16] p-5 md:p-10">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={art("dra-cleide.webp")} alt="Dra. Cleide Combustão" className="pointer-events-none mx-auto h-64 object-contain drop-shadow-[0_0_30px_rgba(192,38,211,.35)] lg:absolute lg:bottom-3 lg:right-6 lg:h-[96%]" />
      <div className="relative lg:pr-[330px]">
        <h2 className="text-3xl font-black text-white md:text-4xl">Quem começa a jornada com você?</h2>
        <p className="mt-3 max-w-2xl rounded-2xl rounded-bl-none border border-fuchsia-300/25 bg-fuchsia-950/40 px-4 py-3 text-sm text-fuchsia-50"><strong className="text-yellow-300">Dra. Cleide Combustão:</strong> Bem-vindo a Kanto! Separei três parceiros que sobreviveram ao meu laboratório. Leve um, e cuidado com o que solta fogo. Todos soltam, na verdade.</p>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">Escolha um inicial de Johto. Ele existe só nesta aventura, sobe de nível com as suas vitórias e evolui no caminho. Os seus outros mascotes estão soltos pelas rotas: você vai capturar um por um. A escolha é definitiva.</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {STARTERS.map((_, index) => {
            const starter = starterOf({ starter: index, beaten: [], badges: [] })!;
            return (
              <article key={starter.pokemonId} className="rounded-3xl border border-white/10 bg-white/5 p-4 text-center text-xs text-slate-300">
                <div className="grid min-h-36 place-items-center rounded-2xl bg-[radial-gradient(circle,rgba(103,232,249,.15),transparent_65%)]"><Sprite mascot={starter} className="h-32 w-32" /></div>
                <h3 className="mt-2 text-xl font-black text-white">{starter.name}</h3>
                <p className="mt-1 flex justify-center gap-1"><TypeBadges types={starter.types} /></p>
                <p className="mt-1">{PERSONALITY_LABEL[starter.personality!]}, {getCombatRoleLabel(starter.role)}</p>
                <AbilityStateChip slug={starter.ability} />
                <button type="button" className={`${MAIN_BUTTON} mt-3 w-full`} onClick={() => { if (window.confirm(`Começar com ${starter.name}? Não dá para trocar depois.`)) onChoose(index); }}>Escolher {starter.name}</button>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
