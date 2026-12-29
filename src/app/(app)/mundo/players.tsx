"use client";

import { useState } from "react";
import { Handshake } from "lucide-react";
import { TrainerCanvas } from "@/components/trainer/trainer-canvas";
import { isCity, type Save } from "@/lib/world-map/game";
import { nameOf } from "@/lib/world-map/map";
import { Sprite } from "./mascot-card";
import type { Traveler } from "./travelers";
import { BUTTON, MAIN_BUTTON, duration } from "./ui";

const PER_PAGE = 6;
const where = (player: Traveler, now: number) => (player.trip ? `De ${nameOf(player.at)} para ${nameOf(player.trip.to)}, chega em ${duration(player.trip.minutes - (now - player.since) / 60_000)}` : `Em ${nameOf(player.at)}`);

export function PlayerList({ players, now, onOpen }: { players: Traveler[]; now: number; onOpen: (id: string) => void }) {
  const [wanted, setPage] = useState(0), pages = Math.max(1, Math.ceil(players.length / PER_PAGE)), page = Math.min(wanted, pages - 1);
  if (!players.length) return <p>Ninguém no momento.</p>;
  return (
    <>
      <ul className="space-y-1.5">{players.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map((player) => (
        <li key={player.id}><button type="button" onClick={() => onOpen(player.id)} className="flex w-full items-center gap-2 rounded-lg border border-slate-800 px-2 py-1 text-left hover:border-slate-500"><TrainerCanvas trainer={player.trainer} className="h-10 w-10" /><span className="min-w-0"><strong className="block text-sm text-cyan-200 underline underline-offset-2">{player.name}</strong><span className="block truncate text-slate-400">{player.trip ? where(player, now) : `${player.badges} de 8 insígnias`}</span></span></button></li>
      ))}</ul>
      {pages > 1 && <div className="mt-2 flex items-center justify-between gap-2"><button type="button" className={BUTTON} disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button><span>{page + 1} de {pages}</span><button type="button" className={BUTTON} disabled={page === pages - 1} onClick={() => setPage(page + 1)}>Próxima</button></div>}
    </>
  );
}

export function PlayerCard({ player, save, now, onTrade }: { player: Traveler; save: Save; now: number; onTrade: () => void }) {
  const together = !save.trip && !player.trip && save.at === player.at, reason = !together ? "Para trocar, os dois precisam estar parados na mesma cidade." : !isCity(save.at) ? "Trocas só podem ser feitas dentro de uma cidade." : null;
  return (
    <div className="space-y-3 text-xs text-slate-300">
      <div className="flex items-center gap-3"><TrainerCanvas trainer={player.trainer} animated className="h-24 w-24" /><div><h2 className="text-lg font-bold text-white">{player.name}</h2><p>{where(player, now)}</p><p>{player.badges} de 8 insígnias</p><p className="text-slate-400">Jogador de exemplo</p></div></div>
      <div><h3 className="font-semibold text-white">Time</h3><ul className="mt-1 grid grid-cols-3 gap-2">{player.team.map((mascot) => <li key={mascot.id} className="rounded-lg border border-slate-800 p-1 text-center"><Sprite mascot={mascot} className="mx-auto h-12 w-12" /><span className="block truncate text-slate-100">{mascot.name}</span>Nv. {mascot.level}</li>)}</ul></div>
      <button type="button" disabled={reason !== null} onClick={onTrade} className={`${MAIN_BUTTON} w-full`}><Handshake size={16} /> Abrir mesa de troca</button>
      {reason && <p className="text-slate-400">{reason}</p>}
    </div>
  );
}
