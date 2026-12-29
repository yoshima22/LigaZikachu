"use client";

import { useEffect, useRef, useState } from "react";
import { Coins, Handshake, Lock, LockOpen, Minus, Plus } from "lucide-react";
import { BALL_SIZE, ITEMS, iconUrl, isBall, type ItemId } from "@/lib/world-map/content";
import { ballCount, bagCount, bagSize, type Offer } from "@/lib/world-map/game";
import { nameOf } from "@/lib/world-map/map";
import type { Traveler } from "./travelers";
import type { Game } from "./use-game";
import { BUTTON, FIELD, MAIN_BUTTON } from "./ui";

const entries = (offer: Offer) => Object.entries(offer.items) as [ItemId, number][];
const worth = (offer: Offer) => offer.coins + entries(offer).reduce((sum, [id, amount]) => sum + ITEMS[id].price * amount, 0);
const randomOffer = (): Offer => {
  const ids = (Object.keys(ITEMS) as ItemId[]).filter((id) => id !== "masterbola"), items: Offer["items"] = {};
  for (let i = 0; i < 1 + Math.floor(Math.random() * 2); i++) items[ids[Math.floor(Math.random() * ids.length)]] = 1 + Math.floor(Math.random() * 2);
  return { items, coins: Math.random() < 0.3 ? 20 + Math.floor(Math.random() * 5) * 10 : 0 };
};

function Side({ title, offer, locked, confirmed }: { title: string; offer: Offer; locked: boolean; confirmed: boolean }) {
  return (
    <section className={`rounded-2xl border p-4 ${confirmed ? "border-yellow-300/50 bg-yellow-300/5" : locked ? "border-green-400/40 bg-green-400/5" : "border-slate-700 bg-slate-950/50"}`}>
      <h3 className="flex items-center justify-between gap-2 font-bold text-white">{title}<span className={`rounded-full px-2 py-1 text-[11px] ${confirmed ? "bg-yellow-300/20 text-yellow-200" : locked ? "bg-green-500/15 text-green-300" : "bg-slate-800 text-slate-300"}`}>{confirmed ? "Confirmado" : locked ? "Travado" : "Editando"}</span></h3>
      <ul className="mt-2 space-y-1 text-xs">{/* eslint-disable-next-line @next/next/no-img-element */}
        {entries(offer).map(([id, amount]) => <li key={id} className="flex items-center gap-2"><img src={iconUrl(id)} alt="" className="h-8 w-8 [image-rendering:pixelated]" /><span><strong className="text-slate-100">{ITEMS[id].name} x{amount}</strong><span className="block text-slate-400">{ITEMS[id].text}</span></span></li>)}{offer.coins > 0 && <li className="font-bold text-amber-200">{offer.coins} moedas</li>}{!worth(offer) && <li className="text-slate-400">Nada na mesa.</li>}</ul>
    </section>
  );
}

