"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { TurnLog } from "@/app/(app)/combates/liga-semanal/_components/league-battle-replay";
import { TrainerCanvas } from "@/components/trainer/trainer-canvas";
import { TYPE_HEX } from "@/components/replay/replay-canvas";
import type { Trainer } from "@/lib/trainer-creator/trainer";
import { art } from "@/lib/world-map/content";
import type { Throw } from "@/lib/world-map/game";
import { PADS, lightOf, sceneOf } from "@/lib/world-map/scene";

type Phase = "idle" | "fly" | "absorb" | "fall" | "shake" | "caught" | "broke" | "fled";
/** Um golpe da luta, já com o texto pronto. */
export type Hit = TurnLog & { attackerType?: string };

// As posições são os pés de cada um: tudo o que se mexe parte do chão.
const STYLE = `
@keyframes bs-breathe{50%{transform:scale(1.015,.975)}}
@keyframes bs-travel{from{left:29%;bottom:9%}to{left:73%;bottom:25%}}
@keyframes bs-arc{0%{transform:translateY(-55px) rotate(0)}50%{transform:translateY(-135px) rotate(540deg);animation-timing-function:ease-in}100%{transform:translateY(-70px) rotate(1080deg)}}
@keyframes bs-pitch{0%{transform:none}25%{transform:translateX(-8px) rotate(-7deg)}55%{transform:translateX(16px) rotate(8deg)}100%{transform:none}}
@keyframes bs-absorb{0%{transform:none;filter:none}35%{transform:scale(1.06);filter:brightness(0) invert(1) drop-shadow(0 0 14px #f0abfc)}100%{transform:translateY(-70px) scale(0);filter:brightness(0) invert(1) drop-shadow(0 0 14px #f0abfc)}}
@keyframes bs-beam{0%{opacity:0;transform:scale(.2)}40%{opacity:1}100%{opacity:0;transform:scale(1.7)}}
@keyframes bs-fall{0%{transform:translateY(-70px)}45%{transform:none}62%{transform:translateY(-26px)}78%{transform:none}89%{transform:translateY(-9px)}100%{transform:none}}
@keyframes bs-shake{0%,55%,100%{transform:none}14%{transform:translateX(-7px) rotate(-28deg)}38%{transform:translateX(7px) rotate(28deg)}}
@keyframes bs-struggle{0%,60%,100%{opacity:0;transform:scale(.2)}20%{opacity:.8;transform:translate(-8px,-26px) scale(.75)}40%{opacity:.8;transform:translate(8px,-32px) scale(.85)}}
@keyframes bs-click{0%{filter:brightness(1.9)}100%{filter:brightness(.72)}}
@keyframes bs-star{0%{opacity:0;transform:scale(.2)}25%{opacity:1}100%{opacity:0;transform:translate(var(--x),var(--y)) scale(1.3) rotate(200deg)}}
@keyframes bs-burst{0%{transform:scale(0);filter:brightness(0) invert(1)}45%{transform:scale(1.16);filter:brightness(0) invert(1)}60%{transform:scale(.96);filter:none}75%{transform:translateX(-7px)}88%{transform:translateX(7px)}100%{transform:none}}
@keyframes bs-pop{0%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-40px) scale(1.7)}}
@keyframes bs-run{0%{transform:none}14%{transform:translateY(-26px)}28%{transform:none}38%{transform:scaleX(-1)}100%{transform:translateX(340px) scaleX(-1);opacity:0}}
@keyframes bs-dust{0%{opacity:.8;transform:none}100%{opacity:0;transform:translate(-34px,-20px) scale(2.1)}}
@keyframes bs-lunge{0%,100%{transform:none}30%{transform:translate(calc(var(--to)*-10px),2px)}55%{transform:translate(calc(var(--to)*46px),-14px)}}
@keyframes bs-hurt{0%,45%{transform:none;filter:none}50%{filter:brightness(3)}58%{transform:translateX(calc(var(--to)*-14px));filter:brightness(.6) sepia(1) hue-rotate(-50deg) saturate(5)}70%{transform:translateX(calc(var(--to)*7px));filter:none}82%{transform:translateX(calc(var(--to)*-5px))}100%{transform:none}}
@keyframes bs-impact{0%,42%{opacity:0;transform:scale(.2) rotate(0)}52%{opacity:1;transform:scale(1) rotate(20deg)}100%{opacity:0;transform:scale(1.5) rotate(45deg)}}
@keyframes bs-number{0%,45%{opacity:0;transform:translateY(12px) scale(.6)}55%{opacity:1;transform:translateY(-6px) scale(1.25)}65%,85%{opacity:1;transform:translateY(-12px)}100%{opacity:0;transform:translateY(-26px)}}
@keyframes bs-faint{to{transform:translateY(24px) scaleY(.15);opacity:0}}
@keyframes bs-enter{from{opacity:0;transform:translateY(-30px) scale(.4);filter:brightness(3)}}
@media (prefers-reduced-motion:reduce){.ball-stage *{animation-duration:.01ms!important;animation-delay:0s!important;animation-iteration-count:1!important}.ball-stage .bs-number{animation:none!important}}
`;
const STARS = [[-70, -50], [-34, -88], [0, -100], [36, -86], [72, -48], [-52, -14], [54, -12]];
const ALLIES = ["left-[38%] bottom-[20%]", "left-[47%] bottom-[7%]", "left-[31%] bottom-[33%]"];

