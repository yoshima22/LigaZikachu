"use client";

import { useState, useTransition } from "react";
import type { getPveState } from "@/lib/pve-challenge/service";
import { pveUseExpAction } from "../actions";
import { ExpPicker } from "./exp-picker";
import { Panel } from "./pve-ui";

type State = Awaited<ReturnType<typeof getPveState>>;

/** EXP ganho em desafios não fica guardado: precisa ser distribuído agora para começar outro desafio. */
export function PendingExp({ state, onRefresh, notify }: { state: State; onRefresh: () => Promise<void>; notify: (m: string | null) => void }) {
  const [busy, start] = useTransition();
  const [tier, setTier] = useState<number | null>(null);
  const pending = state.expItems.filter((i) => i.qty > 0);
  if (pending.length === 0) return null;
  const sel = pending.find((i) => i.tier === tier) ?? pending[0];
  return (
    <div className="space-y-3">
      <Panel className="border-amber-400/50 bg-amber-400/10">
        <p className="text-sm font-black text-amber-100">🎁 Você ganhou EXP para distribuir</p>
        <p className="mt-0.5 text-xs text-amber-100/80">Esse EXP não fica guardado: escolha agora qual mascote da conta recebe (ele não precisa ter participado). Enquanto houver EXP pendente, não dá para iniciar outro desafio.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {pending.map((i) => (
            <button key={i.tier} onClick={() => setTier(i.tier)} className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${sel.tier === i.tier ? "border-amber-300 bg-amber-300 text-black" : "border-amber-300/40 text-amber-100"}`}>{i.name} × {i.qty}</button>
          ))}
        </div>
      </Panel>
      <ExpPicker
        tier={sel.tier} mascots={state.mascots} busy={busy}
        title={`Quem recebe o ${sel.name}?`} hint={`Dá ${Math.round(sel.pct * 100)}% do EXP que falta para o próximo nível.`}
        onPick={(m) => start(async () => { const r = await pveUseExpAction(sel.tier, m.id); notify(r.ok ? `+${r.data.toLocaleString("pt-BR")} EXP para ${m.name}.` : r.error); await onRefresh(); })}
      />
    </div>
  );
}
