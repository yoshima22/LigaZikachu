"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PveKind } from "@/lib/pve-challenge/config";

/** Keyframes das transições da página (uma vez, no topo). */
export function PveStyles() {
  return (
    <style>{`
      @keyframes pveFadeUp { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: none } }
      @keyframes pveFadeIn { from { opacity: 0 } to { opacity: 1 } }
      @keyframes pvePop { 0% { opacity: 0; transform: scale(.88) } 60% { transform: scale(1.04) } 100% { opacity: 1; transform: none } }
      @keyframes pveFloat { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-6px) } }
      @keyframes pveShine { from { background-position: -200% 0 } to { background-position: 200% 0 } }
      @keyframes pveGlow { 0%,100% { box-shadow: 0 0 0 0 var(--glow, rgba(255,203,5,.0)) } 50% { box-shadow: 0 0 28px 2px var(--glow, rgba(255,203,5,.35)) } }
      @keyframes pveSlideIn { from { opacity: 0; transform: translateX(-16px) } to { opacity: 1; transform: none } }
      @keyframes pveGrowX { from { transform: scaleX(0) } to { transform: scaleX(1) } }
      @keyframes pveGrow { from { transform: scaleY(0) } to { transform: scaleY(1) } }
      @keyframes pveCount { from { opacity: 0; transform: translateY(8px) scale(.9) } to { opacity: 1; transform: none } }
      /* Celular: textos de 9-11px ficavam ilegíveis; sobe a escala sem mexer no desktop. */
      @media (max-width: 639px) {
        .pve-anim [class*="text-[9px]"] { font-size: 11px !important }
        .pve-anim [class*="text-[10px]"] { font-size: 12px !important }
        .pve-anim [class*="text-[11px]"] { font-size: 12.5px !important }
      }
      @media (prefers-reduced-motion: reduce) { .pve-anim, .pve-anim * { animation: none !important; transition: none !important } }
    `}</style>
  );
}

const ASSET = (p: string) => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/assets/${p}`;

/** Ícone do modo (imagem do storage), com flutuação opcional. */
export function ModeIcon({ theme, size = "small", px = 40, float = false, className = "" }: { theme: ModeTheme; size?: "small" | "big"; px?: number; float?: boolean; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={theme[size]} alt={theme.title} width={px} height={px} className={`shrink-0 object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,.5)] ${className}`} style={{ width: px, height: px, ...(float ? { animation: "pveFloat 3s ease-in-out infinite" } : {}) }} />
  );
}

export type ModeTheme = {
  key: PveKind;
  title: string;
  tagline: string;
  emoji: string;
  /** Ícones no storage (webp): pequeno p/ listas, grande p/ destaque. */
  small: string;
  big: string;
  bullets: string[];
  /** Classes completas (Tailwind precisa vê-las inteiras). */
  grad: string;
  border: string;
  text: string;
  solid: string;
  soft: string;
  glow: string;
  ring: string;
};

export const MODES: Record<PveKind, ModeTheme> = {
  RESISTENCIA: {
    key: "RESISTENCIA",
    title: "Desafio de Resistência",
    tagline: "Quanto você aguenta? Batalhas seguidas, sem descanso.",
    emoji: "🛡️",
    small: ASSET("pve/resistencia-small.webp"),
    big: ASSET("pve/resistencia-big.webp"),
    bullets: ["Sem cooldown entre combates", "A cada 2 vitórias: −2% de atributos", "O adversário sobe de nível aos poucos", "Retire quando quiser (taxa de 10%)"],
    grad: "from-orange-600/40 via-red-700/25 to-slate-950",
    border: "border-orange-400/40",
    text: "text-orange-300",
    solid: "bg-orange-400 text-black hover:bg-orange-300",
    soft: "bg-orange-400/15 text-orange-200",
    glow: "rgba(251,146,60,.4)",
    ring: "ring-orange-400/60",
  },
  DOPPELGANGER: {
    key: "DOPPELGANGER",
    title: "Desafio dos Clones",
    tagline: "Enfrente clones de equipes reais da Liga Semanal.",
    emoji: "🪞",
    small: ASSET("pve/clones-small.webp"),
    big: ASSET("pve/clones-big.webp"),
    bullets: ["Tudo da Resistência, mais…", "A cada 5 batalhas surge um clone", "Clones vêm das equipes dos jogadores", "Vitória contra um clone paga bônus"],
    grad: "from-fuchsia-600/40 via-violet-700/25 to-slate-950",
    border: "border-fuchsia-400/40",
    text: "text-fuchsia-300",
    solid: "bg-fuchsia-400 text-black hover:bg-fuchsia-300",
    soft: "bg-fuchsia-400/15 text-fuchsia-200",
    glow: "rgba(232,121,249,.4)",
    ring: "ring-fuchsia-400/60",
  },
};

export const EGG_LABEL: Record<string, string> = {
  COMMON: "Ovo Comum", RARE: "Ovo Raro", SPECIAL: "Ovo Especial", LAB: "Ovo de Laboratório", EVENT: "Ovo de Evento", CELESTIAL: "Ovo Celestial",
};
export const EGG_COLOR: Record<string, string> = {
  COMMON: "border-slate-500/50 bg-slate-500/15 text-slate-200",
  RARE: "border-sky-400/50 bg-sky-400/15 text-sky-200",
  SPECIAL: "border-amber-400/50 bg-amber-400/15 text-amber-200",
  LAB: "border-fuchsia-400/50 bg-fuchsia-400/15 text-fuchsia-200",
  EVENT: "border-emerald-400/50 bg-emerald-400/15 text-emerald-200",
  CELESTIAL: "border-indigo-300/50 bg-indigo-300/15 text-indigo-100",
};
export function eggLabel(type: string) {
  return EGG_LABEL[type] ?? `Ovo Geração ${type.replace("EGG_GEN", "")}`;
}

export function Pill({ children, className = "", title }: { children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold leading-tight ${className}`}>{children}</span>;
}

