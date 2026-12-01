"use client";

// Visual do Papai Noel (trenó voando + revelação do presente). Sem lógica de jogo: usado pelo gate e pelo debug do admin.
import { useEffect, useMemo } from "react";
import type { SantaRarity } from "@/lib/papai-noel-prizes";

export const SANTA_RARITY: Record<SantaRarity, { name: string; color: string; glow: string }> = {
  common: { name: "Comum", color: "#cbd5e1", glow: "rgba(203,213,225,.45)" },
  good: { name: "Bom", color: "#4ade80", glow: "rgba(74,222,128,.5)" },
  rare: { name: "Raro", color: "#60a5fa", glow: "rgba(96,165,250,.55)" },
  epic: { name: "Épico", color: "#fbbf24", glow: "rgba(251,191,36,.65)" },
};

export const SANTA_CSS = `
@keyframes santa-x { from { transform: translateX(-420px); } to { transform: translateX(calc(100vw + 60px)); } }
@keyframes santa-bob { 0%,100% { transform: translateY(0) rotate(-1.5deg); } 50% { transform: translateY(-22px) rotate(2.5deg); } }
@keyframes santa-twinkle { 0%,100% { opacity: .2; transform: scale(.6) rotate(0); } 50% { opacity: 1; transform: scale(1.15) rotate(25deg); } }
@keyframes santa-fall { 0% { opacity: 0; transform: translate(0,0) scale(1); } 15% { opacity: 1; } 100% { opacity: 0; transform: translate(-46px,78px) scale(.3); } }
@keyframes santa-flash { 0% { opacity: 0; } 18% { opacity: .55; } 100% { opacity: 0; } }
@keyframes santa-aura { 0% { opacity: 0; transform: scaleX(.2); } 25% { opacity: .9; } 100% { opacity: 0; transform: scaleX(1); } }
@keyframes santa-pop { 0% { transform: translate(-50%,6px) scale(.2); opacity: 0; } 55% { transform: translate(-50%,-4px) scale(1.18); opacity: 1; } 100% { transform: translate(-50%,0) scale(1); opacity: 1; } }
@keyframes santa-pulse { 0%,100% { box-shadow: 0 0 0 0 rgba(250,204,21,.75), 0 4px 14px rgba(0,0,0,.35); } 50% { box-shadow: 0 0 0 10px rgba(250,204,21,0), 0 4px 14px rgba(0,0,0,.35); } }
@keyframes santa-nose { 0%,100% { opacity: .55; } 50% { opacity: 1; } }
@keyframes santa-shake { 0% { opacity: 1; transform: rotate(0) scale(1); } 15% { transform: rotate(-14deg) scale(1.08); } 30% { transform: rotate(12deg) scale(1.12); } 45% { transform: rotate(-10deg) scale(1.16); } 60% { transform: rotate(8deg) scale(1.2); } 80% { opacity: 1; transform: rotate(0) scale(1.35); } 100% { opacity: 0; transform: rotate(0) scale(1.9); } }
@keyframes santa-burst { 0% { opacity: 1; transform: translate(0,0) scale(.4) rotate(0); } 100% { opacity: 0; transform: translate(var(--dx),var(--dy)) scale(1) rotate(var(--rot)); } }
@keyframes santa-card { 0% { opacity: 0; transform: translateY(24px) scale(.7); } 60% { opacity: 1; transform: translateY(-4px) scale(1.04); } 100% { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes santa-emoji { 0%,100% { transform: translateY(0) scale(1); } 50% { transform: translateY(-8px) scale(1.08); } }
@keyframes santa-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes santa-shine { from { transform: rotate(0); } to { transform: rotate(360deg); } }
`;

function Reindeer({ x, y, scale = 1, nose = false }: { x: number; y: number; scale?: number; nose?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="12" y="46" width="4.5" height="17" rx="2" fill="#6b4423" />
      <rect x="22" y="48" width="4.5" height="15" rx="2" fill="#7a4d27" />
      <rect x="38" y="46" width="4.5" height="17" rx="2" fill="#6b4423" />
      <rect x="47" y="48" width="4.5" height="15" rx="2" fill="#7a4d27" />
      <ellipse cx="32" cy="38" rx="26" ry="13" fill="#a0693a" />
      <ellipse cx="34" cy="43" rx="17" ry="7" fill="#d9a870" opacity=".7" />
      <path d="M50 32 L62 20 L72 26 L58 42 Z" fill="#a0693a" />
      <ellipse cx="68" cy="25" rx="10" ry="8.5" fill="#b87a45" />
      <ellipse cx="66" cy="21" rx="3" ry="4.5" fill="#8b5a2b" transform="rotate(-25 66 21)" />
      <circle cx="70" cy="22" r="1.7" fill="#111827" />
      <circle cx="77" cy="27" r="4.2" fill={nose ? "#ef4444" : "#4b2e16"} />
      {nose && <circle cx="77" cy="27" r="9" fill="#ef4444" style={{ animation: "santa-nose 1s ease-in-out infinite" }} opacity=".45" />}
      <path d="M64 15 L60 2 M60 2 L53 4 M60 2 L63 -5 M70 15 L75 3 M75 3 L82 5 M75 3 L74 -4" stroke="#e7c58e" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M52 30 Q58 38 50 44" stroke="#dc2626" strokeWidth="3" fill="none" />
      <circle cx="53" cy="37" r="2" fill="#fbbf24" />
    </g>
  );
}

