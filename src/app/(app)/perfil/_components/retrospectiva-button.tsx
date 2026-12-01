"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { RetrospectivaViewer } from "@/components/retrospectiva/retrospectiva-viewer";
import type { Retrospectiva } from "@/lib/retrospectiva";
import { getMyRetrospectiva } from "../retrospectiva-action";

/** Botão de destaque no perfil: abre a retrospectiva do ano do próprio jogador. */
export function RetrospectivaButton({ year }: { year: number }) {
  const [data, setData] = useState<Retrospectiva | null>(null);
  const [pending, start] = useTransition();

  const open = () => start(async () => {
    const r = await getMyRetrospectiva().catch(() => null);
    if (r) setData(r); else toast.error("Não foi possível montar sua retrospectiva agora. Tente de novo.");
  });

  return (
    <>
      <style>{`
        @keyframes retro-sheen { from { transform: translateX(-120%) skewX(-18deg); } to { transform: translateX(260%) skewX(-18deg); } }
        @keyframes retro-float { 0%,100% { transform: translateY(0) rotate(-4deg); } 50% { transform: translateY(-5px) rotate(4deg); } }
      `}</style>
      <button
        type="button"
        onClick={open}
        disabled={pending}
        className="group relative flex w-full items-center gap-4 overflow-hidden rounded-2xl border border-[#FFCB05]/40 bg-gradient-to-r from-[#2a1450] via-[#4a1d6e] to-[#7a1f4f] p-4 text-left shadow-[0_0_28px_rgba(255,203,5,0.12)] transition hover:border-[#FFCB05]/80 hover:shadow-[0_0_36px_rgba(255,203,5,0.28)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCB05] disabled:opacity-70"
      >
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/15 to-transparent" style={{ animation: "retro-sheen 3.8s ease-in-out infinite" }} />
        <span aria-hidden className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-black/30 text-3xl ring-1 ring-white/10" style={{ animation: "retro-float 3s ease-in-out infinite" }}>🎞️</span>
        <span className="relative min-w-0 flex-1">
          <span className="block text-[10px] font-bold uppercase tracking-[0.25em] text-[#FFCB05]">Retrospectiva {year}</span>
          <span className="block font-pixel text-sm leading-tight text-white">Seu ano na Liga Zikachu</span>
          <span className="mt-0.5 block text-xs text-purple-100/80">Mascotes, batalhas, conquistas e muito mais, em slides só seus.</span>
        </span>
        <span className="relative shrink-0 rounded-xl bg-[#FFCB05] px-4 py-2 text-xs font-extrabold text-[#1A1A2E] shadow transition group-hover:scale-105">
          {pending ? "Montando…" : "▶ Assistir"}
        </span>
      </button>
      {data && <RetrospectivaViewer data={data} onClose={() => setData(null)} />}
    </>
  );
}
