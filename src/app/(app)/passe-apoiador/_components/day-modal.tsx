"use client";

import { useEffect, useRef } from "react";
import { CheckCircle2, Gift, Lock, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PassDayItem } from "@/lib/pass-day-items";
import type { DayReward } from "../schedule";

interface Props {
  reward: DayReward;
  items: PassDayItem[];
  state: "claimed" | "claimable" | "future" | "missed";
  pending: boolean;
  onClaim: () => void;
  onClose: () => void;
}

const STATE = {
  claimed:   { text: "Resgatado",        cls: "border-green-400/40 bg-green-500/10 text-green-300" },
  claimable: { text: "Disponível agora", cls: "border-yellow-400/50 bg-yellow-400/10 text-yellow-300" },
  future:    { text: "Em breve",         cls: "border-slate-500/40 bg-slate-500/10 text-slate-300" },
  missed:    { text: "Não resgatado",    cls: "border-red-400/40 bg-red-500/10 text-red-300" },
};

export function DayModal({ reward, items, state, pending, onClaim, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="pass-day-title"
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg overflow-hidden rounded-3xl border border-yellow-400/30 bg-slate-950 p-0 text-white shadow-[0_0_60px_rgba(234,179,8,.18)] backdrop:bg-black/75 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="relative border-b border-white/10 bg-gradient-to-br from-yellow-500/20 via-purple-600/20 to-slate-950 px-5 py-5 text-center">
          <button type="button" onClick={onClose} aria-label="Fechar" className="absolute right-3 top-3 rounded-full p-2 text-slate-300 hover:bg-white/10 hover:text-white">
            <X size={16} />
          </button>
          <h2 id="pass-day-title" className="font-pixel text-lg text-[#FFCB05]">Dia {reward.day}</h2>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 ${STATE[state].cls}`}>
              {state === "claimed" ? <CheckCircle2 size={12} /> : state === "claimable" ? <Gift size={12} /> : <Lock size={12} />}
              {STATE[state].text}
            </span>
            {reward.isMilestone && (
              <span className="inline-flex items-center gap-1 rounded-full border border-purple-400/40 bg-purple-500/15 px-2.5 py-1 text-purple-200">
                <Star size={12} fill="currentColor" /> Dia especial
              </span>
            )}
          </div>
        </header>

        {items.length > 0 ? (
          <ul className="flex flex-wrap justify-center gap-3 overflow-y-auto overscroll-contain p-5">
            {items.map((item) => (
              <li key={`${item.name}|${item.note ?? ""}`} className="flex w-[calc(50%-.375rem)] flex-col items-center rounded-2xl border border-white/10 bg-white/5 p-3 text-center sm:w-[calc(33.333%-.5rem)]">
                <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[radial-gradient(circle,rgba(250,204,21,.22),transparent_70%)]">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.imageUrl} alt="" className="h-full w-full object-contain drop-shadow-lg" />
                  ) : (
                    <span aria-hidden className="whitespace-nowrap text-4xl">{item.emoji}</span>
                  )}
                </div>
                <span className="mt-2 rounded-full bg-yellow-400 px-2.5 py-0.5 text-sm font-black text-slate-900">
                  {item.currency ? "+" : "×"}{item.qty.toLocaleString("pt-BR")}
                </span>
                <p className="mt-2 text-xs font-semibold leading-snug text-slate-100">{item.name}</p>
                {item.note && <p className="mt-0.5 text-[11px] text-emerald-300">{item.note}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-6 text-center text-sm text-slate-300">{reward.label}</p>
        )}

        <footer className="border-t border-white/10 p-4">
          {state === "claimable" ? (
            <Button onClick={onClaim} disabled={pending} className="w-full gap-2 bg-gradient-to-r from-yellow-500 to-orange-500 font-bold text-black hover:from-yellow-400 hover:to-orange-400">
              <Gift size={14} /> {pending ? "Resgatando..." : "Resgatar"}
            </Button>
          ) : (
            <Button variant="outline" onClick={onClose} className="w-full">Fechar</Button>
          )}
        </footer>
      </div>
    </dialog>
  );
}
