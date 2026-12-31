"use client";

import type { ReactNode } from "react";
import { ArrowLeftRight, Award, Coins, HeartPulse, MapPin, ScrollText, Sparkles, Trophy, Zap } from "lucide-react";
import { TrainerCanvas } from "@/components/trainer/trainer-canvas";
import type { Trainer } from "@/lib/trainer-creator/trainer";
import { typeLabel } from "@/lib/world-map/battle";
import { GYMS, REGIONS, REGION_IDS, STAMINA } from "@/lib/world-map/content";
import { TEAM_SIZE, badgesIn, destination, hpOf, nextGym, reached, regionNow, staminaAt, teamOf, tripStatus, type Mascot, type Save } from "@/lib/world-map/game";
import { nameOf, regionOf } from "@/lib/world-map/map";
import { VARIANTS, type VariantId } from "@/lib/world-map/play";
import { badgeUrl, leaderUrl, lookUrl } from "@/lib/world-map/spots";
import { PEOPLE, QUESTS, homeOf, needsOf, personName, questState } from "@/lib/world-map/story";
import { boostText } from "./bag-panel";
import { Pixel } from "./talk";
import { PlaceLink, clock, duration, plural } from "./ui";

const Card = ({ icon, title, action, children }: { icon: ReactNode; title: string; action?: ReactNode; children: ReactNode }) => <section className="flex min-w-0 flex-col rounded-2xl border border-white/10 bg-slate-950/50 p-3"><h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-200">{icon}{title}{action && <span className="ml-auto">{action}</span>}</h2>{children}</section>;
const More = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => <button type="button" onClick={onClick} className="font-semibold text-cyan-200 underline underline-offset-2 hover:text-cyan-100">{children}</button>;

