"use client";

import { useEffect, useRef } from "react";
import { Anchor, Check, Coins, Lock as LockIcon, PawPrint, X } from "lucide-react";
import { TypeBadges } from "@/components/mascot/type-badges";
import { KEYS, REGIONS, iconUrl, soldAt, type Lock, type RegionId } from "@/lib/world-map/content";
import { badgesIn, fareOf, type Save } from "@/lib/world-map/game";
import { isRevealed, nameOf, regionOf } from "@/lib/world-map/map";
import { Pixel } from "./talk";
import { PlaceLink } from "./ui";

/** Tudo que abre um caminho fechado. Basta uma das opções. */
export function LockWays({ lock, region, save, onLocate }: { lock: Lock; region: RegionId; save: Save; onLocate: (id: string) => void }) {
  const { key, types, boat } = lock, shop = key && soldAt(key, region), fare = fareOf(save);
  const fog = shop && !isRevealed(shop, badgesIn(save, regionOf(shop))) ? REGIONS[regionOf(shop)].zones.find((zone) => zone.places.includes(shop)) : undefined;
  const row = "flex items-center gap-2.5 rounded-lg border border-white/10 bg-white/5 p-2", count = [key, types, boat].filter(Boolean).length;
  return (
    <div className="space-y-1.5 text-xs leading-5 text-slate-200">
      <p className="font-semibold text-white">{count > 1 ? "Para abrir, basta um destes:" : "Para abrir, você precisa de:"}</p>
      {key && shop && <div className={row}><Pixel src={iconUrl(key)} /><p className="min-w-0"><strong className="text-white">{KEYS[key].name}</strong>: <Coins size={12} className="inline text-amber-300" aria-hidden /> {KEYS[key].price} moedas em <PlaceLink id={shop} onLocate={onLocate} />.{fog ? <span className="block text-amber-200">A cidade aparece ao vencer {REGIONS[regionOf(shop)].gyms[fog.badges - 1].name}.</span> : save.coins >= KEYS[key].price ? <span className="block text-emerald-300"><Check size={12} className="inline" aria-hidden /> Você já tem moedas para comprar.</span> : <span className="block text-slate-400">Faltam {KEYS[key].price - save.coins} moedas.</span>}</p></div>}
      {types && <div className={row}><PawPrint size={22} className="mx-1.5 shrink-0 text-emerald-300" aria-hidden /><div className="min-w-0"><p>Um mascote destes tipos no time, com vida:</p><TypeBadges types={types} /></div></div>}
      {boat && <div className={row}><Anchor size={22} className="mx-1.5 shrink-0 text-cyan-300" aria-hidden /><p>Barco ou balsa: {fare} moedas. Você tem {save.coins}.</p></div>}
    </div>
  );
}

/** Ficha que abre ao tocar num cadeado do mapa. */
export function LockCard({ lock, ends, region, save, style, onLocate, onClose }: { lock: Lock; ends: [string, string]; region: RegionId; save: Save; style: React.CSSProperties; onLocate: (id: string) => void; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => { close.current?.focus({ preventScroll: true }); }, [lock]);
  return (
    <section role="dialog" aria-label={`Caminho fechado entre ${nameOf(ends[0])} e ${nameOf(ends[1])}`} style={style} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") onClose(); }} className="absolute z-20 w-72 cursor-default rounded-2xl border border-red-300/60 bg-slate-950/95 p-3 shadow-2xl shadow-black/60">
      <div className="mb-2 flex items-start gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-red-500/20 text-red-200"><LockIcon size={15} aria-hidden /></span>
        <div className="min-w-0 flex-1"><h3 className="text-sm font-bold leading-5 text-white">{lock.reason}</h3><p className="text-xs text-slate-400">{nameOf(ends[0])} a {nameOf(ends[1])}</p></div>
        <button ref={close} type="button" aria-label="Fechar" onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-white/10"><X size={16} /></button>
      </div>
      <LockWays lock={lock} region={region} save={save} onLocate={onLocate} />
    </section>
  );
}
