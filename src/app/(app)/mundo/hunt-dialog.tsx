"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LeagueBattleReplayModal, type TurnLog } from "@/app/(app)/combates/liga-semanal/_components/league-battle-replay";
import { TypeBadges } from "@/components/mascot/type-badges";
import type { Trainer } from "@/lib/trainer-creator/trainer";
import { HUNT, ITEMS, iconUrl, isBall, type ItemId } from "@/lib/world-map/content";
import { throwChance, fleeChance, hpOf, teamOf, type Mascot, type Throw } from "@/lib/world-map/game";
import { nameOf } from "@/lib/world-map/map";
import { advise, bestBall, forecast } from "@/lib/world-map/capture";
import type { Skirmish } from "@/lib/world-map/battle";
import { Speech } from "./capture-guide";
import { BallStage, type Hit } from "./ball-stage";
import { Sprite, StatusChip } from "./mascot-card";
import type { Game } from "./use-game";
import { BUTTON, MAIN_BUTTON, hourAt, plural } from "./ui";

const BEAT = 950; // duração de cada golpe na cena
const BALLS = (Object.keys(ITEMS) as ItemId[]).filter(isBall);
const bar = (share: number) => (share > 0.5 ? "bg-emerald-400" : share > 0.2 ? "bg-amber-400" : "bg-rose-500");