/** Resumo da jornada, visível em todas as abas: quem, onde, recursos, próximo líder, missões e time. */
export function TopBar({ save, mascots, now, name, trainer, variant, onLeave, onLocate, onTab, children }: { save: Save; mascots: Mascot[]; now: number; name: string; trainer: Trainer; variant: VariantId; onLeave: () => void; onLocate: (id: string) => void; onTab: (tab: "goals" | "badges" | "book" | "bag") => void; children: ReactNode }) {
  const region = regionNow(save), { name: regionName, gyms, zones, goal } = REGIONS[region], badges = badgesIn(save), next = nextGym(save), zone = zones.find((item) => item.badges === badges + 1);
  const stamina = staminaAt(save, now), full = (STAMINA.max - stamina) * STAMINA.minutesPerPoint, trip = save.trip && tripStatus(save.trip, now), team = teamOf(save, mascots);
  const quests = QUESTS.map((quest) => ({ quest, state: questState(save, quest) })), active = quests.filter(({ state }) => state === "ready" || state === "open").sort((a, b) => Number(b.state === "ready") - Number(a.state === "ready"));
  const asking = quests.filter(({ quest, state }) => state === "offer" && regionOf(homeOf(quest.giver)) === region), reachable = REGION_IDS.filter((id) => reached(save, id)).flatMap((id) => REGIONS[id].gyms).length;
  const stat = "flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-slate-950/50 px-3 text-sm";
  return (
    <header className="rounded-3xl border border-cyan-300/20 bg-[radial-gradient(circle_at_0%_0%,rgba(34,211,238,.16),transparent_40%),linear-gradient(120deg,#0a1428,#0b1020)] p-3 text-xs leading-5 text-slate-300 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-56 flex-1 items-center gap-3">
          <span className="flex h-[72px] w-16 shrink-0 items-end justify-center overflow-hidden rounded-2xl border border-cyan-300/30 bg-gradient-to-b from-sky-900 to-slate-950"><TrainerCanvas trainer={trainer} className="h-20 w-20 max-w-none shrink-0" /></span>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2"><strong className="text-base text-white">{name}</strong><button type="button" onClick={onLeave} title="Trocar de modo" className="inline-flex items-center gap-1 rounded-full border border-cyan-300/30 bg-cyan-300/10 px-2.5 font-semibold text-cyan-100 hover:border-cyan-200">Modo {VARIANTS[variant].name} <ArrowLeftRight size={12} /></button></p>
            <p className="mt-0.5 text-sm text-slate-200">{save.trip && trip ? <>A caminho de <strong className="text-white">{nameOf(destination(save.trip))}</strong>, {trip.ambush ? "parado por um desafio" : `faltam ${duration(trip.minutesLeft)}`}</> : <><MapPin size={13} className="mr-0.5 inline text-emerald-300" aria-hidden /><strong className="text-white">{nameOf(save.at)}</strong>, {regionName}</>}</p>
            {save.boost && <p className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-fuchsia-300/40 bg-fuchsia-300/10 px-2.5 font-semibold text-fuchsia-100"><Sparkles size={12} aria-hidden /> {boostText(save.boost)}</p>}
            {save.repel > 0 && <p className="mt-0.5 text-emerald-200">Repelente: {plural(save.repel, "viagem", "viagens")}</p>}
          </div>
        </div>
        <div className={`${stat} min-w-52 flex-1 sm:max-w-72`}><Zap size={17} className="shrink-0 text-yellow-300" aria-hidden /><div className="min-w-0 flex-1 py-1"><p className="flex justify-between gap-2 text-xs"><span>Stamina</span><strong className="tabular-nums text-white">{Math.floor(stamina)}/{STAMINA.max}</strong></p><div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-300" style={{ width: `${(stamina / STAMINA.max) * 100}%` }} /></div><p className="text-[11px] leading-4 text-slate-400">{full < 1 ? "Cheia" : `Cheia às ${clock(now + full * 60_000)}`}</p></div></div>
        <p className={stat}><Coins size={17} className="text-amber-300" aria-hidden /><span><strong className="tabular-nums text-white">{save.coins}</strong> moedas</span></p>
        <button type="button" onClick={() => onTab("badges")} className={`${stat} hover:border-yellow-200`}><Award size={17} className="text-yellow-300" aria-hidden /><span><strong className="tabular-nums text-white">{save.badges.filter((id) => GYMS.some((gym) => gym.id === id)).length}</strong> de {reachable} insígnias</span></button>
      </div>

      <div className="mt-3 grid gap-2 max-lg:flex max-lg:snap-x max-lg:overflow-x-auto max-lg:[scrollbar-width:none] max-lg:[&>section]:w-[88%] max-lg:[&>section]:shrink-0 max-lg:[&>section]:snap-start md:max-lg:[&>section]:w-[48%] lg:grid-cols-3">
        <Card icon={<Trophy size={14} className="text-yellow-300" aria-hidden />} title={next ? `Próximo líder: ${badges + 1}º de ${gyms.length}` : `${regionName} completa`}>
          <div className="flex flex-1 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {next && <span className="grid h-20 w-20 shrink-0 place-items-end justify-center overflow-hidden rounded-xl border border-yellow-300/40 bg-[radial-gradient(circle_at_50%_100%,rgba(253,224,71,.35),transparent_70%)]"><img src={leaderUrl(next.id)} alt="" className="h-[76px] w-[76px] object-contain object-bottom [image-rendering:pixelated]" /></span>}
            <div className="min-w-0 flex-1">
              {next ? <><strong className="block text-lg leading-6 text-white">{next.name}</strong><p>Tipo {typeLabel(next.type)}, em <PlaceLink id={next.place} onLocate={onLocate} /></p>{zone && <p className="truncate text-slate-400" title={zone.name}>Libera {zone.name}</p>}</> : <p className="text-sm">Todas as insígnias são suas. Rumo a <PlaceLink id={goal} onLocate={onLocate} />.</p>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <ol aria-label={`${badges} de ${gyms.length} insígnias de ${regionName}`} className="mt-1 flex flex-wrap gap-1">{gyms.map((gym) => <li key={gym.id}><img src={badgeUrl(gym.id)} alt={gym.name} title={`${gym.name}: ${save.badges.includes(gym.id) ? "vencido" : "falta vencer"}`} className={`h-5 w-5 object-contain ${save.badges.includes(gym.id) ? "drop-shadow-[0_0_4px_rgba(253,224,71,.7)]" : "opacity-25 grayscale"}`} /></li>)}</ol>
            </div>
          </div>
        </Card>
        <Card icon={<ScrollText size={14} className="text-amber-300" aria-hidden />} title={`Missões ativas (${active.length})`} action={<More onClick={() => onTab("goals")}>{active.length > 2 ? `Ver todas` : "Objetivos"}</More>}>
          {active.length ? <ul className="space-y-1.5">{active.slice(0, 2).map(({ quest, state }) => { const needs = needsOf(save, quest), have = needs.reduce((sum, need) => sum + need.have, 0), total = needs.reduce((sum, need) => sum + need.need, 0), ready = state === "ready"; return (
            <li key={quest.id} className="flex items-center gap-2"><Pixel src={lookUrl(PEOPLE.get(quest.giver)!.look!)} className="h-10 w-7 object-bottom" /><div className="min-w-0 flex-1"><p className="flex justify-between gap-2"><strong className="truncate text-white">{quest.title}</strong><span className="tabular-nums">{have}/{total}</span></p><div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className={`h-full ${ready ? "bg-emerald-300" : "bg-amber-300"}`} style={{ width: `${(have / total) * 100}%` }} /></div><p className="truncate">{ready ? <span className="text-emerald-200">Entregue a {personName(quest.giver)}, em </span> : "De "}{!ready && `${personName(quest.giver)}, em `}<PlaceLink id={homeOf(quest.giver)} onLocate={onLocate} /></p></div></li>); })}</ul>
            : <p className="text-sm">{asking.length ? <>{plural(asking.length, "pessoa pede", "pessoas pedem")} ajuda em {regionName}. A mais próxima da lista é {personName(asking[0].quest.giver)}, em <PlaceLink id={homeOf(asking[0].quest.giver)} onLocate={onLocate} />.</> : "Nenhum pedido por enquanto. Vença líderes para abrir mais do mapa."}</p>}
        </Card>
        <Card icon={<HeartPulse size={14} className="text-rose-300" aria-hidden />} title={`Seu time (${team.length} de ${TEAM_SIZE})`} action={<More onClick={() => onTab("bag")}>Cuidar</More>}>
          <ul className="grid grid-cols-6 gap-1">{Array.from({ length: TEAM_SIZE }, (_, i) => { const mascot = team[i], hp = mascot ? hpOf(save, mascot.id) : 0; return (
            <li key={i} title={mascot ? `${mascot.name}, nível ${mascot.level}: ${hp > 0 ? `${Math.ceil(hp * 100)}% de vida` : "desmaiado"}` : "Vaga livre"} className={`rounded-lg border p-1 text-center ${mascot ? "border-white/10 bg-white/5" : "border-dashed border-slate-700"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {mascot ? <><img src={mascot.sprite} alt={mascot.name} className={`mx-auto h-11 w-11 object-contain [image-rendering:pixelated] ${hp > 0 ? "" : "opacity-40 grayscale"}`} /><div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className={`h-full ${hp > 0.5 ? "bg-emerald-300" : hp > 0.2 ? "bg-amber-300" : "bg-red-400"}`} style={{ width: `${hp * 100}%` }} /></div><span className="text-[10px] leading-4 tabular-nums text-slate-300">Nv. {mascot.level}</span></> : <span className="grid h-full min-h-16 place-items-center text-slate-600">vaga</span>}
            </li>); })}</ul>
        </Card>
      </div>
      {children}
    </header>
  );
}