function Sleigh() {
  return (
    <svg viewBox="0 0 400 140" width="100%" height="100%" aria-hidden style={{ overflow: "visible" }}>
      <defs>
        <radialGradient id="sg-glow"><stop offset="0" stopColor="#fde68a" stopOpacity=".6" /><stop offset="1" stopColor="#fde68a" stopOpacity="0" /></radialGradient>
        <linearGradient id="sg-sleigh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ef4444" /><stop offset="1" stopColor="#991b1b" /></linearGradient>
      </defs>
      <ellipse cx="200" cy="72" rx="210" ry="66" fill="url(#sg-glow)" />
      {/* rédeas */}
      <path d="M108 82 Q170 70 232 82 M232 82 Q272 72 318 80" stroke="#fbbf24" strokeWidth="1.8" fill="none" strokeDasharray="4 3" />
      <Reindeer x={218} y={36} scale={0.92} />
      <Reindeer x={300} y={40} scale={0.92} nose />
      <g transform="translate(-92 0)">
        {/* trenó */}
        <path d="M112 62 H262 Q284 62 290 40 Q278 52 262 50 H132 Q118 50 112 62 Z" fill="url(#sg-sleigh)" />
        <path d="M112 62 Q112 94 138 94 H258 Q280 94 282 62 Z" fill="#b91c1c" />
        <path d="M120 74 H274" stroke="#fbbf24" strokeWidth="2" opacity=".8" />
        <path d="M96 102 Q150 112 252 108 Q290 106 302 86" stroke="#fde68a" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M142 94 V104 M246 94 V104" stroke="#fbbf24" strokeWidth="3" />
        {/* saco e presentes */}
        <g transform="translate(206 12)">
          <rect x="-2" y="30" width="16" height="14" fill="#38bdf8" transform="rotate(-12 6 36)" />
          <path d="M6 28 V44" stroke="#fff" strokeWidth="2" transform="rotate(-12 6 36)" />
          <path d="M0 52 Q-6 22 24 10 Q54 22 46 52 Z" fill="#f59e0b" />
          <path d="M14 13 Q24 3 34 13" stroke="#92400e" strokeWidth="3.4" fill="none" />
          <rect x="14" y="28" width="18" height="15" fill="#22c55e" />
          <path d="M23 28 V43 M14 35.5 H32" stroke="#fde047" strokeWidth="2" />
          <path d="M23 28 Q18 20 14 25 M23 28 Q28 20 32 25" stroke="#fde047" strokeWidth="2" fill="none" />
        </g>
        {/* Papai Noel */}
        <g transform="translate(150 10)">
          <rect x="0" y="22" width="42" height="36" rx="15" fill="#ef4444" />
          <rect x="0" y="40" width="42" height="6" fill="#111827" />
          <rect x="17" y="39" width="8" height="8" rx="1.5" fill="#fbbf24" />
          <circle cx="21" cy="19" r="14" fill="#fcd9b6" />
          <circle cx="13" cy="23" r="3" fill="#fda4af" opacity=".8" />
          <circle cx="29" cy="23" r="3" fill="#fda4af" opacity=".8" />
          <path d="M5 23 Q21 56 37 23 Q21 32 5 23 Z" fill="#fff" />
          <path d="M10 28 Q21 33 32 28" stroke="#e2e8f0" strokeWidth="1.5" fill="none" />
          <path d="M16 29 Q21 34 26 29" stroke="#b91c1c" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M4 15 Q21 -12 38 15 Q21 6 4 15 Z" fill="#ef4444" />
          <circle cx="37" cy="6" r="5" fill="#fff" />
          <rect x="3" y="11" width="36" height="7" rx="3.5" fill="#fff" />
          <circle cx="16" cy="19" r="1.7" fill="#111827" />
          <circle cx="26" cy="19" r="1.7" fill="#111827" />
          <path d="M12 14.5 Q16 12.5 19 14.5 M23 14.5 Q26 12.5 30 14.5" stroke="#e2e8f0" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <circle cx="21" cy="24" r="2.4" fill="#f9a8a8" />
          <path d="M38 36 L56 24" stroke="#ef4444" strokeWidth="8" strokeLinecap="round" />
          <circle cx="58" cy="23" r="5" fill="#fff" />
        </g>
      </g>
    </svg>
  );
}