/** Encontro com um mascote do jogador: enfraquecer por alguns turnos e jogar a bola. Fechar não perde o encontro. */
export function HuntDialog({ game, target, mascots, trainer, name, onClose }: { game: Game; target: Mascot; mascots: Mascot[]; trainer: Trainer; name: string; onClose: () => void }) {
  const { save, dispatch } = game, dialog = useRef<HTMLDialogElement>(null);
  const [ids, setIds] = useState<string[]>([]), [turns, setTurns] = useState(2);
  const [fought, setFought] = useState<(Skirmish & { hits: Hit[]; from: number }) | null>(null), [beat, setBeat] = useState(-1), [watching, setWatching] = useState(false);
  const [shot, setShot] = useState<Throw | null>(null), [ending, setEnding] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const [last, setLast] = useState(save.wild);
  const wild = save.wild?.id === target.id ? save.wild : null, seen = wild ?? last; // depois do fim, a tela ainda mostra como ele estava
  useEffect(() => { if (wild) setLast(wild); }, [wild]);
  useEffect(() => { if (!watching) dialog.current?.showModal(); }, [watching]);
  const hits = fought?.hits.length ?? 0, fighting = beat >= 0 && beat < hits;
  useEffect(() => { if (!fighting) return; const timer = window.setTimeout(() => setBeat(beat + 1), BEAT); return () => window.clearTimeout(timer); }, [beat, fighting]);
  const team = teamOf(save, mascots).map((mascot) => ({ ...mascot, hp: hpOf(save, mascot.id), status: save.status[mascot.id], role: save.roles[mascot.id] ?? mascot.role }));
  const chosen = `${ids.join()}|${turns}`, life = team.map((mascot) => `${mascot.id}${mascot.hp}${mascot.status}${mascot.role}`).join(), balls = BALLS.map((item) => save.bag[item] ?? 0).join();
  // As contas usam o motor de luta: só refaz quando muda o alvo, o time, a escolha ou as bolas.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const advice = useMemo(() => (wild ? advise(save, wild, target, team, HUNT.maxTurns) : null), [wild?.hp, wild?.status, wild?.turns, target.id, life, balls]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => { const line = ids.flatMap((id) => team.find((mascot) => mascot.id === id && mascot.hp > 0) ?? []); return wild && line.length ? forecast(save, wild, target, line, turns) : null; }, [wild?.hp, wild?.status, wild?.turns, target.id, life, balls, chosen]);
  if (!seen) return null;
  const picks = ids.flatMap((id) => team.find((mascot) => mascot.id === id && mascot.hp > 0) ?? []);
  const rarity = target.originLabel ?? "Origem desconhecida", busy = shot !== null || fighting || !wild || game.busy;
  // Durante a luta, a vida mostrada acompanha os golpes já dados.
  const hit = fighting ? fought!.hits[beat] : null, lifeOf = (id: string, max: number, from: number) => { const last = fought!.hits.slice(0, beat + 1).filter((item) => item.targetId === id && item.targetHpAfter !== undefined).at(-1); return last ? Math.max(0, last.targetHpAfter! / max) : from; };
  const lost = !fighting && !wild && fought !== null && fought.wildHp <= 0;
  const shown = hit ? lifeOf(target.id, fought!.theirs[0].maxHp!, fought!.from) : lost ? 0 : seen.hp;
  const line = fighting ? fought!.mine.map((unit) => ({ mascot: team.find((mascot) => mascot.id === unit.id)!, hp: lifeOf(unit.id, unit.maxHp!, (unit.startHp ?? unit.maxHp!) / unit.maxHp!) })) : picks.map((mascot) => ({ mascot, hp: mascot.hp }));

  const attack = async () => {
    const outcome = await dispatch({ type: "attack", picks: picks.map((mascot) => mascot.id), turns }, true), result = outcome?.skirmish;
    if (!result) return;
    if (outcome.defeated) setEnding(`${target.name} foi derrotado. ${target.sample ? "Como é de exemplo, só descansa por um dia." : `Ele ficou ferido na sua conta e só volta a aparecer depois de ${HUNT.restHours} horas e já curado.`}`);
    setNote(`${target.name} está com ${Math.ceil(result.wildHp * 100)}% da vida. Hora da bola?`);
    setFought({ ...result, from: seen.hp, hits: (result.log as Hit[]).filter((item) => item.damage > 0) });
    setBeat(0);
  };
  const toss = async (item: ItemId) => { const outcome = await dispatch({ type: "throw", item }, true); if (outcome?.throw) { setShot(outcome.throw); setNote(outcome.note ?? null); if (outcome.throw.result !== "broke") setEnding(outcome.note ?? null); } };

  if (fought && watching) return (
    <div>
      <LeagueBattleReplayModal playerAName={name} playerBName={target.name} playerAId="player" winnerId={fought.wildHp <= 0 ? "player" : Object.values(fought.hp).every((hp) => hp <= 0) ? "wild" : null} unfinished
        replay={fought.log as TurnLog[]} lineupA={fought.mine} lineupB={fought.theirs} playerASurvivors={Object.values(fought.hp).filter((hp) => hp > 0).length} playerBSurvivors={fought.wildHp > 0 ? 1 : 0}
        resultNote={fought.wildHp > 0 ? `${target.name} ficou com ${Math.ceil(fought.wildHp * 100)}% da vida` : `${target.name} foi derrotado`} onFinish={() => setWatching(false)} />
    </div>
  );
  return (
    <dialog ref={dialog} onClose={onClose} onCancel={(event) => { if (shot || fighting) event.preventDefault(); }} aria-labelledby="hunt-title" className="!m-auto w-[min(96vw,820px)] rounded-3xl border border-emerald-300/30 bg-slate-950 p-0 text-sm text-slate-300 backdrop:bg-black/75">
      <div className="space-y-4 p-4 sm:p-5">
        <BallStage id={target.id} sprite={target.sprite} name={target.name} place={seen.place} hour={hourAt(game.now)} trainer={trainer} shot={shot} hit={hit} beat={beat} gone={!wild && !save.caught.includes(target.id)} fainted={lost}
          allies={line.map(({ mascot, hp }) => ({ id: mascot.id, name: mascot.name, sprite: mascot.sprite, down: hp <= 0 }))} onEnd={() => setShot(null)}>
          <div className="absolute left-3 top-3 w-44 rounded-xl border border-white/30 bg-slate-950/85 p-2.5 text-xs sm:w-60">
            <p className="flex justify-between gap-2"><strong id="hunt-title" className="truncate text-sm text-white">{target.name}{target.shiny && " ✨"}</strong><span>Nv. {target.level}</span></p>
            <p className="mt-1 flex flex-wrap items-center gap-1"><TypeBadges types={target.types} /><StatusChip status={seen.status} fainted={shown <= 0} /></p>
            <div className="mt-1.5 flex items-center gap-2"><span className="h-2 flex-1 overflow-hidden rounded-full bg-white/15"><span className={`block h-full transition-[width] duration-700 ${bar(shown)}`} style={{ width: `${shown * 100}%` }} /></span><span className="tabular-nums">{Math.ceil(shown * 100)}%</span></div>
            <p className="mt-1 text-slate-300">{rarity}{target.sample && ", de exemplo"}</p>
          </div>
        </BallStage>

        {fighting && <div className="flex items-center justify-between gap-3"><p>Golpe {beat + 1} de {hits}</p><button type="button" className={BUTTON} onClick={() => setBeat(hits)}>Pular luta</button></div>}
        {ending && !shot && !fighting ? (
          <div role="status" className="space-y-3 text-center"><p className="text-lg font-bold text-white">{ending}</p><button type="button" className={`${MAIN_BUTTON} w-full`} onClick={() => dialog.current?.close()}>Continuar</button></div>
        ) : (
          <>
            {note && !shot && !fighting && <p role="status" className="rounded-xl bg-white/5 px-3 py-2 text-center font-semibold text-white">{note}{fought && beat >= hits && <button type="button" className="ml-2 text-xs text-cyan-200 underline" onClick={() => setWatching(true)}>Ver a luta em detalhe</button>}</p>}
            {wild && !shot && !fighting && (() => { const ball = bestBall(save, wild, target), names = advice && new Intl.ListFormat("pt-BR").format(advice.picks.map((mascot) => mascot.name)); return (
              <Speech mascot={advice?.picks[0] ?? team.find((mascot) => mascot.hp > 0)} className="text-xs leading-5">
                {!ball ? <>Estamos sem bolas. Feche esta janela e compre em um mercado: ele espera em {nameOf(wild.place)}.</>
                  : advice ? <>{advice.picks.length > 1 ? `${new Intl.ListFormat("pt-BR").format(["Eu", ...advice.picks.slice(1).map((mascot) => mascot.name)])} lutamos` : "Eu luto"} por {plural(advice.turns, "turno", "turnos")} e ele deve ficar com uns {Math.round(advice.forecast.average * 100)}% da vida. A chance da bola vai de {Math.round(ball.chance * 100)}% para cerca de {Math.round(advice.forecast.chance * 100)}%.
                    <button type="button" aria-label={`Usar a dica: ${names}, ${plural(advice.turns, "turno", "turnos")}`} disabled={busy} className="ml-1.5 font-bold text-white underline underline-offset-2" onClick={() => { setIds(advice.picks.map((mascot) => mascot.id)); setTurns(advice.turns); }}>Usar esta dica</button></>
                  : <>Lutar mais é arriscado ou quase não ajuda. Jogue a {ITEMS[ball.item].name} agora: {Math.round(ball.chance * 100)}% de chance.</>}
              </Speech>); })()}
            <div className={`grid gap-4 md:grid-cols-2 ${busy ? "pointer-events-none opacity-50" : ""}`}>
              <section className="space-y-2.5">
                <h3 className="font-bold text-white">1. Enfraqueça</h3>
                <ul className="grid grid-cols-3 gap-2">{team.map((mascot) => { const chosen = ids.includes(mascot.id), life = line.find((item) => item.mascot.id === mascot.id)?.hp ?? mascot.hp; return (
                  <li key={mascot.id}><button type="button" aria-pressed={chosen} disabled={busy || mascot.hp <= 0} onClick={() => setIds(chosen ? ids.filter((id) => id !== mascot.id) : [...ids, mascot.id].slice(-HUNT.maxPicks))} className={`w-full rounded-xl border p-1.5 text-center text-xs disabled:opacity-40 ${chosen ? "border-emerald-300 bg-emerald-950/60" : "border-slate-700 bg-slate-900/60 hover:border-slate-500"}`}>
                    <Sprite mascot={mascot} className="mx-auto h-12 w-12" /><span className="block truncate font-semibold text-slate-100">{mascot.name}</span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/10"><span className={`block h-full ${bar(life)}`} style={{ width: `${life * 100}%` }} /></span>
                  </button></li>); })}</ul>
                <label className="flex items-center gap-3 text-xs">Turnos de luta <input type="range" min={1} max={HUNT.maxTurns} value={turns} disabled={busy} onChange={(event) => setTurns(Number(event.target.value))} className="flex-1 accent-emerald-300" /><strong className="w-4 text-center text-base text-white">{turns}</strong></label>
                {plan && <p className="text-xs">Deve sobrar {Math.round(plan.low * 100) === Math.round(plan.high * 100) ? "" : `de ${Math.round(plan.low * 100)}% a `}{Math.round(plan.high * 100)}% da vida dele. {plan.risk > 0 || plan.low < 0.05 ? <strong className="text-rose-300">Risco de derrotar: diminua os turnos.</strong> : <span className="text-emerald-300">Sem risco de derrotar, pela estimativa.</span>}</p>}
                <button type="button" disabled={busy || !picks.length} onClick={attack} className={`${MAIN_BUTTON} w-full`}>{picks.length ? `Lutar por ${plural(turns, "turno", "turnos")}` : `Escolha até ${HUNT.maxPicks} do seu time`}</button>
                <p className="text-xs text-amber-200">Cuidado: se a vida chegar a zero, ele é derrotado{target.sample ? " e some por um dia." : " e fica ferido na sua conta, fora deste modo também."}</p>
              </section>
              <section className="space-y-2.5">
                <h3 className="font-bold text-white">2. Jogue a bola</h3>
                <ul className="grid grid-cols-2 gap-2">{BALLS.map((item) => { const amount = save.bag[item] ?? 0; return (
                  <li key={item}><button type="button" disabled={busy || !amount} title={ITEMS[item].text} onClick={() => toss(item)} className="flex w-full items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/60 p-1.5 text-left text-xs hover:border-yellow-300 disabled:opacity-35 disabled:hover:border-slate-700">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={iconUrl(item)} alt="" className="h-9 w-9 shrink-0 object-contain [image-rendering:pixelated]" />
                    <span className="min-w-0 flex-1"><strong className="block truncate text-slate-100">{ITEMS[item].name}</strong><span className="font-bold text-amber-200">x{amount}</span> · {Math.round(throwChance(save, item, seen, target) * 100)}% de chance</span>
                  </button></li>); })}</ul>
                <p className="text-xs text-slate-400">Se a bola falhar, há {Math.round(fleeChance(seen, target) * 100)}% de chance de ele fugir. Fugir não machuca: ele volta em outra busca.</p>
              </section>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-3"><button type="button" disabled={busy} className={`${BUTTON} flex-1`} onClick={() => { void dispatch({ type: "leaveWild" }); dialog.current?.close(); }}>Deixar ir embora</button><button type="button" disabled={busy} className={`${BUTTON} flex-1`} onClick={() => dialog.current?.close()}>Fechar e usar itens (ele espera em {nameOf(seen.place)})</button></div>
          </>
        )}
      </div>
    </dialog>
  );
}
