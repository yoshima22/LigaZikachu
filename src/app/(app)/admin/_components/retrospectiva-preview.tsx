"use client";

import { useState, useTransition } from "react";
import { RetrospectivaViewer } from "@/components/retrospectiva/retrospectiva-viewer";
import type { Retrospectiva } from "@/lib/retrospectiva";
import { previewRetrospectiva } from "../retrospectiva-actions";

export function RetrospectivaPreview({ players }: { players: { id: string; displayName: string }[] }) {
  const [playerId, setPlayerId] = useState("");
  const [data, setData] = useState<Retrospectiva | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function open() {
    setError("");
    start(async () => {
      const r = await previewRetrospectiva(playerId).catch(() => null);
      if (r) setData(r); else setError("Não foi possível montar a retrospectiva deste jogador.");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select value={playerId} onChange={(e) => setPlayerId(e.target.value)} className="rounded-xl border border-border bg-slate-950 px-3 py-2 text-sm text-slate-200">
        <option value="">Escolha um jogador…</option>
        {players.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
      </select>
      <button type="button" disabled={!playerId || pending} onClick={open} className="rounded-xl border border-[#FFCB05]/40 bg-[#FFCB05]/10 px-4 py-2 text-sm font-semibold text-[#FFCB05] hover:bg-[#FFCB05]/20 disabled:opacity-40">
        {pending ? "Carregando…" : "🎞️ Preview da retrospectiva"}
      </button>
      {error && <span className="text-xs text-red-400">{error}</span>}
      {data && <RetrospectivaViewer data={data} onClose={() => setData(null)} />}
    </div>
  );
}
