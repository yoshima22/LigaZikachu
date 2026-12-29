"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Throw } from "@/lib/world-map/game";

type Phase = "idle" | "fly" | "absorb" | "fall" | "shake" | "caught" | "broke" | "fled";
const STYLE = `
.ball-stage{--spot:68%}
@keyframes bs-bob{50%{transform:translateY(-6px)}}
@keyframes bs-travel{from{left:14%}to{left:var(--spot)}}
@keyframes bs-arc{0%{transform:translateY(20px) rotate(0)}50%{transform:translateY(-95px) rotate(540deg);animation-timing-function:ease-in}100%{transform:translateY(-30px) rotate(1080deg)}}
@keyframes bs-absorb{0%{transform:none;filter:none}35%{transform:scale(1.06);filter:brightness(0) invert(1) drop-shadow(0 0 14px #f0abfc)}100%{transform:translateY(-10px) scale(0);filter:brightness(0) invert(1) drop-shadow(0 0 14px #f0abfc)}}
@keyframes bs-beam{0%{opacity:0;transform:scale(.2)}40%{opacity:1}100%{opacity:0;transform:scale(1.7)}}
@keyframes bs-fall{0%{transform:translateY(-30px)}45%{transform:translateY(62px)}62%{transform:translateY(34px)}78%{transform:translateY(62px)}89%{transform:translateY(52px)}100%{transform:translateY(62px)}}
@keyframes bs-shake{0%,55%,100%{transform:translateY(62px) rotate(0)}14%{transform:translate(-7px,62px) rotate(-28deg)}38%{transform:translate(7px,62px) rotate(28deg)}}
@keyframes bs-struggle{0%,60%,100%{opacity:0;transform:translateY(20px) scale(.2)}20%{opacity:.75;transform:translate(-8px,2px) scale(.75)}40%{opacity:.75;transform:translate(8px,-2px) scale(.85)}}
@keyframes bs-click{0%{filter:brightness(1.9)}100%{filter:brightness(.72)}}
@keyframes bs-star{0%{opacity:0;transform:translate(0,40px) scale(.2)}25%{opacity:1}100%{opacity:0;transform:translate(var(--x),var(--y)) scale(1.3) rotate(200deg)}}
@keyframes bs-burst{0%{transform:scale(0);filter:brightness(0) invert(1)}45%{transform:scale(1.16);filter:brightness(0) invert(1)}60%{transform:scale(.96);filter:none}75%{transform:translateX(-7px)}88%{transform:translateX(7px)}100%{transform:none}}
@keyframes bs-pop{0%{opacity:1;transform:translateY(62px)}100%{opacity:0;transform:translateY(20px) scale(1.7)}}
@keyframes bs-run{0%{transform:none}14%{transform:translateY(-26px)}28%{transform:none}38%{transform:scaleX(-1)}100%{transform:translateX(320px) scaleX(-1);opacity:0}}
@keyframes bs-dust{0%{opacity:.8;transform:none}100%{opacity:0;transform:translate(-34px,-20px) scale(2.1)}}
`;
const STARS = [[-70, -50], [-34, -88], [0, -100], [36, -86], [72, -48], [-52, -14], [54, -12]];

function Ball({ item, open = false }: { item: string; open?: boolean }) {
  return <span className="block h-12 w-12 [image-rendering:pixelated]" style={{ backgroundImage: `url(/mundo/bolas/${item}.png)`, backgroundSize: "100% 300%", backgroundPosition: `0 ${open ? 50 : 0}%` }} />;
}

