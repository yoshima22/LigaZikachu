"use client";

/* eslint-disable @next/next/no-img-element */
// Janela animada que mostra em qual divisão o jogador entrou. Aparece uma vez por semana.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { getStaticSpriteUrl } from "@/lib/mascot-data";
import { weeklyPrizeForRank } from "@/lib/weekly-league-prizes";
import { weeklyTier } from "@/lib/weekly-league-tiers";
import styles from "./tier-reveal.module.css";

export type TierNotice = { tier: string; from: string | null; weekStart: string; players: number };

export function TierReveal({ notice }: { notice: TierNotice | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  // A divisão entra na chave: se uma desistência mudar o resultado antes de segunda, avisa de novo.
  const key = notice && `wl-tier-${notice.weekStart}-${notice.tier}`;
  useEffect(() => {
    if (!key) return;
    try { if (localStorage.getItem(key) === "1") return; } catch { /* sem armazenamento: mostra */ }
    setOpen(true);
  }, [key]);
  useEffect(() => { if (open) ref.current?.showModal(); }, [open]);

  const tier = weeklyTier(notice?.tier);
  if (!open || !notice || !key || !tier) return null;
  const move = !notice.from ? null : notice.from === tier.id ? "stay" : notice.from > tier.id ? "up" : "down";
  const Arrow = move === "up" ? ChevronUp : ChevronDown;
  const start = new Date(`${notice.weekStart}T00:00:00Z`);
  const close = () => {
    try { localStorage.setItem(key, "1"); } catch { /* ignore */ }
    setOpen(false);
  };
  return (
    <dialog ref={ref} className={styles.dialog} style={{ "--tier": tier.color } as CSSProperties} aria-labelledby="tier-reveal-title" onClose={close}>
      <div className={styles.stage}>
        <div className={styles.rays} aria-hidden />
        <div className={styles.scene} aria-hidden>
          <div className={styles.glow} />
          {Array.from({ length: 28 }, (_, i) => <i key={i} className={styles.spark} style={{ "--angle": `${i * (360 / 28)}deg`, "--far": `${10 + (i * 7) % 11}rem` } as CSSProperties} />)}
          <img
            src={`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${tier.pokemonId}.png`}
            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = getStaticSpriteUrl(tier.pokemonId); }}
            alt="" className={styles.pokemon}
          />
          <svg viewBox="0 0 100 100" className={styles.ball}>
            <circle cx="50" cy="50" r="46" fill="#f8fafc" /><path d="M4 50a46 46 0 0 1 92 0Z" fill="#ee2b37" />
            <path d="M4 50h92" stroke="#0f172a" strokeWidth="8" /><circle cx="50" cy="50" r="46" fill="none" stroke="#0f172a" strokeWidth="6" />
            <circle cx="50" cy="50" r="13" fill="#f8fafc" stroke="#0f172a" strokeWidth="7" />
          </svg>
          <div className={styles.flash} />
        </div>
        <div className={styles.text}>
          <p className="flex items-center justify-center gap-1 text-base font-bold text-slate-200">
            {(move === "up" || move === "down") && <Arrow size={22} className={move === "up" ? "text-emerald-300" : "text-red-300"} aria-hidden />}
            {move === "up" ? "Você subiu para a" : move === "down" ? "Você desceu para a" : move === "stay" ? "Você continua na" : "Você entrou na"}
          </p>
          <h2 id="tier-reveal-title" className="mt-1 text-4xl font-black tracking-tight sm:text-6xl" style={{ color: tier.color }}>{tier.name}</h2>
        </div>
        <div className={styles.text}>
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-slate-300">
            {notice.players} treinadores disputam esta divisão na semana de {start.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })}. O campeão leva {weeklyPrizeForRank(1, tier.id).coins.toLocaleString("pt-BR")} ZC.
          </p>
          <button type="button" autoFocus onClick={() => ref.current?.close()} className="mt-5 rounded-xl px-8 py-3 text-base font-black text-[#1A1A2E] hover:brightness-110" style={{ background: tier.color }}>Vamos lá!</button>
        </div>
      </div>
    </dialog>
  );
}
