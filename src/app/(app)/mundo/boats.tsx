"use client";

import { useMemo, useState } from "react";
import { Anchor, ChevronDown, Crosshair, Ship } from "lucide-react";
import { PORTS, REGIONS, embarkAt, type RegionId } from "@/lib/world-map/content";
import { fareOf, type Save } from "@/lib/world-map/game";
import { boatsNow, isRevealed, nameOf, portLeaves, portTimes, regionOf, sailingsAt, shipAt } from "@/lib/world-map/map";
import { Times } from "./place-panel";
import { clock, plural } from "./ui";

/** Ponto do mapa que não é um local: a câmera vai até ele. */
export type Mark = { x: number; y: number; name: string };
const inMinutes = (time: number, now: number) => `em ${plural(Math.max(1, Math.ceil((time - now) / 60_000)), "minuto", "minutos")}`;

/** Quadro de barcos da região aberta: só as linhas com todas as paradas fora da névoa. Fechado, mostra a próxima saída de cada barco; tocar leva a câmera até ele. */
export function BoatBoard({ save, region, badges, now: time, testing, onFind }: { save: Save; region: RegionId; badges: number; now: number; testing: boolean; onFind: (id: string, mark: Mark) => void }) {
  const [open, setOpen] = useState(false);
  const now = Math.floor(time / 10_000) * 10_000, whole = save.keys.includes("guia"), fare = fareOf(save); // de 10 em 10 segundos basta
  const lines = useMemo(() => boatsNow(region, now).filter(({ line }) => line.via.every((id) => isRevealed(id, badges))).map((boat) => ({ ...boat, exits: [boat.line.via[0], boat.line.via.at(-1)!].map((from) => ({ from, ...sailingsAt(from, now).find((item) => item.line.id === boat.line.id)! })) })), [region, badges, now]);
  const ships = useMemo(() => PORTS.filter((port) => port.ship).flatMap((port) => port.ends.filter((id) => regionOf(id) === region && isRevealed(id, badges)).map((from) => ({ port, from, to: port.ends.find((id) => id !== from)!, next: portLeaves(port, from, now), times: portTimes(port, from, now), here: shipAt(port, from, now)?.away === 0 }))), [region, badges, now]);
  if (!lines.length && !ships.length) return null;
  const chips = [
    ...ships.map(({ port, from, to, next }) => { const [x, y] = embarkAt(port, from); return { key: port.name + from, name: port.name, next, text: `${nameOf(from)} a ${REGIONS[regionOf(to)].name}, ${inMinutes(next, now)}`, go: () => onFind(from, { x, y, name: `Embarque: ${port.name}` }) }; }),
    ...lines.map(({ line, x, y, exits }) => { const soon = exits.reduce((a, b) => (b.next < a.next ? b : a)); return { key: line.id, name: line.name, next: soon.next, text: `${nameOf(soon.from)} a ${nameOf(soon.to)}, ${inMinutes(soon.next, now)}`, go: () => onFind(line.via[0], { x, y, name: line.name }) }; }),
  ].sort((a, b) => a.next - b.next);
  const card = "rounded-xl border border-cyan-300/20 bg-slate-950/60 p-2.5", find = "inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-cyan-300/40 px-2 font-semibold text-cyan-100 hover:border-cyan-200 hover:bg-cyan-300/10";
  const exit = (from: string, to: string, next: number, times: number[]) => <div key={from}><p><strong className="mr-1.5 text-base tabular-nums text-emerald-300">{clock(next)}</strong>{nameOf(from)} → {nameOf(to)} <span className="text-slate-400">({inMinutes(next, now)})</span></p>{(whole || (!save.trip && save.at === from)) && <Times times={times} now={now} />}</div>;
  return (
    <section aria-label="Quadro de barcos" className="rounded-xl border border-cyan-300/25 bg-[linear-gradient(120deg,#0b2036,#0a1122)] p-2.5 text-xs leading-5 text-slate-300">
      <div className="flex items-center gap-3 max-sm:flex-wrap">
        <p className="shrink-0"><strong className="flex items-center gap-1.5 text-sm text-white"><Anchor size={16} className="text-cyan-300" aria-hidden /> Quadro de barcos</strong>Agora são <strong className="tabular-nums text-white">{clock(now)}</strong> {testing ? "no relógio acelerado de teste" : "em Brasília"}</p>
        {!open && <ul className="flex min-w-0 flex-1 gap-2 overflow-x-auto max-sm:order-last max-sm:basis-full">{chips.map((chip) => <li key={chip.key} className="shrink-0"><button type="button" onClick={chip.go} title={`Mostrar ${chip.name} no mapa`} className="flex min-h-11 items-center gap-2 rounded-lg border border-white/10 bg-slate-950/60 px-2.5 text-left hover:border-cyan-300/60"><strong className="text-lg tabular-nums text-emerald-300">{clock(chip.next)}</strong><span className="leading-4"><strong className="block text-white">{chip.name}</strong>{chip.text}</span><Crosshair size={14} className="text-cyan-300" aria-hidden /></button></li>)}</ul>}
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="ml-auto inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-cyan-300/40 px-3 font-semibold text-cyan-100 hover:border-cyan-200">{open ? "Fechar" : <><span className="max-sm:hidden">Ver todos os</span><span className="max-sm:capitalize">horários</span></>} <ChevronDown size={15} className={open ? "rotate-180" : ""} aria-hidden /></button>
      </div>
      {open && <><ul className="mt-2.5 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {lines.map(({ line, x, y, sailing, to, left, exits }) => (
          <li key={line.id} className={card}>
            <div className="mb-1 flex items-start justify-between gap-2"><p className="min-w-0"><strong className="text-sm text-white">{line.name}</strong><br />{sailing ? <>No mar, chega a {nameOf(to)} às {clock(now + left * 60_000)}</> : <>Atracado, vai para {nameOf(to)}</>}</p><button type="button" className={find} onClick={() => onFind(line.via[0], { x, y, name: line.name })}><Crosshair size={13} aria-hidden /> Ver barco</button></div>
            {exits.map((item) => exit(item.from, item.to, item.next, item.times))}
          </li>
        ))}
        {ships.map(({ port, from, to, next, times, here }) => { const [x, y] = embarkAt(port, from); return (
          <li key={port.name + from} className={`${card} border-amber-300/30`}>
            <div className="mb-1 flex items-start justify-between gap-2"><p className="min-w-0"><strong className="flex items-center gap-1 text-sm text-white"><Ship size={14} className="text-amber-300" aria-hidden /> {port.name}</strong>Para {REGIONS[regionOf(to)].name}, {port.coins} moedas{here && ". No cais"}</p><button type="button" className={find} onClick={() => onFind(from, { x, y, name: `Embarque: ${port.name}` })}><Crosshair size={13} aria-hidden /> Ver cais</button></div>
            {exit(from, to, next, times)}
          </li>); })}
      </ul>
      <p className="mt-2 text-slate-400">{lines.length > 0 && (fare ? `Passagem dos barcos da região: ${fare} moedas. ` : "Os barcos da região saem de graça para você. ")}{!whole && "Aqui aparece a próxima saída. Com o Guia dos Portos, a grade do dia inteiro."}</p></>}
    </section>
  );
}
