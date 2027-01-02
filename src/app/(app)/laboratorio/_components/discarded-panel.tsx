"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { PERSONALITY_LABEL } from "@/lib/mascot-data";
import { getDiscardedMascotsAction, undoDiscardAction } from "../actions";
import { UNDO_DISCARD_COST } from "../dust";
import { CodeChip, EggChip, StatStrip, TagChip } from "./mascot-chips";
import { RatingBadge } from "./mascot-analyzer";

type DiscardedPage = Awaited<ReturnType<typeof getDiscardedMascotsAction>>;
type Restored = Extract<Awaited<ReturnType<typeof undoDiscardAction>>, { ok: true }>["mascot"];

export function DiscardedPanel({ dust, onRestored, onError }: { dust: number; onRestored: (mascot: Restored) => void; onError: (message: string) => void }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState<DiscardedPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const load = useCallback(async (target: number) => {
    try {
      const next = await getDiscardedMascotsAction(target);
      setData(next);
      setPage(next.page);
      setFailed(false);
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(0); }, [load]);

  const undo = (id: string) => start(async () => {
    try {
      const res = await undoDiscardAction(id);
      if (res.ok) onRestored(res.mascot);
      else onError(res.error);
    } catch { onError("Não foi possível desfazer o descarte. Tente de novo."); }
    await load(page);
  });

  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-border bg-slate-900/60 px-4 py-3 text-xs leading-relaxed text-slate-300">
        Descartou sem querer? Traga o mascote de volta por <strong className="text-[#FFCB05]">🧫 {UNDO_DISCARD_COST} Pó de Criação</strong>, com nível, atributos e laços.
        À <strong className="text-white">meia-noite (horário de Brasília)</strong> todos desta lista somem para sempre.
      </p>

      {failed ? (
        <div className="py-8 text-center text-sm text-slate-400">
          Não foi possível carregar os descartados.
          <button type="button" onClick={() => void load(page)} className="ml-2 font-semibold text-[#FFCB05] underline">Tentar de novo</button>
        </div>
      ) : !data ? (
        <Loader2 size={20} className="mx-auto my-10 animate-spin text-slate-500" aria-label="Carregando" />
      ) : data.mascots.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">Nenhum mascote descartado hoje.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {data.mascots.map((m) => (
            <div key={m.id} className="relative flex flex-col items-center gap-1 rounded-2xl border border-border bg-slate-900 p-3 text-center">
              {m.ivRating && <span className="absolute right-1.5 top-1.5"><RatingBadge rating={m.ivRating} size="sm" /></span>}
              <span className="absolute left-1.5 top-1.5"><TagChip tag={m.performanceTag} /></span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" decoding="async" src={m.spriteUrl} alt="" className="mt-3 h-14 w-14 object-contain" />
              <p className="line-clamp-1 text-xs font-bold text-white">{m.nickname || m.name}{m.isShiny ? " ✨" : ""}</p>
              <p className="flex items-center gap-1 text-[10px] text-slate-500">Lv.{m.level} <CodeChip id={m.id} /></p>
              <p className="text-[9px] text-slate-500">{PERSONALITY_LABEL[m.personality] ?? m.personality}</p>
              <EggChip origin={m.eggOrigin} />
              <StatStrip stats={m.stats} />
              <button
                type="button"
                onClick={() => undo(m.id)}
                disabled={pending || dust < UNDO_DISCARD_COST}
                className="mt-auto flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FFCB05] px-2 py-2 text-xs font-bold text-[#1A1A2E] hover:bg-[#FFD700] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Undo2 size={13} /> Desfazer · 🧫 {UNDO_DISCARD_COST}
              </button>
            </div>
          ))}
        </div>
      )}
      {data && data.mascots.length > 0 && dust < UNDO_DISCARD_COST && (
        <p className="text-center text-xs text-red-300">Você tem 🧫 {dust} e precisa de {UNDO_DISCARD_COST} para desfazer.</p>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <button type="button" onClick={() => start(() => load(page - 1))} disabled={pending || page === 0}
            className="rounded-lg px-3 py-1.5 hover:bg-slate-800 disabled:opacity-30">← Anterior</button>
          <span>{page + 1} / {data.totalPages} · {data.total} mascotes</span>
          <button type="button" onClick={() => start(() => load(page + 1))} disabled={pending || page >= data.totalPages - 1}
            className="rounded-lg px-3 py-1.5 hover:bg-slate-800 disabled:opacity-30">Próximo →</button>
        </div>
      )}
    </div>
  );
}
