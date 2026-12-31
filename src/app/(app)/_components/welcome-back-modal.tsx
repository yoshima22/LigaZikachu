"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { InviteModal } from "../amigo-oculto/_components/invite-modal";
import type { DayReward } from "../passe-apoiador/schedule";
import { WELCOME_BACK_IMAGE } from "@/lib/welcome-back-pass";

const CSS = `
@keyframes wb-in{0%{opacity:0;transform:translateY(40px) scale(.9)}100%{opacity:1;transform:none}}
@keyframes wb-day{0%{opacity:0;transform:translateY(24px) scale(.8)}70%{transform:translateY(-4px) scale(1.04)}100%{opacity:1;transform:none}}
@keyframes wb-today{0%,100%{box-shadow:0 0 0 0 rgba(251,191,36,.55)}50%{box-shadow:0 0 22px 4px rgba(251,191,36,.55)}}
.wb-panel{animation:wb-in .5s cubic-bezier(.2,.9,.3,1.1) both}
.wb-day{animation:wb-day .5s ease-out both}
.wb-today{animation:wb-day .5s ease-out both,wb-today 2s ease-in-out 1.2s infinite}
@media (prefers-reduced-motion:reduce){.wb-panel,.wb-day,.wb-today{animation:none!important}}
`;

// Volta de jogador ausente: banner animado e, em seguida, o passe gratuito. `preview` = teste do admin (nada é entregue).
export function WelcomeBackModal({ schedule, passId, preview = false, onClose }: { schedule: DayReward[]; passId?: string; preview?: boolean; onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<"banner" | "pass">("banner");

  useEffect(() => {
    if (step !== "pass") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [step, onClose]);

  const toPass = () => setStep("pass");
  if (step === "banner") return (
    <InviteModal onClose={toPass} onAccept={toPass} image={WELCOME_BACK_IMAGE} snow={false} emojis={["⚡", "🎁", "🥚", "✨", "🪶", "⚡"]}
      alt="Bem-vindo de volta! A Liga não era a mesma sem você. Passe gratuito de 7 dias." label="Pegar meu presente" hint="Toque para pegar seu presente" />
  );

  return (
    <div role="dialog" aria-modal="true" aria-label="Seu passe de boas-vindas" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6">
      <style>{CSS}</style>
      <div className="wb-panel max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-3xl border-2 border-amber-300/70 bg-gradient-to-b from-violet-950 to-slate-950 p-4 shadow-[0_0_60px_rgba(168,85,247,.35)] sm:p-7">
        {preview && <p className="mb-3 rounded-lg border border-pink-400/40 bg-pink-500/10 px-3 py-1.5 text-center text-xs font-semibold text-pink-200">Prévia do admin: nada é entregue.</p>}
        <div className="text-center">
          <h2 className="text-2xl font-black text-amber-300 sm:text-3xl">🎁 Seu passe gratuito de {schedule.length} dias</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-200">Que bom ter você de volta! Entre todos os dias para resgatar. <b className="text-amber-200">Dia perdido não volta</b>, e o dia 1 já está valendo.</p>
        </div>
        <ol className="mt-5 grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 sm:grid-cols-4">
          {schedule.map((d, i) => {
            const last = i === schedule.length - 1;
            return (
              <li key={d.day} style={{ animationDelay: `${0.25 + i * 0.1}s` }} className={`rounded-2xl border p-3 ${i === 0 ? "wb-today border-amber-300 bg-amber-300/15" : last ? "wb-day border-fuchsia-300/70 bg-fuchsia-500/15" : "wb-day border-white/15 bg-white/5"} ${last ? "min-[420px]:col-span-2" : ""}`}>
                <div className="flex items-center justify-between"><span className="text-xs font-black uppercase tracking-wide text-slate-300">Dia {d.day}</span>{i === 0 && <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-black text-slate-900">HOJE</span>}</div>
                <div className="mt-1 text-3xl" aria-hidden>{d.emoji}</div>
                <ul className="mt-1 space-y-0.5 text-xs leading-snug text-white">{d.label.split(" + ").map((t) => <li key={t}>{t}</li>)}</ul>
              </li>
            );
          })}
        </ol>
        <div className="mt-5 flex flex-col items-center gap-2">
          <button type="button" onClick={() => { onClose(); if (!preview) router.push(`/passe-apoiador${passId ? `?passId=${passId}` : ""}`); }} className="w-full max-w-sm rounded-xl bg-amber-400 px-5 py-3 text-base font-black text-slate-900 hover:bg-amber-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-200">{preview ? "Fechar prévia" : "Resgatar o dia 1"}</button>
          {!preview && <button type="button" onClick={onClose} className="px-3 py-2 text-xs text-slate-300 underline hover:text-white">Resgatar depois, ainda hoje</button>}
        </div>
      </div>
    </div>
  );
}
