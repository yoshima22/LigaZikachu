"use client";

import { useMemo, useState, useTransition } from "react";
import { Search } from "lucide-react";
import { expToNextLevel } from "@/lib/mascot-data";
import { expItemAmount } from "@/lib/pve-challenge/config";
import type { PveMascotCard, getPveState } from "@/lib/pve-challenge/service";
import { pveBuyBoxAction, pveBuyExpAction, pveUseExpAction } from "../actions";
import { Pager, Panel, Pill } from "./pve-ui";

type State = Awaited<ReturnType<typeof getPveState>>;
const TIER_STYLE = ["border-emerald-400/40 text-emerald-200", "border-sky-400/40 text-sky-200", "border-violet-400/40 text-violet-200", "border-amber-400/50 text-amber-200"];
const TIER_ICON = ["🍬", "🍪", "🍰", "🎂"];

export function ShopPanel({
  state, boxes, onRefresh, notify,
}: {
  state: State;
  boxes: { id: string; name: string; cost: number }[];
  onRefresh: () => Promise<void>;
  notify: (m: string | null) => void;
}) {
  const [busy, start] = useTransition();
  const [useTier, setUseTier] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const locked = !!state.run;

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.mascots.filter((m) => !q || m.name.toLowerCase().includes(q));
  }, [state.mascots, search]);
  const pages = Math.max(1, Math.ceil(list.length / 8));
  const cur = Math.min(page, pages - 1);

  const buy = (fn: () => Promise<void>) => start(async () => { await fn(); await onRefresh(); });

  return (
    <div className="space-y-4">
      {locked && <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">🔒 A loja abre quando o desafio terminar.</p>}

      <Panel>
        <h3 className="mb-3 text-sm font-black uppercase tracking-widest text-slate-300">Itens de experiência</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {state.expItems.map((i, idx) => (
            <div key={i.tier} className={`pve-anim rounded-2xl border bg-black/30 p-3 ${TIER_STYLE[idx]}`} style={{ animation: `pveFadeUp .4s ease-out ${idx * 70}ms both` }}>
              <p className="text-3xl" style={{ animation: "pveFloat 3.2s ease-in-out infinite" }}>{TIER_ICON[idx]}</p>
              <p className="mt-1 text-sm font-black text-white">{i.name}</p>
              <p className="text-[11px] text-slate-400">{Math.round(i.pct * 100)}% do EXP do próximo nível</p>
              <p className="mt-1 text-[11px]">Você tem <b className="text-white">{i.qty}</b></p>
              <div className="mt-2 flex gap-1.5">
                <button disabled={busy || locked || state.coins < i.cost} onClick={() => buy(async () => { const r = await pveBuyExpAction(i.tier); notify(r.ok ? `Comprou ${i.name}.` : r.error); })} className="flex-1 rounded-lg bg-amber-400 px-2 py-1.5 text-xs font-black text-black disabled:opacity-35">{i.cost} 🪙</button>
                <button disabled={i.qty < 1} onClick={() => { setUseTier(useTier === i.tier ? null : i.tier); setPage(0); }} className="rounded-lg border border-slate-600 px-2 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-30">Usar</button>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {useTier && (
        <Panel className="border-amber-400/30" >
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <p className="text-sm font-black text-white">Escolha o mascote para o Item de EXP {useTier}</p>
            <div className="relative ml-auto min-w-[160px]">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-slate-500" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Buscar…" className="w-full rounded-lg border border-slate-700 bg-black/40 py-2 pl-8 pr-2 text-xs text-white outline-none" />
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {list.slice(cur * 8, cur * 8 + 8).map((m: PveMascotCard) => (
              <button key={m.id} disabled={busy} onClick={() => buy(async () => { const r = await pveUseExpAction(useTier, m.id); notify(r.ok ? `+${r.data} EXP em ${m.name}.` : r.error); })}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 p-2 text-left transition hover:border-amber-400/50 hover:bg-white/5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.sprite} alt="" className="h-10 w-10 object-contain" style={{ imageRendering: "pixelated" }} />
                <span className="min-w-0"><span className="block truncate text-xs font-bold text-white">{m.name}</span><span className="text-[10px] text-slate-400">Nv. {m.level} · +{expItemAmount(useTier, expToNextLevel(m.level))} EXP</span></span>
              </button>
            ))}
          </div>
          <Pager page={cur} pages={pages} onPage={setPage} className="pt-3" />
        </Panel>
      )}

      <Panel>
        <h3 className="mb-3 text-sm font-black uppercase tracking-widest text-slate-300">Caixas de recompensa</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {boxes.map((b, idx) => (
            <div key={b.id} className={`pve-anim flex items-center gap-3 rounded-2xl border bg-gradient-to-br p-4 ${idx === 0 ? "border-sky-400/40 from-sky-500/20" : "border-violet-400/40 from-violet-500/20"} to-transparent`} style={{ animation: `pveFadeUp .4s ease-out ${idx * 80}ms both` }}>
              <span className="text-4xl" style={{ animation: "pveFloat 2.8s ease-in-out infinite" }}>🎁</span>
              <div className="min-w-0 flex-1">
                <p className="font-black text-white">{b.name}</p>
                <p className="text-[11px] text-slate-400">Mesmas tabelas das caixas de Johto</p>
              </div>
              <button disabled={busy || locked || state.coins < b.cost} onClick={() => buy(async () => {
                const r = await pveBuyBoxAction(b.id);
                notify(r.ok ? `Caixa aberta: ${r.data.map((x) => `${x.quantity}× ${x.label}`).join(", ") || "vazia"}` : r.error);
              })} className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-black text-black disabled:opacity-35">{b.cost} 🪙</button>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-slate-500"><Pill className="border-slate-600 text-slate-300">Saldo</Pill> persistente: o que sobra fica para as próximas compras.</p>
      </Panel>
    </div>
  );
}