const TRAIL = Array.from({ length: 16 }, (_, i) => ({ left: -6 - ((i * 37) % 46), top: 38 + ((i * 53) % 44), delay: (i * 0.17) % 1.6, dur: 1.2 + ((i * 29) % 12) / 10, size: 10 + ((i * 7) % 9), ch: i % 3 === 0 ? "❄" : "✦" }));

/** Trenó cruzando a tela. Botão "Clique!" com pulso; flash dourado + aurora + rastro de estrelas na entrada. */
export function SantaFlyer({ onGrab, busy, onEnd, late = false }: { onGrab: () => void; busy: boolean; onEnd: () => void; /** passagem atrasada: visual mais apagado, bem sutil */ late?: boolean }) {
  return (
    <>
      <style>{SANTA_CSS}</style>
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[59]" style={{ background: "radial-gradient(circle at 50% 22%, rgba(253,224,71,.5), rgba(253,224,71,0) 60%)", animation: "santa-flash 1.6s ease-out forwards" }} />
      <div className="pointer-events-none fixed left-0 top-[12vh] z-[60] h-0 w-full overflow-visible">
        <div aria-hidden className="absolute left-0 top-[-6px] h-[44px] w-full origin-left" style={{ background: late ? "linear-gradient(90deg, rgba(148,163,184,0), rgba(148,163,184,.25) 40%, rgba(125,211,252,.18) 70%, rgba(148,163,184,0))" : "linear-gradient(90deg, rgba(253,224,71,0), rgba(253,224,71,.35) 40%, rgba(244,114,182,.25) 70%, rgba(253,224,71,0))", filter: "blur(10px)", animation: "santa-aura 3.2s ease-out forwards" }} />
        <div className="absolute left-0 top-0 w-[260px] sm:w-[380px]" style={{ animation: "santa-x 14s linear forwards" }} onAnimationEnd={(e) => { if (e.target === e.currentTarget) onEnd(); }}>
          <div className="relative" style={{ animation: "santa-bob 2.4s ease-in-out infinite", filter: late ? "saturate(.55) brightness(.9)" : "none", transition: "filter 1.2s ease" }}>
            {TRAIL.map((t, i) => (
              <span key={i} className={`absolute transition-colors duration-1000 ${late ? "text-sky-200/70" : "text-yellow-200"}`} style={{ left: `${t.left}%`, top: `${t.top}%`, fontSize: t.size, animation: `santa-fall ${t.dur}s ease-out ${t.delay}s infinite` }}>{t.ch}</span>
            ))}
            {[0, 1, 2, 3].map((i) => (
              <span key={"s" + i} className="absolute text-white" style={{ left: `${2 + i * 30}%`, top: `${-6 + (i % 2) * 8}%`, fontSize: 13, animation: `santa-twinkle ${0.9 + i * 0.25}s ease-in-out ${i * 0.2}s infinite` }}>✦</span>
            ))}
            <button
              type="button"
              onClick={onGrab}
              disabled={busy}
              aria-label="Pegar o presente do Papai Noel"
              className="pointer-events-auto relative block w-full cursor-pointer select-none drop-shadow-[0_8px_14px_rgba(0,0,0,0.5)] focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300"
              style={{ aspectRatio: "400 / 140" }}
            >
              <Sleigh />
              <span
                className={`absolute -top-9 left-[34%] -translate-x-1/2 whitespace-nowrap rounded-full border-2 px-3 py-1 text-xs font-extrabold transition-colors duration-1000 sm:text-sm ${late ? "border-slate-300 bg-gradient-to-b from-slate-100 to-slate-200 text-slate-600" : "border-yellow-300 bg-gradient-to-b from-white to-yellow-50 text-red-600"}`}
                style={{ animation: late ? "santa-pop .6s cubic-bezier(.2,1.4,.4,1) .5s both" : "santa-pop .6s cubic-bezier(.2,1.4,.4,1) .5s both, santa-pulse 1.4s ease-in-out 1.1s infinite" }}
              >
                {late ? "⏳ Atrasado, pegue logo!" : "🎁 Clique para pegar!"}
                <span aria-hidden className={`absolute left-1/2 top-full -mt-[3px] h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b-2 border-r-2 ${late ? "border-slate-300 bg-slate-200" : "border-yellow-300 bg-yellow-50"}`} />
              </span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/** Botão fixo para quem usa "reduzir movimento". */
export function SantaStaticButton({ onGrab, busy }: { onGrab: () => void; busy: boolean }) {
  return (
    <button type="button" onClick={onGrab} disabled={busy} aria-label="Pegar o presente do Papai Noel"
      className="fixed bottom-20 right-4 z-[60] rounded-full border border-red-300 bg-red-600 px-4 py-2 text-sm font-bold text-white shadow-lg md:bottom-6">
      🎅 Pegar presente
    </button>
  );
}

export type SantaRevealData = { label: string; emoji: string; rarity: SantaRarity; missed?: boolean; bonus?: boolean; nextAt?: string | null };

/** Revelação: caixa treme, explode em confete e mostra o prêmio com brilho da raridade. */
export function SantaReveal({ data, onClose }: { data: SantaRevealData; onClose: () => void }) {
  const r = SANTA_RARITY[data.rarity];
  const bits = useMemo(() => Array.from({ length: 30 }, (_, i) => {
    const a = (i / 30) * Math.PI * 2 + Math.random() * 0.4, d = 110 + Math.random() * 150;
    return { dx: Math.cos(a) * d, dy: Math.sin(a) * d - 30, rot: Math.round(Math.random() * 540 - 270), ch: ["🎉", "✨", "⭐", "🎊", "❄", "🎁"][i % 6], size: 14 + Math.round(Math.random() * 12) };
  }), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label="Presente do Papai Noel" onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" style={{ animation: "santa-fade .25s ease-out" }}>
      <style>{SANTA_CSS}</style>
      <div className="relative w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        {/* caixa tremendo antes de abrir */}
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-[110px] -translate-x-1/2 -translate-y-1/2 text-7xl" style={{ animation: "santa-shake .9s ease-in forwards" }}>🎁</div>
        {/* confete */}
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-[110px]">
          {bits.map((b, i) => (
            <span key={i} className="absolute" style={{ fontSize: b.size, opacity: 0, animation: `santa-burst 1.5s cubic-bezier(.1,.7,.3,1) .85s forwards`, ["--dx" as string]: `${b.dx}px`, ["--dy" as string]: `${b.dy}px`, ["--rot" as string]: `${b.rot}deg` }}>{b.ch}</span>
          ))}
        </div>
        <div className="relative overflow-hidden rounded-3xl border-2 bg-gradient-to-b from-[#3b0d12] via-[#1f0a0e] to-[#0f0608] p-6 pt-8 text-center text-white" style={{ borderColor: r.color, boxShadow: `0 0 60px ${r.glow}, 0 20px 50px rgba(0,0,0,.6)`, opacity: 0, animation: "santa-card .6s cubic-bezier(.2,1.2,.4,1) .85s forwards" }}>
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-[110px] h-72 w-72 -translate-x-1/2 -translate-y-1/2 opacity-40" style={{ background: `conic-gradient(from 0deg, transparent 0 20deg, ${r.glow} 30deg, transparent 40deg 80deg, ${r.glow} 90deg, transparent 100deg 140deg, ${r.glow} 150deg, transparent 160deg 200deg, ${r.glow} 210deg, transparent 220deg 260deg, ${r.glow} 270deg, transparent 280deg 320deg, ${r.glow} 330deg, transparent 340deg)`, animation: "santa-shine 12s linear infinite", maskImage: "radial-gradient(circle, #000 25%, transparent 70%)", WebkitMaskImage: "radial-gradient(circle, #000 25%, transparent 70%)" }} />
          <p className="relative text-xs font-bold uppercase tracking-[0.25em] text-red-200">🎅 Ho ho ho!</p>
          <div className="relative mx-auto mt-3 flex h-24 w-24 items-center justify-center rounded-full text-6xl" style={{ background: `radial-gradient(circle, ${r.glow}, transparent 70%)`, animation: "santa-emoji 2s ease-in-out infinite" }}>{data.emoji}</div>
          <span className="relative mt-2 inline-block rounded-full px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-black" style={{ background: r.color }}>{r.name}</span>
          <h2 className="relative mt-2 text-2xl font-extrabold leading-tight">{data.label}</h2>
          {data.bonus ? (
            <p className="relative mt-3 rounded-xl border border-yellow-300/40 bg-yellow-300/10 px-3 py-2 text-sm text-yellow-100">✨ Presente especial! Quem chega na hora do Papai Noel tem chance de levar um.</p>
          ) : data.missed ? (
            <p className="relative mt-3 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-slate-200">Você chegou atrasado: quem pega depois do horário só leva presentes simples. Fique de olho no próximo!</p>
          ) : null}
          <button type="button" onClick={onClose} autoFocus className="relative mt-4 w-full rounded-xl bg-gradient-to-b from-red-500 to-red-700 py-2.5 text-sm font-extrabold text-white shadow-lg ring-1 ring-red-300/50 hover:from-red-400">Guardar presente 🎁</button>
        </div>
      </div>
    </div>
  );
}
