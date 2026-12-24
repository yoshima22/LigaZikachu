"use client";

// Revelação do Amigo Oculto (25/12 00:00 BRT): cerimônia em tela cheia + mural de quem tirou quem.
import { useEffect, useRef, useState } from "react";
import type { CardData } from "@/lib/amigo-oculto/cards";
import type { ResolvedPackage } from "@/lib/amigo-oculto/catalog-db";
import { CARD_CSS, Snow } from "./card-view";
import { PackageCard } from "./package-ui";
import { Avatar } from "./player-client";

export type Person = { id: string; name: string; avatarUrl: string | null };
export type MuralItem = { fromId: string; toId: string; from: string; to: string; card: CardData; packageKey: string | null; options: string[]; packageName: string };

const REVEAL_CSS = `
@keyframes ss-confetti{0%{transform:translateY(-10vh) rotate(0);opacity:1}100%{transform:translateY(110vh) rotate(720deg);opacity:.9}}
@keyframes ss-zoom{0%{transform:scale(.2);opacity:0;filter:blur(12px)}60%{transform:scale(1.12);opacity:1;filter:none}100%{transform:scale(1)}}
@keyframes ss-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}
@keyframes ss-ray{to{transform:rotate(360deg)}}
@keyframes ss-dots{0%,20%{opacity:.2}50%{opacity:1}100%{opacity:.2}}
`;
const COLORS = ["#f3b91f", "#d62839", "#2ec27e", "#4aa3ff", "#ff7ab8", "#ffffff"];
const PIECES = Array.from({ length: 60 }, (_, i) => ({ left: (i * 53) % 100, delay: (i * 0.13) % 3.5, dur: 3.2 + ((i * 7) % 30) / 10, size: 6 + ((i * 5) % 9), color: COLORS[i % COLORS.length], round: i % 3 === 0 }));

function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {PIECES.map((p, i) => <span key={i} className="ss-anim absolute" style={{ left: `${p.left}%`, top: 0, width: p.size, height: p.size * 0.6, background: p.color, borderRadius: p.round ? 99 : 2, animation: `ss-confetti ${p.dur}s ease-in ${p.delay}s infinite` }} />)}
    </div>
  );
}

// Roleta: percorre as opções, desacelera e para exatamente na sorteada (`target`). Chama onDone ao parar.
function Roulette({ options, target, onDone }: { options: ResolvedPackage[]; target: number; onDone: () => void }) {
  const n = options.length;
  const [cur, setCur] = useState(0);
  const [done, setDone] = useState(false);
  const cb = useRef(onDone);
  cb.current = onDone;
  useEffect(() => {
    const ticks = 15 + ((target - (15 % n) + n) % n); // termina em `target`
    let k = 0, t: ReturnType<typeof setTimeout>;
    const step = () => {
      k++;
      setCur(k % n);
      if (k >= ticks) { setDone(true); t = setTimeout(() => cb.current(), 900); return; }
      t = setTimeout(step, 80 + k * k * 0.9);
    };
    t = setTimeout(step, 400);
    return () => clearTimeout(t);
  }, [n, target]);
  return (
    <div className="grid w-full max-w-3xl gap-3 sm:grid-cols-3">
      {options.map((p, i) => {
        const on = i === cur;
        return (
          <div key={p.key} className="rounded-2xl border p-3 text-center transition-all duration-150" style={{ borderColor: on ? "#f3b91f" : "rgba(255,255,255,.15)", background: on ? "rgba(243,185,31,.18)" : "rgba(0,0,0,.35)", transform: on ? "scale(1.06)" : "scale(.96)", opacity: done && !on ? 0.35 : 1, boxShadow: on ? "0 0 32px rgba(243,185,31,.55)" : "none" }}>
            <div className="text-4xl">{p.emoji}</div>
            <div className="mt-1 text-sm font-semibold leading-tight">{p.name}</div>
          </div>
        );
      })}
    </div>
  );
}

