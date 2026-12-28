"use client";

import { useState, useTransition } from "react";
import { JohtoRewardOpening } from "@/app/(app)/torneios/[slug]/admin/_components/johto-reward-opening";
import { JOHTO_BOXES } from "@/lib/johto-reward-boxes";
import { expToNextLevel } from "@/lib/mascot-data";
import { expItemAmount, pveBox } from "@/lib/pve-challenge/config";
import type { getPveState } from "@/lib/pve-challenge/service";
import { pveBuyBoxAction, pveBuyExpAction } from "../actions";
import { ExpPicker } from "./exp-picker";
import { Panel } from "./pve-ui";

type State = Awaited<ReturnType<typeof getPveState>>;
export type ShopBox = { id: string; name: string; subtitle: string; cost: number; items: { label: string; qty: string; chance: number }[] };
const TIER_STYLE = ["border-emerald-400/40 text-emerald-200", "border-sky-400/40 text-sky-200", "border-violet-400/40 text-violet-200", "border-amber-400/50 text-amber-200"];
const TIER_ICON = ["🍬", "🍪", "🍰", "🎂"];
const EXAMPLE_LEVEL = 30;

export function ShopPanel({
  state, boxes, onRefresh, notify,
}: {
  state: State;
  boxes: ShopBox[];
  onRefresh: () => Promise<void>;
  notify: (m: string | null) => void;
}) {
  const [busy, start] = useTransition();
  const [buyTier, setBuyTier] = useState<number | null>(null);
  const [opening, setOpening] = useState<ShopBox | null>(null);
  const openingTier = opening && pveBox(opening.id)?.tier;
  const locked = !!state.run;
  const item = state.expItems.find((i) => i.tier === buyTier) ?? null;
  const done = (fn: () => Promise<void>) => start(async () => { await fn(); await onRefresh(); });

  return (
    <div className="space-y-4">
      {locked && <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">🔒 A loja abre quando o desafio terminar.</p>}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-black/40 px-4 py-2">
        <span className="text-xs font-bold text-slate-300">Seu saldo</span>
        <span className="text-xl font-black text-amber-300">🪙 {state.coins}</span>
      </div>

      <Panel>
        <h3 className="text-sm font-black uppercase tracking-widest text-slate-300">Itens de experiência</h3>
        <p className="mb-3 mt-1 text-xs text-slate-400">Cada item dá ao mascote escolhido uma <b>porcentagem do EXP que falta para o próximo nível</b>. Você pode comprar <b>cada item 1 vez por dia</b> (renova à meia-noite, BRT) e o EXP é usado no ato, em qualquer mascote da conta. As moedas podem ser guardadas: gaste hoje ou junte para as caixas.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {state.expItems.map((i, idx) => (
            <div key={i.tier} className={`pve-anim flex flex-col rounded-2xl border bg-black/30 p-3 ${TIER_STYLE[idx]}`} style={{ animation: `pveFadeUp .4s ease-out ${idx * 70}ms both` }}>
              <p className="text-3xl" style={{ animation: "pveFloat 3.2s ease-in-out infinite" }}>{TIER_ICON[idx]}</p>
              <p className="mt-1 text-sm font-black text-white">{i.name}</p>
              <p className="mt-1 text-[12px] leading-snug text-slate-300">Dá <b className="text-white">{Math.round(i.pct * 100)}%</b> do EXP que falta para o próximo nível{i.pct > 1 ? " (pode subir vários níveis de uma vez)" : ""}.</p>
              <p className="mt-1 text-[11px] text-slate-400">Ex.: mascote Nv. {EXAMPLE_LEVEL} recebe ≈ <b className="text-slate-200">{expItemAmount(i.tier, expToNextLevel(EXAMPLE_LEVEL)).toLocaleString("pt-BR")} EXP</b>.</p>
              <button disabled={busy || locked || i.boughtToday || state.coins < i.cost} onClick={() => setBuyTier(buyTier === i.tier ? null : i.tier)} className="mt-auto rounded-lg bg-amber-400 px-2 py-2 text-xs font-black text-black disabled:opacity-35">
                <span className="mt-2 block">{i.boughtToday ? "Já comprado hoje ✓" : buyTier === i.tier ? "Escolhendo mascote…" : `Comprar e usar · ${i.cost} 🪙`}</span>
              </button>
            </div>
          ))}
        </div>
      </Panel>

      {item && !locked && (
        <ExpPicker
          tier={item.tier} mascots={state.mascots} busy={busy}
          title={`Quem recebe o ${item.name}? (custa ${item.cost} 🪙)`} hint="Escolher o mascote conclui a compra na hora."
          onClose={() => setBuyTier(null)}
          onPick={(m) => done(async () => {
            const r = await pveBuyExpAction(item.tier, m.id);
            notify(r.ok ? `+${r.data.toLocaleString("pt-BR")} EXP para ${m.name}.` : r.error);
            setBuyTier(null);
          })}
        />
      )}

      <Panel>
        <h3 className="text-sm font-black uppercase tracking-widest text-slate-300">Caixas de recompensa</h3>
        <p className="mb-3 mt-1 text-xs text-slate-400">Ao comprar, a caixa abre na hora e cada item abaixo é sorteado separadamente, com a chance indicada. A quantidade varia dentro da faixa mostrada.</p>
        <div className="grid gap-3 lg:grid-cols-2">
          {boxes.map((b, idx) => (
            <div key={b.id} className={`pve-anim flex flex-col rounded-2xl border bg-gradient-to-br p-4 ${idx === 0 ? "border-sky-400/40 from-sky-500/20" : "border-violet-400/40 from-violet-500/20"} to-transparent`} style={{ animation: `pveFadeUp .4s ease-out ${idx * 80}ms both` }}>
              <div className="flex items-center gap-3">
                <span className="text-4xl" style={{ animation: "pveFloat 2.8s ease-in-out infinite" }}>🎁</span>
                <div className="min-w-0 flex-1"><p className="font-black text-white">{b.name}</p><p className="text-[11px] text-slate-400">{b.subtitle}</p></div>
              </div>
              <ul className="my-3 space-y-1 rounded-xl bg-black/30 p-2 text-[12px] text-slate-200">
                {b.items.map((it) => (
                  <li key={it.label} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{it.qty}× {it.label}</span>
                    <span className={`shrink-0 font-bold ${it.chance >= 100 ? "text-emerald-300" : it.chance >= 60 ? "text-sky-300" : "text-amber-300"}`}>{it.chance >= 100 ? "garantido" : `${it.chance}%`}</span>
                  </li>
                ))}
              </ul>
              <button disabled={busy || locked || state.coins < b.cost} onClick={() => setOpening(b)} className="mt-auto w-full rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-black disabled:opacity-35">Comprar e abrir · {b.cost} 🪙</button>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-slate-500">As moedas PvE são guardadas de um dia para o outro (sem validade); só o ganho diário é limitado.</p>
      </Panel>

      {opening && openingTier && (
        <JohtoRewardOpening
          title={opening.name} message={opening.subtitle} color={JOHTO_BOXES[openingTier].color} tier={openingTier}
          texts={{ eyebrow: "DESAFIOS PVE · LOJA", sealed: `Ao abrir, você gasta ${opening.cost.toLocaleString("pt-BR")} moedas PvE.`, summaryTitle: "Prêmios garantidos!" }}
          loadRewards={async () => {
            const r = await pveBuyBoxAction(opening.id);
            if (!r.ok) throw new Error(r.error);
            // O aviso na página fica como registro, mesmo que a janela seja fechada antes do fim.
            notify(`Caixa aberta: ${r.data.map((x) => `${x.quantity}× ${x.label}`).join(", ") || "vazia"}`);
            return r.data;
          }}
          onClose={() => { setOpening(null); void onRefresh(); }}
        />
      )}
    </div>
  );
}
