"use client";

import { Award, BookOpen, Check, Circle, Coins, Compass, Footprints, HeartPulse, KeyRound, ListChecks, MapPin, PackageCheck, ScrollText, Search, Stamp, Store, Swords, Trophy, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ITEMS, KEYS, PLACES, REGIONS, STAMP_PRIZE, iconUrl, soldAt, type Key, type Rule } from "@/lib/world-map/content";
import { badgesIn, hpOf, nextGym, npcsAt, portsAt, regionNow, searchReadyIn, type Mascot, type Save } from "@/lib/world-map/game";
import { MAPS, isRevealed, nameOf, regionOf } from "@/lib/world-map/map";
import { canEnter, ruleMet, ruleText, typeLabel } from "@/lib/world-map/battle";
import { badgeUrl, leaderUrl, lookUrl } from "@/lib/world-map/spots";
import { areasOf, homeOf, isKnown, merchantAt, needsOf, personName, PEOPLE, QUESTS, questState, whereText } from "@/lib/world-map/story";
import { Pixel, needIcon } from "./talk";
import { BUTTON, CARD, PlaceLink, plural } from "./ui";

/** Se alguém do time atende à exigência sozinho; as que dependem da escalação ficam sem marca. */
function ruleMark(rule: Rule, team: Mascot[]) {
  if (!["ban", "needType", "maxLevel", "personality", "minPicks"].includes(rule.kind)) return null;
  return rule.kind === "minPicks" ? team.length >= rule.min : team.some((mascot) => ruleMet(rule, [mascot]));
}
export function Rules({ rules, team }: { rules: Rule[]; team: Mascot[] }) {
  return <ul className="space-y-1">{rules.map((rule, i) => { const mark = ruleMark(rule, team); return <li key={i} className={`flex gap-1.5 ${mark === false ? "text-amber-200" : "text-slate-300"}`}>{mark === null ? <Circle size={13} className="mt-1 shrink-0" aria-hidden /> : mark ? <Check size={13} className="mt-1 shrink-0 text-emerald-300" aria-label="Seu time atende" /> : <X size={13} className="mt-1 shrink-0" aria-label="Seu time ainda não atende" />}{ruleText(rule)}</li>; })}</ul>;
}
const Bar = ({ value, max, tone = "bg-emerald-300" }: { value: number; max: number; tone?: string }) => <div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className={`h-full ${tone}`} style={{ width: `${max ? (value / max) * 100 : 0}%` }} /></div>;
/** Um quadro da aba: o título diz o que é, a linha de baixo diz para que serve. */
function Block({ icon, title, hint, children, className = "" }: { icon: ReactNode; title: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`${CARD} rounded-2xl ${className}`}><h2 className="flex items-center gap-2 text-base font-bold text-white">{icon}{title}</h2>{hint && <p className="text-xs leading-5 text-slate-400">{hint}</p>}<div className="mt-3 space-y-2">{children}</div></section>;
}
const ROW = "flex items-start gap-3 rounded-xl border border-white/10 bg-white/[.03] p-2.5 text-xs leading-5";

