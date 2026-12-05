"use client";

import { useState, useTransition } from "react";
import type { getPveState } from "@/lib/pve-challenge/service";
import { pveSusAction } from "../actions";
import { Pager, Panel } from "./pve-ui";

type State = Awaited<ReturnType<typeof getPveState>>;

/** Atendimento SUS: mesmo custo e tempo de repouso da Arena Z. */
export function SusPanel({ state, onRefresh, notify }: { state: State; onRefresh: () => Promise<void>; notify: (m: string | null) => void }) {
  const [busy, start] = useTransition();
  const [page, setPage] = useState(0);
  const hurt = state.mascots.filter((m) => m.block?.startsWith("Ferido"));
  if (hurt.length === 0) return null;
  const pages = Math.max(1, Math.ceil(hurt.length / 6));
  const cur = Math.min(page, pages - 1);
  const heal = (ids: string[]) => start(async () => {
    const r = await pveSusAction(ids);
    notify(r.ok ? `${ids.length} mascote${ids.length === 1 ? "" : "s"} atendido${ids.length === 1 ? "" : "s"} no SUS.` : r.error);
    await onRefresh();
  });
  return (
    <Panel className="border-orange-500/30">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-sm font-black text-white">⚠️ Atendimento SUS <span className="text-[11px] font-normal text-slate-400">· {hurt.length} ferido{hurt.length === 1 ? "" : "s"} (derrotas nos desafios mandam a equipe para cá)</span></h3>
        <button disabled={busy} onClick={() => heal(hurt.map((m) => m.id))} className="w-full rounded-lg bg-orange-400 px-3 py-2 text-xs font-black text-slate-950 disabled:opacity-60 sm:w-auto">
          {busy ? "Atendendo…" : `Recuperar todos · ${hurt.length * state.susCost} ZC`}
        </button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {hurt.slice(cur * 6, cur * 6 + 6).map((m) => (
          <div key={m.id} className="flex items-center gap-2 rounded-xl border border-orange-500/20 bg-orange-500/10 p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.sprite} alt="" className="h-10 w-10 shrink-0 object-contain" style={{ imageRendering: "pixelated" }} />
            <p className="min-w-0 flex-1 truncate text-xs font-bold text-orange-100">{m.name} <span className="text-[10px] font-normal text-orange-200/70">Nv. {m.level}</span></p>
            <button disabled={busy} onClick={() => heal([m.id])} className="shrink-0 rounded-lg bg-[#FFCB05] px-2.5 py-1.5 text-[10px] font-black text-slate-950 hover:brightness-110 disabled:opacity-60">SUS · {state.susCost} ZC</button>
          </div>
        ))}
      </div>
      <Pager page={cur} pages={pages} onPage={setPage} className="pt-3" />
    </Panel>
  );
}