/** Quanto do quadro sobra embaixo do desenho, para apoiar os pés no chão. */
const gaps = new Map<string, number>();
function useGap(sprite: string) {
  const [gap, setGap] = useState(gaps.get(sprite) ?? 0.12);
  useEffect(() => {
    const known = gaps.get(sprite);
    if (known !== undefined) return setGap(known);
    let live = true;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      const canvas = document.createElement("canvas"), { width, height } = Object.assign(canvas, { width: image.naturalWidth, height: image.naturalHeight }), context = canvas.getContext("2d");
      if (!context || !width) return;
      context.drawImage(image, 0, 0);
      let last = height - 1;
      try { const { data } = context.getImageData(0, 0, width, height); while (last > 0 && !data.subarray(last * width * 4, (last + 1) * width * 4).some((value, i) => i % 4 === 3 && value > 40)) last--; } catch { return; } // imagem de fora sem permissão: fica a medida comum
      gaps.set(sprite, 1 - (last + 1) / height);
      if (live) setGap(1 - (last + 1) / height);
    };
    image.src = sprite;
    return () => { live = false; };
  }, [sprite]);
  return gap;
}

/** Mascote de pé no ponto (0,0) do pai. `to`: para que lado ele olha (1 direita). */
function Mon({ sprite, name, size, to, moves, motionKey }: { sprite: string; name: string; size: string; to: 1 | -1; moves?: string; motionKey: string }) {
  const gap = useGap(sprite);
  return (
    <div className={`absolute bottom-0 left-0 -translate-x-1/2 ${size}`}>
      <div key={motionKey} className="h-full w-full origin-bottom" style={{ "--to": to, animation: moves ?? "bs-breathe 2.6s ease-in-out infinite" } as React.CSSProperties}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={sprite} alt={name} className="h-full w-full object-contain object-bottom [image-rendering:pixelated]" style={{ transform: `translateY(${gap * 100}%) scaleX(${-to})` }} />
      </div>
    </div>
  );
}
function Shadow({ className }: { className: string }) {
  return <span aria-hidden className={`absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 rounded-[50%] bg-black/30 ${className}`} />;
}
function Ball({ item, open = false }: { item: string; open?: boolean }) {
  return <span className="block h-11 w-11 drop-shadow-[0_2px_1px_rgba(0,0,0,.35)] [image-rendering:pixelated]" style={{ backgroundImage: `url(${art(`bolas/${item}.png`)})`, backgroundSize: "100% 300%", backgroundPosition: `0 ${open ? 50 : 0}%` }} />;
}
/** Clarão na cor do golpe e o número. */
function Impact({ hit, high }: { hit: Hit; high: string }) {
  const color = TYPE_HEX[hit.attackerType ?? ""] ?? "#fde047", heal = hit.action === "HEAL";
  return (
    <div className={`absolute left-0 z-20 ${high}`}>
      <span aria-hidden className="absolute -left-12 -top-12 h-24 w-24" style={{ opacity: 0, background: `radial-gradient(circle,#fff 12%,${heal ? "#6ee7b7" : color} 48%,transparent 72%)`, clipPath: heal ? undefined : "polygon(50% 0,60% 34%,93% 15%,69% 46%,100% 62%,65% 63%,70% 100%,48% 69%,20% 92%,33% 60%,0 52%,34% 42%,17% 10%,43% 33%)", animation: "bs-impact .8s ease-out both" }} />
      <strong className={`bs-number absolute -left-20 -top-16 w-40 text-center text-2xl font-black [text-shadow:0_2px_0_#000,0_0_6px_#000] ${heal ? "text-emerald-300" : hit.critical ? "text-amber-300" : "text-white"}`} style={{ animation: "bs-number .95s ease-out both" }}>{heal ? "+" : "−"}{hit.damage}{hit.critical && <small className="block text-xs">Crítico!</small>}</strong>
    </div>
  );
}

