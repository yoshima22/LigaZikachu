"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { expToNextLevel } from "@/lib/mascot-data";
import { expItemAmount } from "@/lib/pve-challenge/config";
import type { PveMascotCard } from "@/lib/pve-challenge/service";
import { Pager, Panel } from "./pve-ui";

/** Escolha do mascote que recebe o EXP (qualquer mascote da conta, esteja ou não na equipe). */
export function ExpPicker({ tier, title, hint, mascots, busy, onPick, onClose }: {
  tier: number; title: string; hint?: string; mascots: PveMascotCard[]; busy: boolean;
  onPick: (m: PveMascotCard) => void; onClose?: () => void;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mascots.filter((m) => !q || m.name.toLowerCase().includes(q) || m.species.toLowerCase().includes(q));
  }, [mascots, search]);
  const pages = Math.max(1, Math.ceil(list.length / 8));
  const cur = Math.min(page, pages - 1);
  return (
    <Panel className="border-amber-400/30">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black text-white">{title}</p>
          {hint && <p className="text-[11px] text-slate-400">{hint}</p>}
        </div>
        <div className="relative w-full min-w-[160px] sm:w-56">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-slate-500" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Buscar mascote…" className="w-full rounded-lg border border-slate-700 bg-black/40 py-2 pl-8 pr-2 text-xs text-white outline-none" />
        </div>
        {onClose && <button onClick={onClose} className="rounded-lg border border-slate-600 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800">Cancelar</button>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {list.slice(cur * 8, cur * 8 + 8).map((m) => (
          <button key={m.id} disabled={busy} onClick={() => onPick(m)}
            className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 p-2 text-left transition hover:border-amber-400/50 hover:bg-white/5 disabled:opacity-50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.sprite} alt="" className="h-10 w-10 shrink-0 object-contain" style={{ imageRendering: "pixelated" }} />
            <span className="min-w-0"><span className="block truncate text-xs font-bold text-white">{m.name}</span><span className="text-[10px] text-slate-400">Nv. {m.level} · +{expItemAmount(tier, expToNextLevel(m.level)).toLocaleString("pt-BR")} EXP</span></span>
          </button>
        ))}
        {list.length === 0 && <p className="col-span-full py-4 text-center text-xs text-slate-500">Nenhum mascote encontrado.</p>}
      </div>
      <Pager page={cur} pages={pages} onPage={setPage} className="pt-3" />
    </Panel>
  );
}