export function Objectives({ save, team, now, onLocate, onBook }: { save: Save; team: Mascot[]; now: number; onLocate: (id: string) => void; onBook: () => void }) {
  const [part, setPart] = useState<"now" | "quests" | "gear" | "explore">("now");
  const region = regionNow(save), { name, gyms, npcs: trainers, places, zones, locks, goal } = REGIONS[region], map = MAPS[region];
  const badges = badgesIn(save), next = nextGym(save), revealed = map.nodes.filter((node) => isRevealed(node.id, badges)), seen = (id: string) => isRevealed(id, badges);
  const keys = [...new Set([...Object.values(places).flatMap((place) => place.keys ?? []), ...Object.values(locks).flatMap((lock) => lock.key ?? [])])].filter((key) => !save.keys.includes(key))
    .sort((a, b) => Number(seen(soldAt(b, region))) - Number(seen(soldAt(a, region))) || KEYS[a].price - KEYS[b].price);
  const ports = Object.keys(places).flatMap((id) => portsAt(save, id).map((item) => ({ ...item, from: id })));
  const from = map.nodes.find((node) => node.id === (save.at in PLACES ? save.at : save.lastCenter)), far = (node: { x: number; y: number }) => (from ? Math.hypot(node.x - from.x, node.y - from.y) : 0);
  const rivals = [...revealed].sort((a, b) => far(a) - far(b)).map((node) => ({ id: node.id, npcs: npcsAt(save, node.id) })).filter((item) => item.npcs.length), waiting = rivals.flatMap((item) => item.npcs);
  const hurt = team.filter((mascot) => hpOf(save, mascot.id) < 1 || save.status[mascot.id]), ready = next && canEnter(next, team.map((mascot) => ({ ...mascot, hp: hpOf(save, mascot.id) })));
  const link = (id: string) => <PlaceLink id={id} onLocate={onLocate} />;
  const quests = QUESTS.map((quest) => ({ quest, state: questState(save, quest) })), active = quests.filter(({ state }) => state === "open" || state === "ready").sort((a, b) => Number(b.state === "ready") - Number(a.state === "ready"));
  const offers = quests.filter(({ quest, state }) => state === "offer" && regionOf(homeOf(quest.giver)) === region), merchant = merchantAt(region, now), areas = areasOf(region);
  const locksOf = (key: Key) => Object.values(locks).filter((lock) => lock.key === key), buy = keys.find((key) => locksOf(key).length && seen(soldAt(key, region)) && KEYS[key].price <= save.coins);
  const done = quests.filter(({ state }) => state === "done").length, stamps = map.nodes.filter((node) => save.visited.includes(node.id)).length;

  // O que vale a pena fazer agora, do mais urgente ao que pode esperar.
  const steps: { icon: ReactNode; title: string; text: ReactNode; place?: string }[] = [
    ...(hurt.length ? [{ icon: <HeartPulse size={18} className="text-rose-300" />, title: "Cuide do time", text: <>{plural(hurt.length, "mascote precisa", "mascotes precisam")} de cura: {hurt.map((mascot) => mascot.name).join(", ")}. O último Centro foi em {nameOf(save.lastCenter)}.</>, place: save.lastCenter }] : []),
    ...active.filter(({ state }) => state === "ready").slice(0, 2).map(({ quest }) => ({ icon: <PackageCheck size={18} className="text-emerald-300" />, title: `Entregue “${quest.title}”`, text: <>Tudo reunido. {personName(quest.giver)} espera em {nameOf(homeOf(quest.giver))}.</>, place: homeOf(quest.giver) })),
    ...(buy ? [{ icon: <KeyRound size={18} className="text-cyan-300" />, title: `Compre: ${KEYS[buy].name}`, text: <>Custa {KEYS[buy].price} moedas e você tem {save.coins}. {KEYS[buy].text}</>, place: soldAt(buy, region) }] : []),
    next ? { icon: <Trophy size={18} className="text-yellow-300" />, title: ready ? `Enfrente ${next.name}` : `Prepare o time para ${next.name}`, text: ready ? <>Seu time já consegue montar uma escalação aceita em {nameOf(next.place)}.</> : <>O time ainda não cumpre as regras do ginásio. Troque mascotes em um ponto com baú.</>, place: next.place }
      : { icon: <Trophy size={18} className="text-yellow-300" />, title: `Siga para ${nameOf(goal)}`, text: <>Todas as insígnias de {name} são suas.</>, place: goal },
    ...(waiting.length ? [{ icon: <Coins size={18} className="text-amber-300" />, title: "Ganhe moedas em lutas", text: <>{plural(waiting.length, "treinador ao alcance vale", "treinadores ao alcance valem")} {waiting.reduce((sum, npc) => sum + npc.coins, 0)} moedas no total. Comece por {nameOf(rivals[0].id)}.</>, place: rivals[0].id }] : []),
    ...(!save.trip && searchReadyIn(save, now) <= 0 ? [{ icon: <Search size={18} className="text-lime-300" />, title: "Vasculhe onde você está", text: <>Ainda dá para achar itens, moedas e materiais em {nameOf(save.at)}.</>, place: save.at }] : []),
    ...(offers.length ? [{ icon: <ScrollText size={18} className="text-amber-300" />, title: "Ouça um pedido novo", text: <>{personName(offers[0].quest.giver)} tem uma história para contar em {nameOf(homeOf(offers[0].quest.giver))}.</>, place: homeOf(offers[0].quest.giver) }] : []),
  ].slice(0, 6);

  const parts = [["now", "Agora", ListChecks, steps.length], ["quests", "Missões", ScrollText, active.length], ["gear", "Lutas e equipamento", Swords, waiting.length], ["explore", "Exploração", Compass, null]] as const;
  return (
    <div className="space-y-4 text-sm leading-6 text-slate-300">
      <section className={`${CARD} rounded-2xl`}>
        <h2 className="text-xl font-black text-white">Sua jornada em {name}</h2>
        <ul className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3 text-xs sm:grid-cols-3 lg:grid-cols-5">{([["Insígnias", badges, gyms.length, Award], ["Treinadores vencidos", trainers.filter((npc) => save.beaten.includes(npc.id)).length, trainers.length, Swords], ["Mapa aberto", revealed.length, map.nodes.length, MapPin], ["Locais visitados", stamps, map.nodes.length, Stamp], ["Histórias, em todas as regiões", done, QUESTS.filter((quest) => quest.after?.[1] !== 1).length, ScrollText]] as const).map(([label, value, max, Icon]) => <li key={label}><p className="flex items-center gap-1.5"><Icon size={14} className="shrink-0 text-cyan-300" aria-hidden /><span className="min-w-0 flex-1">{label}</span><strong className="tabular-nums text-white">{value}/{max}</strong></p><Bar value={value} max={max} /></li>)}</ul>
        <div role="group" aria-label="O que ver" className="mt-4 flex gap-1.5 overflow-x-auto">{parts.map(([id, label, Icon, count]) => <button key={id} type="button" aria-pressed={part === id} onClick={() => setPart(id)} className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3.5 font-semibold ${part === id ? "border-cyan-200 bg-cyan-300 text-slate-950" : "border-slate-700 text-slate-200 hover:border-cyan-300/60"}`}><Icon size={16} aria-hidden /> {label}{count !== null && <span className={`rounded-full px-1.5 text-xs tabular-nums ${part === id ? "bg-slate-950/15" : "bg-white/10"}`}>{count}</span>}</button>)}</div>
      </section>

      {part === "now" && <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Block icon={<ListChecks size={18} className="text-cyan-300" />} title="Próximos passos" hint="Do mais urgente ao que pode esperar. A lista muda conforme você joga.">
          <ol className="space-y-2">{steps.map((step, i) => <li key={step.title} className={`${ROW} items-center ${i ? "" : "!border-cyan-300/50 !bg-cyan-300/10"}`}><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-900" aria-hidden>{step.icon}</span><div className="min-w-0 flex-1"><strong className="block text-sm text-white">{step.title}</strong>{step.text}</div>{step.place && <button type="button" onClick={() => onLocate(step.place!)} aria-label={`Ver ${nameOf(step.place)} no mapa`} className={`${BUTTON} shrink-0`}><MapPin size={14} /> <span className="max-sm:sr-only">Ver no mapa</span></button>}</li>)}</ol>
        </Block>
        <div className="space-y-4">
          {next && <Block icon={<Trophy size={18} className="text-yellow-300" />} title={`Regras do ginásio de ${next.name}`} hint={<>Tipo {typeLabel(next.type)}, em {link(next.place)}. Vale {next.coins} moedas e a {badges + 1}ª insígnia.</>} className="border-yellow-300/40">
            <div className="flex items-end gap-3"><div className="min-w-0 flex-1 text-xs leading-5"><Rules rules={next.rules} team={team} /><p className={`mt-2 font-semibold ${ready ? "text-emerald-300" : "text-amber-200"}`}>{ready ? "Seu time pode entrar." : "Seu time ainda não pode entrar."}</p></div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={leaderUrl(next.id)} alt="" className="h-28 w-28 shrink-0 object-contain object-bottom [image-rendering:pixelated]" /></div>
          </Block>}
          <Block icon={<Award size={18} className="text-amber-300" />} title={`Caminho até ${nameOf(goal)}`} hint="Cada líder vencido pode abrir uma parte nova do mapa.">
            <ol>{gyms.map((gym, i) => { const zone = zones.find((item) => item.badges === i + 1); return (
              <li key={gym.id} className="relative flex gap-3 pb-2.5 text-xs leading-5 last:pb-0">
                {i < gyms.length - 1 && <span aria-hidden className={`absolute bottom-0 left-[17px] top-9 w-0.5 ${i < badges ? "bg-emerald-400" : "bg-slate-700"}`} />}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 bg-slate-950 ${i < badges ? "border-emerald-400" : i === badges ? "border-yellow-300" : "border-slate-700"}`}><img src={badgeUrl(gym.id)} alt="" className={`h-6 w-6 object-contain ${i < badges ? "" : "opacity-40 grayscale"}`} /></span>
                <p className="min-w-0"><strong className={i > badges ? "text-slate-300" : "text-white"}>{gym.name}</strong> ({typeLabel(gym.type)}), {link(gym.place)}{i < badges && <Check size={13} className="ml-1 inline text-emerald-300" aria-label="Vencido" />}{zone && <span className="block text-slate-400">{i < badges ? "Abriu" : "Abre"}: {zone.name}</span>}</p>
              </li>); })}</ol>
          </Block>
        </div>
      </div>}

      {part === "quests" && <>
        <Block icon={<BookOpen size={18} className="text-amber-300" />} title="Missões em andamento" hint="Reúna o que falta e volte a quem pediu. As que estão prontas vêm primeiro.">
          {active.length ? <ul className="grid gap-3 lg:grid-cols-2">{active.map(({ quest, state }) => { const needs = needsOf(save, quest), have = needs.reduce((sum, need) => sum + need.have, 0), total = needs.reduce((sum, need) => sum + need.need, 0), full = state === "ready"; return (
            <li key={quest.id} className={`flex gap-3 rounded-xl border p-3 text-xs leading-5 ${full ? "border-emerald-300/60 bg-emerald-950/30" : "border-amber-300/30 bg-amber-950/10"}`}>
              <Pixel src={lookUrl(PEOPLE.get(quest.giver)!.look!)} className="h-16 w-11 object-bottom" />
              <div className="min-w-0 flex-1"><p className="flex justify-between gap-2"><strong className="text-sm text-white">{quest.title}</strong><span className="tabular-nums">{have} de {total}</span></p><p className="mb-1.5 text-slate-400">Para {personName(quest.giver)}, em {link(homeOf(quest.giver))}</p><Bar value={have} max={total} tone={full ? "bg-emerald-300" : "bg-amber-300"} />
                {full ? <p className="mt-2 font-semibold text-emerald-200">Tudo reunido. Pode entregar.</p>
                  : <ul className="mt-2 space-y-1.5">{needs.filter((need) => need.have < need.need).map((need) => <li key={need.key} className="flex items-start gap-2"><Pixel src={needIcon(need)} className="h-7 w-7" /><span><strong className="text-slate-100">{need.label}</strong>{need.need > 1 && ` ${need.have}/${need.need}`}<span className="block">{need.find ? isKnown(save, need.find) ? <>{whereText(need.find)} {link(need.find.place)}</> : <>Pergunte a {personName(need.find.clues[0].who)}, em {link(homeOf(need.find.clues[0].who))}</> : need.item ? "Item comum, leve na mochila" : "Material, vasculhe fora das cidades"}</span></span></li>)}</ul>}</div>
            </li>); })}</ul> : <p>Nenhuma por enquanto. Aceite um pedido para começar.</p>}
          <button type="button" onClick={onBook} className={BUTTON}><BookOpen size={15} /> Ler as histórias no Livro</button>
        </Block>
        <Block icon={<ScrollText size={18} className="text-cyan-300" />} title={`Quem pede ajuda em ${name} (${offers.length})`} hint="No mapa, essas pessoas aparecem com um “!”.">
          {offers.length ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{offers.map(({ quest }) => <li key={quest.id} className={`${ROW} items-center`}><Pixel src={lookUrl(PEOPLE.get(quest.giver)!.look!)} className="h-12 w-9 object-bottom" /><p><strong className="block text-sm text-white">{personName(quest.giver)}</strong>{link(homeOf(quest.giver))}</p></li>)}</ul> : <p>Ninguém novo por enquanto. Vença líderes para abrir mais do mapa.</p>}
        </Block>
      </>}

      {part === "gear" && <div className="grid items-start gap-4 lg:grid-cols-2">
        <Block icon={<Swords size={18} className="text-orange-300" />} title="Treinadores ao seu alcance" hint="Do mais perto ao mais longe. Cada um luta uma vez só e paga ao perder: é a sua maior fonte de moedas.">
          {rivals.length ? <ul className="max-h-[34rem] space-y-2 overflow-y-auto">{rivals.map(({ id, npcs }) => <li key={id} className="rounded-xl border border-white/10 bg-white/[.03] p-2.5 text-xs leading-5"><p className="mb-1">{link(id)}</p><ul>{npcs.map((npc) => <li key={npc.id} className="flex items-baseline justify-between gap-3"><span className="text-slate-100">{npc.name}{npc.tier !== "easy" && <span className="ml-1.5 rounded bg-orange-400/20 px-1.5 text-[11px] font-semibold text-orange-200">difícil</span>}</span><span className="shrink-0 tabular-nums text-amber-200">{npc.coins} moedas</span></li>)}</ul></li>)}</ul> : <p>Você venceu todos nesta parte do mapa.</p>}
        </Block>
        <Block icon={<KeyRound size={18} className="text-cyan-300" />} title="Itens-chave que faltam" hint={`Compra única. Os que já estão à venda no mapa aberto vêm primeiro. Você tem ${save.coins} moedas.`}>
          {keys.length ? <ul className="space-y-2">{keys.map((key) => { const lock = locksOf(key).find((item) => item.types), shop = soldAt(key, region); return (
            <li key={key} className={`${ROW} ${seen(shop) ? "" : "opacity-70"}`}><Pixel src={iconUrl(key)} className="h-10 w-10" /><div className="min-w-0 flex-1"><p className="flex justify-between gap-2"><strong className="text-sm text-white">{KEYS[key].name}</strong><span className={`shrink-0 tabular-nums ${save.coins >= KEYS[key].price ? "text-emerald-300" : "text-amber-200"}`}>{KEYS[key].price} moedas</span></p>{KEYS[key].text}{lock && ` Um mascote de ${lock.types!.map(typeLabel).join(" ou ")} também resolve.`}<p>{link(shop)}{!seen(shop) && ", ainda na névoa"}</p></div></li>); })}</ul> : <p>Você tem todos.</p>}
        </Block>
      </div>}

      {part === "explore" && <div className="grid items-start gap-4 lg:grid-cols-2">
        <Block icon={<Stamp size={18} className="text-rose-300" />} title="Selos por área" hint={`Pise em todos os locais de uma área e ganhe ${STAMP_PRIZE.coins} moedas e ${STAMP_PRIZE.item[1]}x ${ITEMS[STAMP_PRIZE.item[0]].name}.`}>
          <ul className="space-y-2.5">{areas.map((area) => { const missing = area.places.filter((id) => !save.visited.includes(id)), near = missing.filter(seen); return <li key={area.name} className="text-xs leading-5"><p className="flex justify-between gap-2"><strong className="text-slate-100">{area.name}</strong><span className="tabular-nums">{missing.length ? `${area.places.length - missing.length}/${area.places.length}` : <span className="text-emerald-300">Completa</span>}</span></p><Bar value={area.places.length - missing.length} max={area.places.length} tone="bg-rose-300" />{near.length > 0 && <p className="mt-0.5 text-slate-400">Falta ir a {near.slice(0, 3).map((id, i) => <span key={id}>{i > 0 && ", "}{link(id)}</span>)}{near.length > 3 && ` e mais ${near.length - 3}`}</p>}</li>; })}</ul>
        </Block>
        <div className="space-y-4">
          <Block icon={<Store size={18} className="text-amber-300" />} title="Mercador viajante" hint="Vende itens raros e muda de cidade toda segunda-feira."><p>{seen(merchant.place) ? <>Esta semana está em {link(merchant.place)} com {merchant.items.map((id) => ITEMS[id].name).join(", ")}.</> : "Esta semana está em uma cidade ainda na névoa."}</p></Block>
          <Block icon={<Compass size={18} className="text-emerald-300" />} title="Partir para outra região" hint="No mapa, os pontos de embarque são os ícones amarelos."><ul className="space-y-2">{ports.map(({ port, to, from, closed }) => <li key={from + to} className={`${ROW} items-center`}><div className="min-w-0 flex-1"><strong className="block text-sm text-white">{REGIONS[regionOf(to)].name}, por {port.name}</strong>Sai de {link(from)}. {port.coins ? `Custa ${port.coins} moedas.` : "De graça."}<span className={`block ${closed || !seen(from) ? "text-amber-200" : "text-emerald-300"}`}>{closed ?? (seen(from) ? "Aberto para você." : "O embarque ainda está na névoa.")}</span></div></li>)}</ul></Block>
          <Block icon={<Footprints size={18} className="text-cyan-300" />} title="Vagas no time">{team.length < 6 ? <p>Há {plural(6 - team.length, "vaga", "vagas")}. Complete em um ponto com baú.</p> : <p>Seu time está completo.</p>}</Block>
        </div>
      </div>}
    </div>
  );
}