type Ally = { id: string; name: string; sprite: string; down: boolean };
/** Cena do encontro. `shot` e `hit` já foram decididos pelas regras; aqui só se mostra. `onEnd` avisa quando a jogada da bola acaba. */
export function BallStage({ id, sprite, name, place, hour, allies, hit, beat, shot, gone, fainted, onEnd, trainer, children }: {
  id: string; sprite: string; name: string; place: string; hour: number; allies: Ally[]; hit: Hit | null; beat: number; shot: Throw | null; gone: boolean; fainted: boolean; onEnd: () => void; trainer: Trainer; children?: ReactNode;
}) {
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

  const inside = phase === "fall" || phase === "shake" || phase === "caught", hidden = inside || (gone && !fainted && phase === "idle"), open = phase === "absorb" || phase === "broke" || phase === "fled";
  const moves: Partial<Record<Phase, string>> = { absorb: "bs-absorb .7s ease-in forwards", broke: "bs-burst .9s ease-out both", fled: "bs-burst .7s ease-out, bs-run 1.3s .75s ease-in forwards" };
  const spin: Partial<Record<Phase, string>> = { fly: "bs-arc .75s ease-out forwards", fall: "bs-fall .75s ease-in forwards", shake: "bs-shake .95s ease-in-out infinite", caught: "bs-click .5s ease-out forwards", broke: "bs-pop .45s ease-out forwards", fled: "bs-pop .45s ease-out forwards" };
  const act = (who: string) => (!hit ? undefined : hit.targetId === who && hit.action !== "HEAL" ? "bs-hurt .9s ease-out" : hit.actorId === who ? "bs-lunge .7s ease-in-out" : undefined);
  const text = phase === "caught" ? "Capturado!" : phase === "broke" ? "Escapou!" : phase === "fled" ? "Fugiu!" : phase === "shake" ? `${name} está tentando sair…` : hit ? `${hit.actorName} ${hit.action === "HEAL" ? "recuperou vida de" : "acertou"} ${hit.targetName}` : null;
  const scene = sceneOf(place), tint = lightOf(scene, hour);
  const pad = (className: string) => <span aria-hidden className={`absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-b-[6px] border-black/35 opacity-90 ${className}`} style={{ backgroundColor: PADS[scene], backgroundImage: tint ? `linear-gradient(${tint},${tint})` : undefined, backgroundBlendMode: "multiply" }} />;
  return (
    <div className="ball-stage relative h-64 overflow-hidden rounded-2xl border border-white/15 shadow-inner sm:h-80" style={{ background: PADS[scene] }}>
      <style>{STYLE}</style>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={art(`cenas/${scene}.webp`)} alt="" className="absolute inset-0 h-full w-full object-cover" />
      {tint && <span aria-hidden className="absolute inset-0 mix-blend-multiply" style={{ background: tint }} />}

      <div className="absolute bottom-[25%] left-[73%]">
        {pad("h-10 w-40 sm:h-14 sm:w-64")}
        {!hidden && <Shadow className="h-4 w-20 sm:h-5 sm:w-28" />}
        {!hidden && <Mon sprite={sprite} name={name} size="h-32 w-32 sm:h-48 sm:w-48" to={-1} motionKey={fainted ? "faint" : hit ? `hit${beat}` : phase === "fly" ? "idle" : phase} moves={fainted && !hit ? "bs-faint .7s ease-in forwards" : moves[phase] ?? act(id)} />}
        {hit?.targetId === id && <Impact key={beat} hit={hit} high="bottom-16 sm:bottom-24" />}
        {phase === "absorb" && <span aria-hidden className="absolute -left-16 bottom-0 h-32 w-32 rounded-full bg-[radial-gradient(circle,#fff,rgba(244,114,182,.7)_45%,transparent_70%)]" style={{ animation: "bs-beam .7s ease-out forwards" }} />}
        {phase === "fled" && [0, 1, 2, 3].map((i) => <span key={i} aria-hidden className="absolute -top-3 h-6 w-6 rounded-full bg-amber-100/80" style={{ left: `${10 + i * 34}px`, opacity: 0, animation: `bs-dust .6s ${1.2 + i * 0.16}s ease-out` }} />)}
      </div>

      <div className="absolute bottom-[9%] left-[20%]">
        {pad("h-9 w-32 sm:h-12 sm:w-52")}
        <Shadow className="h-3 w-14 sm:h-4 sm:w-20" />
        {/* A folha deixa 6% de folga sob os pés e mais ainda dos lados. */}
        <div key={phase === "fly" ? "throw" : "stand"} className="absolute bottom-0 left-0 -ml-16 h-32 w-32 origin-bottom sm:-ml-[5.5rem] sm:h-44 sm:w-44" style={phase === "fly" ? { animation: "bs-pitch .6s ease-out" } : undefined}><TrainerCanvas trainer={trainer} direction={3} label="Você" className="h-full w-full translate-y-[6%]" /></div>
      </div>

      {allies.map((ally, i) => (
        <div key={ally.id} className={`absolute ${ALLIES[i]}`} style={{ zIndex: i === 1 ? 2 : undefined }}>
          <div className={`transition-opacity duration-500 ${ally.down ? "opacity-25" : ""}`}>
            <Shadow className="h-2.5 w-11 sm:h-3.5 sm:w-16" />
            <Mon sprite={ally.sprite} name={ally.name} size="h-20 w-20 sm:h-28 sm:w-28" to={1} motionKey={hit ? `hit${beat}` : "idle"} moves={act(ally.id) ?? (hit ? undefined : "bs-enter .35s ease-out, bs-breathe 2.6s .35s ease-in-out infinite")} />
          </div>
          {hit?.targetId === ally.id && <Impact key={beat} hit={hit} high="bottom-10 sm:bottom-14" />}
        </div>
      ))}

      {shot && phase !== "idle" && (
        <div aria-hidden className="absolute bottom-[25%] left-[73%] z-10" style={phase === "fly" ? { animation: "bs-travel .75s linear forwards" } : undefined}>
          {phase === "shake" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={sprite} alt="" className="absolute -left-16 bottom-0 h-32 w-32 max-w-none origin-bottom object-contain drop-shadow-[0_0_10px_#f0abfc] [image-rendering:pixelated]" style={{ animation: "bs-struggle .95s ease-in-out infinite" }} />
          )}
          {inside && <Shadow className="h-2.5 w-10" />}
          <div key={phase} className="absolute -left-[22px] bottom-0 -mb-1.5" style={{ animation: spin[phase], transform: phase === "absorb" ? "translateY(-70px)" : undefined }}><Ball item={shot.item} open={open} /></div>
          {phase === "caught" && STARS.map(([x, y], i) => <span key={i} className="absolute -left-3 bottom-2 text-2xl text-yellow-300 drop-shadow-[0_0_6px_#facc15]" style={{ "--x": `${x}px`, "--y": `${y}px`, opacity: 0, animation: `bs-star 1.1s ${0.35 + i * 0.05}s ease-out` } as React.CSSProperties}>★</span>)}
          {(phase === "broke" || phase === "fled") && <span className="absolute -left-14 -bottom-4 h-28 w-28 rounded-full bg-[radial-gradient(circle,#fff,rgba(253,224,71,.6)_45%,transparent_70%)]" style={{ animation: "bs-beam .5s ease-out forwards" }} />}
        </div>
      )}
      {text && <p role="status" className="absolute inset-x-2 bottom-1 z-20 mx-auto w-fit rounded-xl sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-3 border border-white/60 bg-slate-950/85 px-3 py-1.5 text-center text-xs font-black text-white sm:max-w-[52%] sm:text-base">{text}</p>}
      {children}
    </div>
  );
}