// Cerimônia: 0 intro → 1 suspense → 2 revela quem tirou você → 3 sorteio dos 3 kits → 4 kit sorteado.
export function RevealCeremony({ giver, mine, packages, onClose }: { giver: Person; mine: MuralItem; packages: ResolvedPackage[]; onClose: () => void }) {
  const [stage, setStage] = useState(0);
  const byKey = new Map(packages.map((p) => [p.key, p]));
  const opts = mine.options.map((k) => byKey.get(k)).filter((p): p is ResolvedPackage => Boolean(p));
  const target = Math.max(0, mine.options.indexOf(mine.packageKey ?? ""));
  const won = byKey.get(mine.packageKey ?? "");
  useEffect(() => {
    const wait = [2600, 3200, 3600][stage];
    if (wait === undefined) return;
    const t = setTimeout(() => setStage((s) => s + 1), wait);
    return () => clearTimeout(t);
  }, [stage]);
  return (
    <div className="ss-anim fixed inset-0 z-[60] flex flex-col items-center justify-center gap-5 overflow-y-auto p-5 text-center text-white" style={{ background: "radial-gradient(ellipse at top,#26104a,#0b1d3a 55%,#050b1c)" }}>
      <style>{CARD_CSS + REVEAL_CSS}</style>
      <Snow />
      {(stage === 2 || stage === 4) && <Confetti />}
      <button className="absolute right-4 top-4 z-10 rounded-lg border border-white/20 bg-black/30 px-3 py-1.5 text-xs hover:bg-white/10" onClick={onClose}>Pular ✕</button>

      {stage === 0 && (
        <div className="relative space-y-3" style={{ animation: "ss-zoom 1.2s ease both" }}>
          <div className="text-7xl" style={{ animation: "ss-pulse 1.6s ease-in-out infinite" }}>🎄</div>
          <p className="text-sm uppercase tracking-[0.4em] text-amber-300">25 de dezembro · 00:00</p>
          <h2 className="font-serif text-4xl font-extrabold sm:text-5xl">Feliz Natal, Liga!</h2>
          <p className="text-slate-200">Chegou a hora de descobrir seu amigo oculto…</p>
        </div>
      )}

      {stage === 1 && (
        <div className="relative space-y-4">
          <div className="text-8xl" style={{ animation: "ss-shake 1s ease-in-out infinite" }}>🎁</div>
          <p className="font-serif text-3xl font-bold">Quem será que tirou você?</p>
          <p className="text-3xl tracking-widest text-amber-300">{[0, 1, 2].map((i) => <span key={i} style={{ animation: `ss-dots 1.2s ease ${i * 0.25}s infinite` }}>●</span>)}</p>
        </div>
      )}

      {stage === 2 && (
        <div className="relative space-y-4" style={{ animation: "ss-zoom 1s ease both" }}>
          <div className="absolute left-1/2 top-1/2 -z-10 h-[34rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 opacity-30" style={{ background: "repeating-conic-gradient(from 0deg,#f3b91f 0 8deg,transparent 8deg 24deg)", borderRadius: "50%", animation: "ss-ray 24s linear infinite", maskImage: "radial-gradient(circle,#000 20%,transparent 70%)", WebkitMaskImage: "radial-gradient(circle,#000 20%,transparent 70%)" }} />
          <p className="text-sm uppercase tracking-[0.3em] text-amber-300">Seu amigo oculto é</p>
          <div className="flex justify-center"><Avatar p={giver} size={140} /></div>
          <p className="font-serif text-4xl font-extrabold sm:text-5xl">{giver.name}</p>
          <p className="text-slate-200">preparou um presente para você 💝</p>
        </div>
      )}

      {stage === 3 && (
        <div className="relative flex w-full flex-col items-center gap-5">
          <p className="font-serif text-2xl font-bold sm:text-3xl">{giver.name} escolheu {opts.length} presentes…</p>
          <p className="text-sm text-slate-300">🎲 Só um deles é seu. O sorteio decide!</p>
          <Roulette options={opts} target={target} onDone={() => setStage(4)} />
        </div>
      )}

      {stage >= 4 && won && (
        <div className="relative w-full max-w-sm space-y-3" style={{ animation: "ss-zoom 1s ease both" }}>
          <p className="text-sm uppercase tracking-[0.3em] text-amber-300">O sorteio escolheu para você</p>
          <PackageCard pkg={won} />
          <button className="w-full rounded-lg bg-amber-400 px-4 py-3 text-base font-bold text-slate-900 hover:bg-amber-300" onClick={onClose}>💌 Ir para meu cartão</button>
        </div>
      )}
      {stage >= 4 && !won && <button className="rounded-lg bg-amber-400 px-4 py-3 font-bold text-slate-900" onClick={onClose}>💌 Ir para meu cartão</button>}
    </div>
  );
}

// Mural: quem tirou quem, as opções escolhidas e qual kit caiu.
export function Mural({ items, people, packages, onReplay }: { items: MuralItem[]; people: Map<string, Person>; packages: ResolvedPackage[]; onReplay?: () => void }) {
  const byKey = new Map(packages.map((p) => [p.key, p]));
  return (
    <section className="space-y-3 rounded-2xl border border-white/10 bg-black/25 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">🎅 Mural do Amigo Oculto</h2>
          <p className="text-xs text-slate-300">Todos os pares revelados, os presentes escolhidos e o que o sorteio decidiu.</p>
        </div>
        {onReplay && <button className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" onClick={onReplay}>▶ Rever minha revelação</button>}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {items.map((g) => {
          const a = people.get(g.fromId) ?? { id: g.fromId, name: g.from, avatarUrl: null };
          const b = people.get(g.toId) ?? { id: g.toId, name: g.to, avatarUrl: null };
          return (
            <article key={g.fromId} className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="flex items-center gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2"><Avatar p={a} size={36} /><span className="truncate text-sm font-semibold">{g.from}</span></div>
                <span className="shrink-0 text-lg text-amber-300">🎁 →</span>
                <div className="flex min-w-0 flex-1 items-center justify-end gap-2"><span className="truncate text-sm font-semibold">{g.to}</span><Avatar p={b} size={36} /></div>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {g.options.map((k) => {
                  const p = byKey.get(k);
                  const hit = k === g.packageKey;
                  return (
                    <div key={k} className={`rounded-lg border p-1.5 text-center text-[11px] leading-tight ${hit ? "border-amber-300 bg-amber-300/20 ring-1 ring-amber-300" : "border-white/10 bg-black/20 opacity-60"}`}>
                      <div className="text-xl">{p?.emoji ?? "🎁"}</div>
                      <div>{p?.name ?? k}</div>
                      {hit && <div className="mt-0.5 font-bold text-amber-200">🎲 sorteado</div>}
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
