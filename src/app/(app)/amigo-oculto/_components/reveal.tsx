"use client";

// Revelação do Amigo Oculto (25/12 00:00 BRT): cerimônia em tela cheia + mural de quem tirou quem.
import { useEffect, useRef, useState } from "react";
import type { CardData } from "@/lib/amigo-oculto/cards";
import type { ResolvedItem, ResolvedPackage } from "@/lib/amigo-oculto/catalog-db";
import type { SantaGiftTotal } from "@/lib/papai-noel-prizes";
import { Cane } from "./candy-cane";
import { CARD_CSS, Snow } from "./card-view";
import { ItemIcon, MimoCard, PackageCard, TierLabel } from "./package-ui";
import { Avatar } from "./player-client";

export type Person = { id: string; name: string; avatarUrl: string | null };
export type MuralItem = { fromId: string; toId: string; from: string; to: string; card: CardData; packageKey: string | null; options: string[]; packageName: string };

const REVEAL_CSS = `
@keyframes ss-confetti{0%{transform:translateY(-10vh) rotate(0);opacity:1}100%{transform:translateY(110vh) rotate(720deg);opacity:.9}}
@keyframes ss-zoom{0%{transform:scale(.2);opacity:0;filter:blur(12px)}60%{transform:scale(1.12);opacity:1;filter:none}100%{transform:scale(1)}}
@keyframes ss-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}
@keyframes ss-ray{to{transform:rotate(360deg)}}
@keyframes ss-boost{0%{transform:scale(.4);opacity:0}60%{transform:scale(1.5);opacity:1}100%{transform:scale(1)}}
.ss-boost{display:inline-block;animation:ss-boost .8s ease both}
@media (prefers-reduced-motion:reduce){.ss-boost{animation:none}}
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
    t = setTimeout(step, 3000); // tempo para ler o conteúdo das caixas
    return () => clearTimeout(t);
  }, [n, target]);
  return (
    <div className="grid w-full max-w-3xl gap-3 sm:grid-cols-3">
      {options.map((p, i) => {
        const on = i === cur;
        return (
          <div key={p.key} className="rounded-2xl border p-2.5 text-center transition-all duration-150" style={{ borderColor: on ? "#f3b91f" : "rgba(255,255,255,.15)", background: on ? "rgba(243,185,31,.18)" : "rgba(0,0,0,.35)", transform: on ? "scale(1.06)" : "scale(.96)", opacity: done && !on ? 0.35 : 1, boxShadow: on ? "0 0 32px rgba(243,185,31,.55)" : "none" }}>
            <div className="flex items-center justify-center gap-2 sm:block">
              <div className="text-2xl sm:text-4xl">{p.emoji}</div>
              <div className="text-sm font-semibold leading-tight sm:mt-1">{p.name}</div>
            </div>
            <ul className="mt-2 grid grid-cols-2 gap-1.5 text-left sm:grid-cols-1">
              {p.items.map((it) => (
                <li key={it.name} className="flex items-center gap-1.5 text-[11px] leading-tight">
                  <ItemIcon item={it} size={26} />
                  <span className="min-w-0 flex-1">{it.name}</span>
                  <b className="shrink-0 text-amber-200">×{it.qty}</b>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

const SANTA_DOUBLE_IMAGE = "https://fwxqywivezsixamietps.supabase.co/storage/v1/object/public/assets/events/amigo-oculto/natal-em-dobro.webp?v=2";

// Aviso: a Liga não chegou à última categoria e o Papai Noel dobrou os itens dos kits.
export function SantaDoubleBanner({ bonds, goal }: { bonds?: number; goal?: number }) {
  return (
    <section className="overflow-hidden rounded-3xl border border-amber-300/50 bg-gradient-to-br from-[#5a1a2a] to-[#2a1747] text-center text-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={SANTA_DOUBLE_IMAGE} alt="Papai Noel emocionado duplicando as caixas de presente" width={1400} height={700} className="block h-auto w-full" />
      <div className="space-y-2 p-4 sm:p-5">
        <h2 className="font-serif text-xl font-extrabold text-amber-200 sm:text-2xl">🎅 O Papai Noel ficou com o coração quentinho!</h2>
        <p className="text-sm text-slate-100">Ele viu o empenho de todos para fazer o melhor Natal possível{bonds !== undefined && goal !== undefined ? <> ({bonds} de {goal} bengalas!)</> : null}. Por isso, resolveu aumentar os esforços e <b className="text-amber-200">dobrar a quantidade de itens das caixas de presente</b>.</p>
      </div>
    </section>
  );
}

// Cerimônia: -1 aviso do dobro (se houver) → 0 intro → 1 suspense → 2 revela quem tirou você → 3 sorteio dos 3 kits → 4 kit sorteado → 5 kit dobrado (se houver).
export function RevealCeremony({ giver, mine, packages, doubled, mimo, onClose }: { doubled: boolean; mimo: ResolvedItem | null; giver: Person; mine: MuralItem; packages: ResolvedPackage[]; onClose: () => void }) {
  const [stage, setStage] = useState(doubled ? -1 : 0);
  const byKey = new Map(packages.map((p) => [p.key, p]));
  const opts = mine.options.map((k) => byKey.get(k)).filter((p): p is ResolvedPackage => Boolean(p));
  const target = Math.max(0, mine.options.indexOf(mine.packageKey ?? ""));
  const won = byKey.get(mine.packageKey ?? "");
  useEffect(() => {
    const wait = stage === 4 && doubled ? 1800 : [2600, 3200, 3600][stage];
    if (wait === undefined) return;
    const t = setTimeout(() => setStage((s) => s + 1), wait);
    return () => clearTimeout(t);
  }, [stage, doubled]);
  return (
    <div className="ss-anim fixed inset-0 z-[60] flex flex-col items-center justify-center gap-5 overflow-y-auto p-5 text-center text-white" style={{ background: "radial-gradient(ellipse at top,#26104a,#0b1d3a 55%,#050b1c)" }}>
      <style>{CARD_CSS + REVEAL_CSS}</style>
      <Snow />
      {(stage === 2 || stage >= 4) && <Confetti />}
      <button className="absolute right-4 top-4 z-10 rounded-lg border border-white/20 bg-black/30 px-3 py-1.5 text-xs hover:bg-white/10" onClick={onClose}>Pular ✕</button>

      {stage === -1 && (
        <div className="relative w-full max-w-xl space-y-4" style={{ animation: "ss-zoom 1s ease both" }}>
          <SantaDoubleBanner />
          <button className="rounded-lg bg-amber-400 px-5 py-3 text-base font-bold text-slate-900 hover:bg-amber-300" onClick={() => setStage(0)}>🎁 Descobrir meu amigo oculto</button>
        </div>
      )}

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
          <p className="font-serif text-3xl font-bold">{mine.to}, quem será que tirou você?</p>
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
          <p className="text-sm text-slate-300">🎲 {mine.to}, só um deles é seu. O sorteio decide!</p>
          <Roulette options={opts} target={target} onDone={() => setStage(4)} />
        </div>
      )}

      {stage >= 4 && won && (
        <div className="relative w-full max-w-sm space-y-3" style={{ animation: "ss-zoom 1s ease both" }}>
          <p className="text-sm uppercase tracking-[0.3em] text-amber-300">O sorteio escolheu para você</p>
          <TierLabel tier={won.tier} />
          <PackageCard pkg={won} doubled={stage >= 5} />
          {stage >= 5 && <p className="ss-boost w-full text-sm font-bold text-emerald-200">🎅 O Papai Noel dobrou os itens da sua caixa!</p>}
          {mimo && (!doubled || stage >= 5) && <MimoCard mimo={mimo} />}
          <button className="w-full rounded-lg bg-amber-400 px-4 py-3 text-base font-bold text-slate-900 hover:bg-amber-300" onClick={onClose}>💌 Ir para meu cartão</button>
        </div>
      )}
      {stage >= 4 && !won && <button className="rounded-lg bg-amber-400 px-4 py-3 font-bold text-slate-900" onClick={onClose}>💌 Ir para meu cartão</button>}
    </div>
  );
}

// Total de cada item que o Papai Noel voador entregou durante o evento.
export function SantaGifts({ items }: { items: SantaGiftTotal[] }) {
  return (
    <section className="space-y-3 rounded-2xl border border-white/10 bg-black/25 p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-bold">🛷 Presentes que o Papai Noel deixou pelo caminho</h2>
        <p className="text-xs text-slate-300">Tudo o que a Liga pegou do Papai Noel voador em dezembro: {items.reduce((s, i) => s + i.times, 0)} presentes.</p>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map((i) => (
          <li key={i.name} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
            <span aria-hidden className="flex w-9 shrink-0 justify-center text-2xl">{i.cane ? <Cane size={32} /> : i.imageUrl ? <ItemIcon item={{ name: i.name, qty: i.qty, type: null, imageUrl: i.imageUrl }} size={36} /> : i.emoji}</span>
            <span className="min-w-0 flex-1 text-sm">{i.name}</span>
            <b className="shrink-0 text-amber-200">{i.qty.toLocaleString("pt-BR")}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Mural: quem tirou quem, as opções escolhidas e qual kit caiu.
export function Mural({ items, people, packages, doubled, onReplay }: { doubled?: boolean; items: MuralItem[]; people: Map<string, Person>; packages: ResolvedPackage[]; onReplay?: () => void }) {
  const byKey = new Map(packages.map((p) => [p.key, p]));
  const [open, setOpen] = useState<{ pkg: ResolvedPackage; hit: boolean; to: string } | null>(null);
  return (
    <section className="space-y-3 rounded-2xl border border-white/10 bg-black/25 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">🎅 Mural do Amigo Oculto</h2>
          <p className="text-xs text-slate-300">Todos os pares revelados, os presentes escolhidos e o que o sorteio decidiu. Clique em uma caixa para ver o conteúdo.</p>
        </div>
        {onReplay && <button className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" onClick={onReplay}>▶ Rever minha revelação</button>}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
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
                    <button type="button" key={k} disabled={!p} onClick={() => p && setOpen({ pkg: p, hit, to: g.to })} className={`rounded-lg border p-1.5 text-center text-[11px] leading-tight transition enabled:hover:border-amber-300 enabled:hover:opacity-100 ${hit ? "border-amber-300 bg-amber-300/20 ring-1 ring-amber-300" : "border-white/10 bg-black/20 opacity-60"}`}>
                      <div className="text-xl">{p?.emoji ?? "🎁"}</div>
                      <div>{p?.name ?? k}</div>
                      {hit && <div className="mt-0.5 font-bold text-amber-200">🎲 sorteado</div>}
                    </button>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
      {open && (
        <div role="dialog" aria-label={open.pkg.name} className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/80 p-4" onClick={() => setOpen(null)}>
          <div className="my-auto w-full max-w-sm space-y-3 rounded-2xl bg-[#0b1d3a] p-4" onClick={(ev) => ev.stopPropagation()}>
            <p className="text-center text-xs uppercase tracking-wider text-amber-200">{open.hit ? `🎲 Sorteado para ${open.to}${doubled ? " · em dobro" : ""}` : "Opção que não foi sorteada"}</p>
            <TierLabel tier={open.pkg.tier} />
            <PackageCard pkg={open.pkg} doubled={doubled && open.hit} />
            <button className="w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-sm hover:bg-white/20" onClick={() => setOpen(null)}>Fechar</button>
          </div>
        </div>
      )}
    </section>
  );
}
