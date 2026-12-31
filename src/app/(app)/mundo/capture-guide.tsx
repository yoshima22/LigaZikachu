"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, PawPrint } from "lucide-react";
import { TypeBadges } from "@/components/mascot/type-badges";
import { nextStep, targets, type Step } from "@/lib/world-map/capture";
import { HUNT, ITEMS } from "@/lib/world-map/content";
import { hpOf, huntChance, teamOf, type Mascot, type Save } from "@/lib/world-map/game";
import { nameOf } from "@/lib/world-map/map";
import { Sprite } from "./mascot-card";
import { BUTTON, MAIN_BUTTON, PlaceLink, plural } from "./ui";

const percent = (share: number) => `${Math.round(share * 100)}%`;
/** Fala de um mascote do time. */
export function Speech({ mascot, children, className = "" }: { mascot?: Mascot; children: ReactNode; className?: string }) {
  return <div className={`flex min-w-0 items-center gap-2.5 ${className}`}>{mascot && <Sprite mascot={mascot} className="h-12 w-12" />}<div className="min-w-0 flex-1 rounded-2xl rounded-bl-sm border border-emerald-300/30 bg-emerald-950/40 px-3 py-2 text-emerald-50">{mascot && <strong className="mr-1 text-emerald-300">{mascot.name}:</strong>}{children}</div></div>;
}

/** Na tela do mapa: um mascote do time diz o próximo passo da captura; aberto, mostra os alvos mais fáceis e como tudo funciona. */
export function CaptureGuide({ save, owned, mascots, now, busy, onLocate, onHunt }: { save: Save; owned: Mascot[]; mascots: Mascot[]; now: number; busy: boolean; onLocate: (id: string) => void; onHunt: () => void }) {
  const [open, setOpen] = useState(false), minute = Math.floor(now / 60_000) * 60_000; // de minuto em minuto basta
  const step = useMemo(() => nextStep(save, owned, mascots, minute), [save, owned, mascots, minute]);
  const list = useMemo(() => (open ? targets(save, owned, minute) : []), [open, save, owned, minute]);
  const team = teamOf(save, mascots), speaker = team.find((mascot) => hpOf(save, mascot.id) > 0) ?? team[0] ?? mascots[0], link = (id: string) => <PlaceLink id={id} onLocate={onLocate} />;
  const say = (now: Step): ReactNode => {
    switch (now.kind) {
      case "wild": return <>{now.mascot.name} está na nossa frente! Vamos enfraquecer e jogar a bola.</>;
      case "heal": return <>Estamos todos desmaiados. Passe em um Centro Pokémon antes de procurar; o último foi em {link(now.place)}.</>;
      case "balls": return <>Acabaram as bolas. {now.place ? <>O mercado mais perto que vende fica em {link(now.place)}.</> : "Vasculhe as rotas para achar mais."}</>;
      case "here": return now.arriving ? <>Em {nameOf(now.place)} há {plural(now.count, "mascote seu", "mascotes seus")} por perto. Ao chegar, a gente procura.</> : <>{plural(now.count, "mascote seu pode", "mascotes seus podem")} aparecer aqui em {nameOf(now.place)}. A busca gasta {HUNT.stamina} de stamina e tem {percent(huntChance(save))} de chance de achar alguém.</>;
      case "go": return <>Aqui não aparece ninguém. Vamos a {link(now.target.places[0])}: é um bom lugar para achar {now.target.mascot.name}, nível {now.target.mascot.level}.</>;
      case "higher": return <>Os que faltam têm níveis que não aparecem nesta parte do mapa. Vença mais líderes para abrir áreas novas.</>;
      case "done": return <>Não há ninguém solto agora: todos já estão com você, feridos ou descansando.</>;
    }
  };
  const act = step.kind === "wild" || (step.kind === "here" && !step.arriving);
  const tips: [string, ReactNode][] = [
    ["1. Procure no lugar certo", <>Pare fora de uma cidade. Cada local tem uma faixa de nível e três elementos que aparecem mais. Mel garante um encontro, e o Radar aumenta a chance de achar em {percent(HUNT.radar)}.</>],
    ["2. Enfraqueça sem derrotar", <>Lute com até {HUNT.maxPicks} do time, por poucos turnos. Com 25% da vida, a bola funciona cerca de 3 vezes melhor do que com a vida cheia. Se a vida zerar, ele fica ferido na sua conta.</>],
    ["3. Aproveite os estados", <>Dormindo ou congelado, a chance sobe 60%. Envenenado, queimado ou paralisado, sobe 30%. Quem causa isso são as habilidades do seu time.</>],
    ["4. Escolha a bola", <>{ITEMS.redebola.name} para Água e Inseto, {ITEMS.mergulhobola.name} no mar, {ITEMS.ninhobola.name} para níveis baixos e {ITEMS.timerbola.name} depois de muitos turnos. Nos outros casos, Grande ou Ultra.</>],
    ["5. Se ele escapar", <>Cada bola que falha dá a ele uma chance de fugir. Fugir não machuca: ele volta em outra busca. Fechar a janela também não perde o encontro.</>],
  ];
  return (
    <section aria-label="Dicas de captura" className="rounded-xl border border-emerald-300/25 bg-[linear-gradient(120deg,#0b2a24,#0a1122)] p-2.5 text-xs leading-5 text-slate-300">
      <div className="flex items-center gap-3 max-sm:flex-wrap">
        <Speech mascot={speaker} className="flex-1 max-sm:basis-full">{say(step)}</Speech>
        {act && <button type="button" disabled={busy} onClick={onHunt} className={`${MAIN_BUTTON} shrink-0`}><PawPrint size={15} /> {step.kind === "wild" ? "Ir ao encontro" : "Procurar agora"}</button>}
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${BUTTON} ml-auto shrink-0`}>{open ? "Fechar" : "Como capturar"} <ChevronDown size={15} className={open ? "rotate-180" : ""} aria-hidden /></button>
      </div>
      {open && <div className="mt-3 space-y-3">
        {list.length > 0 && <div><h3 className="text-sm font-bold text-white">Mais fáceis de capturar agora</h3><p className="text-slate-400">A chance é a da {ITEMS.pokebola.name} com ele a 25% da vida. A lista completa está em Mochila e time.</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{list.map(({ mascot, places, chance }) => <li key={mascot.id} className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-slate-950/50 p-2"><Sprite mascot={mascot} className="h-14 w-14" /><div className="min-w-0 flex-1"><p className="flex justify-between gap-2"><strong className="truncate text-sm text-white">{mascot.name}</strong><strong className="shrink-0 tabular-nums text-emerald-300">{percent(chance)}</strong></p><p className="flex flex-wrap items-center gap-1">Nv. {mascot.level} <TypeBadges types={mascot.types} /></p><p>{places.map((id, i) => <span key={id}>{i > 0 && " ou "}{link(id)}</span>)}</p></div></li>)}</ul></div>}
        <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">{tips.map(([title, text]) => <li key={title} className="rounded-xl border border-white/10 bg-white/[.03] p-2.5"><h4 className="font-bold text-white">{title}</h4>{text}</li>)}</ul>
      </div>}
    </section>
  );
}