/** Mesma sequência da mesa de negociação do bazar: montar, travar, e só então confirmar. Qualquer mudança desfaz os aceites. */
export function TradeDialog({ player, game, onClose }: { player: Traveler; game: Game; onClose: () => void }) {
  const { save, dispatch } = game, dialog = useRef<HTMLDialogElement>(null);
  const [mine, setMine] = useState<Offer>({ items: {}, coins: 0 }), [theirs, setTheirs] = useState(randomOffer);
  const [locked, setLocked] = useState(false), [theirLock, setTheirLock] = useState(false), [confirmed, setConfirmed] = useState(false);
  const [word, setWord] = useState("Isto é o que eu tenho para trocar.");
  useEffect(() => { dialog.current?.showModal(); }, []);
  // O outro lado é simulado: aceita se receber perto do que oferece.
  useEffect(() => {
    if (!locked || theirLock) return;
    const timer = window.setTimeout(() => { if (worth(mine) >= worth(theirs) * 0.9) { setTheirLock(true); setWord("Por mim, fechado. Travei a minha oferta."); } else setWord("Ainda acho pouco. Destrave e coloque algo a mais."); }, 1200);
    return () => window.clearTimeout(timer);
  }, [locked, theirLock, mine, theirs]);
  const latest = useRef({ dispatch, mine, theirs });
  latest.current = { dispatch, mine, theirs };
  useEffect(() => {
    if (!confirmed) return;
    const timer = window.setTimeout(() => { const { dispatch: send, mine: give, theirs: get } = latest.current; if (send({ type: "trade", give, get })) dialog.current?.close(); else { setConfirmed(false); setLocked(false); setTheirLock(false); } }, 1200);
    return () => window.clearTimeout(timer);
  }, [confirmed]);

  const unlock = () => { setLocked(false); setTheirLock(false); setWord("Certo, vamos rever."); };
  const put = (id: ItemId, by: number) => setMine((old) => { const amount = Math.min(save.bag[id] ?? 0, Math.max(0, (old.items[id] ?? 0) + by)), items = { ...old.items }; if (amount) items[id] = amount; else delete items[id]; return { ...old, items }; });
  const size = (offer: Offer, balls: boolean) => entries(offer).reduce((sum, [id, amount]) => sum + (isBall(id) === balls ? amount : 0), 0);
  const room = Math.min(bagSize(save) - bagCount(save) + size(mine, false) - size(theirs, false), BALL_SIZE - ballCount(save) + size(mine, true) - size(theirs, true));

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="trade-title" className="!m-auto w-[min(94vw,760px)] rounded-3xl border border-cyan-400/30 bg-slate-950 p-0 text-sm text-slate-300 backdrop:bg-black/70">
      <header className="flex items-center gap-4 border-b border-cyan-400/20 bg-gradient-to-br from-cyan-500/10 to-purple-500/10 p-5"><span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-cyan-400/30 bg-cyan-400/10 text-cyan-200"><Handshake size={30} /></span><div><h2 id="trade-title" className="text-xl font-black text-white">Mesa de troca com {player.name}</h2><p className="text-xs text-slate-400">{nameOf(save.at)}. Só itens e moedas deste modo, direto da mochila.</p></div></header>
      <div className="space-y-4 p-5">
        <p role="status" className="rounded-lg bg-white/5 px-3 py-2"><strong className="text-cyan-200">{player.name}:</strong> {word}</p>
        <div className="grid gap-3 sm:grid-cols-2"><Side title="Sua oferta" offer={mine} locked={locked} confirmed={confirmed} /><Side title={`Oferta de ${player.name}`} offer={theirs} locked={theirLock} confirmed={false} /></div>
        {!locked ? (
          <section className="space-y-2 rounded-2xl border border-blue-500/25 bg-blue-500/5 p-4 text-xs">
            <h3 className="text-sm font-bold text-blue-200">Monte sua oferta</h3>
            {(Object.entries(save.bag) as [ItemId, number][]).map(([id, amount]) => <div key={id} className="flex items-center justify-between gap-2"><span className="text-slate-100">{ITEMS[id].name} <span className="text-slate-400">({amount} na mochila)</span></span><span className="flex items-center gap-2"><button type="button" aria-label={`Tirar ${ITEMS[id].name}`} className={BUTTON} disabled={!mine.items[id]} onClick={() => put(id, -1)}><Minus size={14} /></button><span className="w-4 text-center tabular-nums">{mine.items[id] ?? 0}</span><button type="button" aria-label={`Pôr ${ITEMS[id].name}`} className={BUTTON} disabled={(mine.items[id] ?? 0) >= amount} onClick={() => put(id, 1)}><Plus size={14} /></button></span></div>)}
            {!bagCount(save) && !ballCount(save) && <p>Sua mochila está vazia. Você ainda pode oferecer moedas.</p>}
            <label className="flex items-center gap-2"><Coins size={14} className="text-amber-300" /> Moedas <input type="number" min={0} max={save.coins} value={mine.coins || ""} placeholder="0" onChange={(event) => setMine({ ...mine, coins: Math.min(save.coins, Math.max(0, Math.floor(Number(event.target.value)) || 0)) })} className={`${FIELD} w-28`} /> de {save.coins}</label>
            {room < 0 && <p className="text-amber-200">Não cabe na mochila: libere {-room} de espaço.</p>}
            <div className="flex flex-wrap gap-2"><button type="button" disabled={!worth(mine) || room < 0} className={`${MAIN_BUTTON} flex-1`} onClick={() => setLocked(true)}><Lock size={15} /> 1. Travar minha oferta</button><button type="button" className={BUTTON} onClick={() => { setTheirs(randomOffer()); setWord("E que tal isto?"); }}>Pedir outra oferta</button></div>
          </section>
        ) : (
          <div className="flex flex-wrap gap-2"><button type="button" disabled={!theirLock || confirmed} className={`${MAIN_BUTTON} flex-1`} onClick={() => setConfirmed(true)}>{confirmed ? `Aguardando ${player.name} confirmar` : theirLock ? "2. Confirmar a troca" : `Aguardando ${player.name} travar`}</button><button type="button" disabled={confirmed} className={BUTTON} onClick={unlock}><LockOpen size={15} /> Destravar</button></div>
        )}
        <button type="button" disabled={confirmed} className={`${BUTTON} w-full`} onClick={() => dialog.current?.close()}>Cancelar negociação</button>
      </div>
    </dialog>
  );
}