/** Cena do encontro. `shot` é uma jogada já decidida pelas regras; aqui só se mostra. `onEnd` avisa quando a cena acaba. */
export function BallStage({ sprite, name, shot, gone, onEnd, trainer, children }: { sprite: string; name: string; shot: Throw | null; gone: boolean; onEnd: () => void; trainer: ReactNode; children?: ReactNode }) {
  const [phase, setPhase] = useState<Phase>("idle"), end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (!shot) return setPhase("idle");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const steps: [Phase, number][] = calm ? [[shot.result, 600]] : [["fly", 750], ["absorb", 700], ["fall", 750], ...(shot.shakes ? [["shake", 950 * shot.shakes] as [Phase, number]] : []), [shot.result, shot.result === "caught" ? 1700 : shot.result === "fled" ? 2100 : 1000]];
    const timers: number[] = [];
    let at = 0;
    for (const [next, length] of steps) { timers.push(window.setTimeout(() => setPhase(next), at)); at += length; }
    timers.push(window.setTimeout(() => end.current(), at));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [shot]);

  const inside = phase === "fall" || phase === "shake" || phase === "caught", hidden = inside || (gone && phase === "idle");
  const moves: Partial<Record<Phase, string>> = { idle: "bs-bob 2.4s ease-in-out infinite", fly: "bs-bob 2.4s ease-in-out infinite", absorb: "bs-absorb .7s ease-in forwards", broke: "bs-burst .9s ease-out both", fled: "bs-burst .7s ease-out, bs-run 1.3s .75s ease-in forwards" };
  const spin: Partial<Record<Phase, string>> = { fly: "bs-arc .75s ease-out forwards", fall: "bs-fall .75s ease-in forwards", shake: "bs-shake .95s ease-in-out infinite", caught: "bs-click .5s ease-out forwards", broke: "bs-pop .45s ease-out forwards", fled: "bs-pop .45s ease-out forwards" };
  const text = phase === "caught" ? "Capturado!" : phase === "broke" ? "Escapou!" : phase === "fled" ? "Fugiu!" : phase === "shake" ? `${name} está tentando sair…` : null;
  return (
    <div className="ball-stage relative h-60 overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(ellipse_at_68%_88%,rgba(190,242,100,.5),transparent_38%),linear-gradient(#38bdf8_0%,#bae6fd_46%,#65a30d_47%,#3f6212_100%)] sm:h-72">
      <style>{STYLE}</style>
      <span aria-hidden className="absolute bottom-8 left-[68%] h-7 w-40 -translate-x-1/2 rounded-[50%] bg-black/25" />
      <span aria-hidden className="absolute bottom-1 left-[14%] h-5 w-24 -translate-x-1/2 rounded-[50%] bg-black/25" />
      <div className="absolute bottom-0 left-[14%] h-28 w-28 -translate-x-1/2 sm:h-32 sm:w-32">{trainer}</div>
      {!hidden && (
        <div className="absolute bottom-5 left-[68%] -translate-x-1/2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={phase === "fly" ? "idle" : phase} src={sprite} alt={name} style={{ animation: moves[phase] }} className="h-36 w-36 origin-bottom object-contain [image-rendering:pixelated] motion-reduce:!animate-none sm:h-44 sm:w-44" />
        </div>
      )}
      {phase === "absorb" && <span aria-hidden className="absolute bottom-[30%] left-[68%] -ml-14 h-28 w-28 rounded-full bg-[radial-gradient(circle,#fff,rgba(244,114,182,.7)_45%,transparent_70%)]" style={{ animation: "bs-beam .7s ease-out forwards" }} />}
      {shot && phase !== "idle" && (
        <div aria-hidden className="absolute bottom-[42%] left-[68%] z-10 -ml-6" style={phase === "fly" ? { animation: "bs-travel .75s linear forwards" } : undefined}>
          <div key={phase} style={{ animation: spin[phase], transform: phase === "absorb" ? "translateY(-30px)" : inside ? "translateY(62px)" : undefined }}><Ball item={shot.item} open={phase === "absorb" || phase === "broke" || phase === "fled"} /></div>
          {phase === "shake" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={sprite} alt="" className="absolute -top-12 left-1/2 -ml-16 h-32 w-32 max-w-none object-contain drop-shadow-[0_0_10px_#f0abfc] [image-rendering:pixelated]" style={{ animation: "bs-struggle .95s ease-in-out infinite" }} />
          )}
          {phase === "caught" && STARS.map(([x, y], i) => <span key={i} className="absolute left-3 top-6 text-2xl text-yellow-300 drop-shadow-[0_0_6px_#facc15]" style={{ "--x": `${x}px`, "--y": `${y}px`, opacity: 0, animation: `bs-star 1.1s ${0.35 + i * 0.05}s ease-out` } as React.CSSProperties}>★</span>)}
          {(phase === "broke" || phase === "fled") && <span className="absolute -left-8 top-6 h-28 w-28 rounded-full bg-[radial-gradient(circle,#fff,rgba(253,224,71,.6)_45%,transparent_70%)]" style={{ animation: "bs-beam .5s ease-out forwards" }} />}
        </div>
      )}
      {phase === "fled" && [0, 1, 2, 3].map((i) => <span key={i} aria-hidden className="absolute bottom-7 h-6 w-6 rounded-full bg-amber-100/80" style={{ left: `${70 + i * 7}%`, opacity: 0, animation: `bs-dust .6s ${1.2 + i * 0.16}s ease-out` }} />)}
      {text && <p role="status" className="absolute inset-x-0 bottom-2 z-20 mx-auto w-fit rounded-full border border-white/70 bg-slate-950/85 px-5 py-1.5 text-lg font-black text-white">{text}</p>}
      {children}
    </div>
  );
}
