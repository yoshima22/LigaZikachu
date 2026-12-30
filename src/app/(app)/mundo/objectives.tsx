"use client";

import { Anchor, BookOpen, Check, Circle, Compass, HeartPulse, KeyRound, Lock, Search, Swords, Trophy, X } from "lucide-react";
import type { ReactNode } from "react";
import { KEYS, REGIONS, iconUrl, soldAt, type Key, type Rule } from "@/lib/world-map/content";
import { badgesIn, hpOf, nextGym, npcsAt, portsAt, regionNow, searchReadyIn, type Mascot, type Save } from "@/lib/world-map/game";
import { COURSES, MAPS, isRevealed, nameOf, regionOf, sailingsAt } from "@/lib/world-map/map";
import { canEnter, ruleMet, ruleText, typeLabel } from "@/lib/world-map/battle";
import { badgeUrl, leaderUrl } from "@/lib/world-map/spots";
import { areasOf, homeOf, isKnown, merchantAt, needsOf, personName, QUESTS, questState, whereText } from "@/lib/world-map/story";
import { ITEMS } from "@/lib/world-map/content";
import { Pixel, needIcon } from "./talk";
import { Times } from "./place-panel";
import { CARD, PlaceLink, clock, duration, plural } from "./ui";

/** Se alguém do time atende à exigência sozinho; as que dependem da escalação ficam sem marca. */
function ruleMark(rule: Rule, team: Mascot[]) {
  if (!["ban", "needType", "maxLevel", "personality", "minPicks"].includes(rule.kind)) return null;
  return rule.kind === "minPicks" ? team.length >= rule.min : team.some((mascot) => ruleMet(rule, [mascot]));
}
export function Rules({ rules, team }: { rules: Rule[]; team: Mascot[] }) {
  return <ul className="space-y-1">{rules.map((rule, i) => { const mark = ruleMark(rule, team); return <li key={i} className={`flex gap-1.5 ${mark === false ? "text-amber-200" : "text-slate-300"}`}>{mark === null ? <Circle size={13} className="mt-1 shrink-0" aria-hidden /> : mark ? <Check size={13} className="mt-1 shrink-0 text-emerald-300" aria-label="Seu time atende" /> : <X size={13} className="mt-1 shrink-0" aria-label="Seu time ainda não atende" />}{ruleText(rule)}</li>; })}</ul>;
}
function Progress({ label, value, max }: { label: string; value: number; max: number }) {
  return <div className="flex-1"><p className="flex justify-between"><span>{label}</span><strong className="text-white">{value}/{max}</strong></p><div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-emerald-300" style={{ width: `${(value / max) * 100}%` }} /></div></div>;
}
function Block({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <section className={CARD}><h2 className="flex items-center gap-2 text-base font-bold text-white">{icon}{title}</h2><div className="mt-2 space-y-2">{children}</div></section>;
}

export function Objectives({ save, team, now, onLocate, onBook }: { save: Save; team: Mascot[]; now: number; onLocate: (id: string) => void; onBook: () => void }) {
  const region = regionNow(save), { name, gyms, npcs: trainers, places, zones: allZones, locks, goal } = REGIONS[region], map = MAPS[region];
  const badges = badgesIn(save), next = nextGym(save), revealed = map.nodes.filter((node) => isRevealed(node.id, badges));
  const zones = allZones.filter((zone) => zone.badges > badges), keys = [...new Set([...Object.values(places).flatMap((place) => place.keys ?? []), ...Object.values(locks).flatMap((lock) => lock.key ?? [])])].filter((key) => !save.keys.includes(key));
  const ports = Object.keys(places).flatMap((id) => portsAt(save, id).map((item) => ({ ...item, from: id })));
  const rivals = revealed.map((node) => ({ id: node.id, npcs: npcsAt(save, node.id) })).filter((item) => item.npcs.length);
  const hurt = team.filter((mascot) => hpOf(save, mascot.id) < 1 || save.status[mascot.id]);
  const fighters = team.map((mascot) => ({ ...mascot, hp: hpOf(save, mascot.id) }));
  const lines = COURSES.filter((line) => line.region === region && line.via.every((id) => isRevealed(id, badges)));
  const link = (id: string) => <PlaceLink id={id} onLocate={onLocate} />;
  const quests = QUESTS.map((quest) => ({ quest, state: questState(save, quest) })), active = quests.filter(({ state }) => state === "open" || state === "ready").sort((a, b) => Number(b.state === "ready") - Number(a.state === "ready"));
  const offers = quests.filter(({ quest, state }) => state === "offer" && regionOf(homeOf(quest.giver)) === region), merchant = merchantAt(region, now), areas = areasOf(region);
  return (
    <div className="space-y-4 text-sm leading-6 text-slate-300">
      <div className={`${CARD} flex flex-wrap gap-5 text-xs`}><Progress label="Insígnias" value={badges} max={gyms.length} /><Progress label="Treinadores vencidos" value={trainers.filter((npc) => save.beaten.includes(npc.id)).length} max={trainers.length} /><Progress label="Locais no mapa" value={revealed.length} max={map.nodes.length} /><Progress label="Selos" value={map.nodes.filter((node) => save.visited.includes(node.id)).length} max={map.nodes.length} /><Progress label="Missões concluídas" value={quests.filter(({ state }) => state === "done").length} max={QUESTS.filter((quest) => quest.after?.[1] !== 1).length} /></div>
      <section className={CARD}>
        <h2 className="text-base font-bold text-white">Líderes de {name}</h2>
        <ol className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">{gyms.map((gym, i) => (
          <li key={gym.id}><button type="button" onClick={() => onLocate(gym.place)} title={`Mostrar ${nameOf(gym.place)} no mapa`} className={`h-full w-full rounded-xl border p-2 text-center text-xs leading-5 ${i === badges ? "border-yellow-300 bg-yellow-300/10" : i < badges ? "border-emerald-400/40 bg-emerald-950/30" : "border-slate-800 bg-slate-900/50"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={leaderUrl(gym.id)} alt="" className={`mx-auto h-20 w-20 object-contain [image-rendering:pixelated] ${i > badges ? "opacity-70" : ""}`} />
            <strong className="block text-sm text-white">{i + 1}. {gym.name}</strong>{typeLabel(gym.type)}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <span className="mt-1 flex items-center justify-center gap-1"><img src={badgeUrl(gym.id)} alt="" className={`h-5 w-5 object-contain ${i < badges ? "" : "opacity-30 grayscale"}`} />{i < badges ? "Vencido" : i === badges ? "Próximo" : "Depois"}</span>
          </button></li>
        ))}</ol>
      </section>
      <Block icon={<BookOpen size={18} className="text-amber-300" />} title={`Missões em andamento (${active.length})`}>
        {active.length > 0 && <ul className="grid gap-3 lg:grid-cols-2">{active.map(({ quest, state }) => { const needs = needsOf(save, quest), have = needs.reduce((sum, need) => sum + need.have, 0), total = needs.reduce((sum, need) => sum + need.need, 0); return (
          <li key={quest.id} className={`rounded-xl border p-3 text-xs leading-5 ${state === "ready" ? "border-emerald-300/60 bg-emerald-950/30" : "border-amber-300/30 bg-amber-950/10"}`}>
            <p className="flex justify-between gap-2"><strong className="text-sm text-white">{quest.title}</strong><span className="tabular-nums">{have} de {total}</span></p>
            <div className="my-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className={`h-full ${state === "ready" ? "bg-emerald-300" : "bg-amber-300"}`} style={{ width: `${(have / total) * 100}%` }} /></div>
            {state === "ready" ? <p className="font-semibold text-emerald-200">Tudo reunido. Entregue a {personName(quest.giver)}, em {link(homeOf(quest.giver))}.</p>
              : <ul className="space-y-1">{needs.filter((need) => need.have < need.need).map((need) => <li key={need.key} className="flex items-center gap-2"><Pixel src={needIcon(need)} className="h-7 w-7" /><span><strong className="text-slate-100">{need.label}</strong>{need.need > 1 && ` ${need.have}/${need.need}`}{need.find ? isKnown(save, need.find) ? <>: {whereText(need.find)} {link(need.find.place)}</> : <>: pergunte a {personName(need.find.clues[0].who)}, em {link(homeOf(need.find.clues[0].who))}</> : need.item ? ": item comum, leve na mochila" : ": material, vasculhe fora das cidades"}</span></li>)}</ul>}
          </li>); })}</ul>}
        <p>{offers.length ? <>{plural(offers.length, "pessoa precisa", "pessoas precisam")} de ajuda em {name}: {[...new Set(offers.map(({ quest }) => homeOf(quest.giver)))].map((id, i) => <span key={id}>{i > 0 && ", "}{link(id)}</span>)}. Procure o “!”.</> : `Ninguém novo pede ajuda em ${name} por enquanto. Vença líderes para abrir mais do mapa.`}</p>
        <button type="button" onClick={onBook} className="font-semibold text-amber-200 underline underline-offset-2 hover:text-amber-100">Abrir o Livro de Aventura</button>
      </Block>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Block icon={<Trophy size={18} className="text-yellow-300" />} title="Objetivo principal">
          {next ? <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={leaderUrl(next.id)} alt="" className="float-right ml-3 h-28 w-28 object-contain [image-rendering:pixelated]" />
            <p>Vença <strong className="text-white">{next.name}</strong>, líder do tipo {typeLabel(next.type)}, em {link(next.place)}.</p>
            <Rules rules={next.rules} team={team} />
            <p className={canEnter(next, fighters) ? "text-emerald-300" : "text-amber-200"}>{canEnter(next, fighters) ? "Seu time já consegue montar uma escalação aceita." : "Seu time ainda não consegue entrar. Ajuste em um ponto com baú."}</p>
            {zones[0]?.badges === badges + 1 && <p>A vitória abre no mapa: <strong className="text-white">{zones[0].name}</strong> ({zones[0].places.map(nameOf).join(", ")}).</p>}
          </> : <p>Todas as insígnias são suas. Seu destino final em {name} é {link(goal)}.</p>}
        </Block>
        <Block icon={<HeartPulse size={18} className="text-rose-300" />} title="Agora mesmo">
          {hurt.length ? <p>{plural(hurt.length, "mascote precisa", "mascotes precisam")} de cuidado: {hurt.map((mascot) => mascot.name).join(", ")}. O último ponto com Centro foi {link(save.lastCenter)}.</p> : <p>Seu time está inteiro.</p>}
          {!save.trip && searchReadyIn(save, now) <= 0 && <p><Search size={14} className="mr-1.5 inline" />Você ainda pode vasculhar {link(save.at)}.</p>}
          {team.length < 6 && <p>Há {plural(6 - team.length, "vaga", "vagas")} no time. Complete em um ponto com baú.</p>}
        </Block>
        <Block icon={<Swords size={18} className="text-orange-300" />} title={`Treinadores ao seu alcance (${rivals.reduce((sum, item) => sum + item.npcs.length, 0)})`}>
          {rivals.length ? <ul className="max-h-80 space-y-1.5 overflow-y-auto">{rivals.map(({ id, npcs }) => <li key={id}>{link(id)}: {npcs.map((npc) => `${npc.name} (${npc.coins} moedas${npc.tier === "easy" ? "" : ", difícil"})`).join(", ")}</li>)}</ul> : <p>Você venceu todos nesta parte do mapa.</p>}
        </Block>
        <Block icon={<KeyRound size={18} className="text-cyan-300" />} title="Itens-chave que faltam">
          {keys.length ? <ul className="space-y-1.5">{keys.map((key) => { const lock = Object.values(locks).find((item) => item.key === key); return <li key={key} className="flex items-center gap-2">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={iconUrl(key)} alt="" className="h-9 w-9 shrink-0 object-contain [image-rendering:pixelated]" /><span><strong className="text-white">{KEYS[key].name}</strong>, {KEYS[key].price} moedas em {link(soldAt(key, region))}. {KEYS[key].text}{lock?.types && ` Um mascote de ${lock.types.map(typeLabel).join(" ou ")} também resolve.`}</span></li>; })}</ul> : <p>Você tem todos.</p>}
        </Block>
        <Block icon={<Anchor size={18} className="text-cyan-300" />} title="Barcos agora">
          {!save.keys.includes("guia") ? <p>Com o Guia dos Portos, os horários de todos os barcos aparecem aqui. À venda em {link(soldAt("guia", region))}. Sem ele, só o quadro do porto onde você estiver.</p>
            : lines.length ? <ul className="max-h-96 space-y-3 overflow-y-auto">{lines.map((line) => <li key={line.id}><strong className="text-white">{line.name}</strong>{[line.via[0], line.via[line.via.length - 1]].map((id) => { const { next, to, minutes, times } = sailingsAt(id, now).find((item) => item.line.id === line.id)!; return <div key={id} className="text-xs leading-5">De {link(id)} para {nameOf(to)}: sai às <strong className="text-emerald-300">{clock(next)}</strong>, em {duration((next - now) / 60_000)}, e leva {duration(Math.round(minutes))}.<Times times={times} now={now} /></div>; })}</li>)}</ul>
            : <p>Nenhum barco na parte do mapa que você já abriu.</p>}
        </Block>
        <Block icon={<Search size={18} className="text-amber-300" />} title="Por aí">
          <p>{isRevealed(merchant.place, badges) ? <>O mercador viajante está em {link(merchant.place)} com {merchant.items.map((id) => ITEMS[id].name).join(", ")}.</> : "O mercador viajante está em uma cidade ainda na névoa."} Ele muda de cidade toda segunda-feira.</p>
          <p>Selos por área: {areas.map((area) => `${area.name} ${area.places.filter((id) => save.visited.includes(id)).length}/${area.places.length}`).join(", ")}.</p>
        </Block>
        <Block icon={<Lock size={18} className="text-slate-300" />} title="O que falta revelar">
          {zones.length ? <ol className="space-y-1.5">{zones.map((zone) => <li key={zone.name}><strong className="text-white">{zone.name}</strong>: vença {gyms[zone.badges - 1].name}, em {link(gyms[zone.badges - 1].place)}.</li>)}</ol> : <p>O mapa de {name} está completo.</p>}
        </Block>
        <Block icon={<Compass size={18} className="text-emerald-300" />} title="Outras regiões"><ul className="space-y-1.5">{ports.map(({ port, to, from, closed }) => <li key={from + to}><strong className="text-white">{port.name}</strong>, de {link(from)} para {nameOf(to)} ({REGIONS[regionOf(to)].name}). {closed ?? (isRevealed(from, badges) ? "Aberto para você." : "O embarque ainda está na névoa.")}</li>)}</ul></Block>
      </div>
    </div>
  );
}