export function Bar({ value, max, className = "bg-amber-400", label }: { value: number; max: number; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemax={max} aria-label={label}>
      <div className={`h-full rounded-full transition-all duration-700 ${className}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Panel({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <section className={`pve-anim rounded-2xl border border-white/10 bg-slate-950/70 p-4 backdrop-blur ${className}`} style={{ animation: `pveFadeUp .5s ease-out ${delay}ms both` }}>
      {children}
    </section>
  );
}

/** Paginação numerada com elipses. `page` é 0-based. */
export function Pager({ page, pages, onPage, className = "" }: { page: number; pages: number; onPage: (p: number) => void; className?: string }) {
  if (pages <= 1) return null;
  const nums: (number | "…")[] = [];
  for (let i = 0; i < pages; i++) {
    if (i === 0 || i === pages - 1 || Math.abs(i - page) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== "…") nums.push("…");
  }
  const btn = "h-8 min-w-8 rounded-lg border px-2 text-xs font-bold transition";
  return (
    <nav className={`flex flex-wrap items-center justify-center gap-1 ${className}`} aria-label="Paginação">
      <button className={`${btn} border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-30`} disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="Página anterior"><ChevronLeft size={14} className="mx-auto" /></button>
      {nums.map((n, i) =>
        n === "…" ? <span key={`e${i}`} className="px-1 text-slate-600">…</span> : (
          <button key={n} onClick={() => onPage(n)} className={`${btn} ${n === page ? "border-amber-400 bg-amber-400 text-black" : "border-slate-700 text-slate-300 hover:bg-slate-800"}`}>{n + 1}</button>
        ),
      )}
      <button className={`${btn} border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-30`} disabled={page >= pages - 1} onClick={() => onPage(page + 1)} aria-label="Próxima página"><ChevronRight size={14} className="mx-auto" /></button>
    </nav>
  );
}

export function StatMini({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="flex items-center gap-1 text-[9px]">
      <span className="w-6 font-bold text-slate-500">{label}</span>
      <div className="h-1 flex-1 overflow-hidden rounded bg-slate-800"><div className="h-full rounded bg-sky-400/80" style={{ width: `${Math.min(100, (value / Math.max(1, max)) * 100)}%` }} /></div>
      <span className="w-6 text-right font-semibold tabular-nums text-slate-300">{value}</span>
    </div>
  );
}
