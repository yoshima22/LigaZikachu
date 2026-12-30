"use client";

import { useEffect, useRef, useState } from "react";
import { LeagueBattleReplayModal, type TurnLog } from "@/app/(app)/combates/liga-semanal/_components/league-battle-replay";
import { AbilityStateChip } from "@/components/ability-lineup";
import { TypeBadges } from "@/components/mascot/type-badges";
import { resolveAbilitySlug } from "@/lib/abilities";
import { GYMS, type Npc } from "@/lib/world-map/content";
import { hpOf, teamOf, type Mascot } from "@/lib/world-map/game";
import { ROLES, fight, lineupProblem, makeQuiz, type Fight } from "@/lib/world-map/battle";
import { getPokemonName, getPokemonTypes, getSpriteUrl } from "@/lib/mascot-data";
import { leaderUrl, lookUrl, trainerSpot } from "@/lib/world-map/spots";
import { MascotCard, Sprite } from "./mascot-card";
import { Rules } from "./objectives";
import type { Game } from "./use-game";
import { BUTTON, FIELD, MAIN_BUTTON, plural } from "./ui";

// A charada fica guardada até a luta acontecer: fechar e abrir de novo não troca a pergunta nem a resposta.
const quizzes = new Map<string, { quiz: ReturnType<typeof makeQuiz>; answer: number | null }>();
function quizFor(npc: Npc) {
  if (!npc.rules?.some((rule) => rule.kind === "quiz")) return null;
  if (!quizzes.has(npc.id)) quizzes.set(npc.id, { quiz: makeQuiz(), answer: null });
  return quizzes.get(npc.id)!;
}

/** Neste modo a arena animada é o padrão; quem escolheu o clássico no perfil continua com ele. */
const replayStyle = () => { try { return localStorage.getItem("zc:replayStyle") === "classic" ? "classic" : "modern"; } catch { return "modern"; } };

export function BattleDialog({ npc, game, mascots, name, onClose }: { npc: Npc; game: Game; mascots: Mascot[]; name: string; onClose: () => void }) {
  const { save, dispatch } = game, dialog = useRef<HTMLDialogElement>(null);
  const team = teamOf(save, mascots).map((mascot) => ({ ...mascot, hp: hpOf(save, mascot.id), status: save.status[mascot.id], role: save.roles[mascot.id] ?? mascot.role }));
  const [ids, setIds] = useState<string[]>([]);
  const [asked] = useState(() => quizFor(npc)), quiz = asked?.quiz ?? null;
  const [answer, setAnswer] = useState(asked?.answer ?? null);
  const [result, setResult] = useState<(Fight & { note?: string }) | null>(null), [watching, setWatching] = useState(false);
  const picks = ids.flatMap((id) => team.find((mascot) => mascot.id === id) ?? []);
  const problem = team.length ? lineupProblem(npc, picks) ?? (quiz && answer === null ? "Responda à charada." : null) : "Você está sem time. Monte um em qualquer ponto com baú.";

  const leader = GYMS.some((gym) => gym.id === npc.id);

  // O replay da liga abre fora do diálogo, que cobriria tudo; por isso o diálogo fecha e volta.
  useEffect(() => { if (!watching) dialog.current?.showModal(); }, [watching]);

  const start = () => {
    const outcome = fight(npc, picks, quiz !== null && answer !== quiz.answer, save.boost?.kind === "charm" ? save.boost.type : null);
    // O resultado já vale daqui; o replay só mostra o que aconteceu.
    const applied = dispatch({ type: "battle", npc: npc.id, won: outcome.won, completed: outcome.completed, hp: outcome.hp, status: outcome.status }, true);
    if (!applied) return;
    quizzes.delete(npc.id);
    setResult({ ...outcome, note: applied.note });
    setWatching(true);
  };

  if (result && watching) return (
    <div>{/* a margem do espaçamento do pai fica aqui, e não na tela cheia do replay */}
    <LeagueBattleReplayModal
      playerAName={name} playerBName={npc.name} playerAId="player" winnerId={result.won ? "player" : npc.id} defaultStyle={replayStyle()}
      replay={result.log as TurnLog[]} lineupA={result.mine} lineupB={result.theirs}
      playerASurvivors={Object.values(result.hp).filter((hp) => hp > 0).length} resultNote={result.reason ?? undefined} onFinish={() => setWatching(false)}
    />
    </div>
  );
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="battle-title" className="!m-auto w-[min(94vw,760px)] rounded-2xl border border-slate-700 bg-slate-950 p-0 text-slate-300 backdrop:bg-black/70">
      <div className="space-y-4 p-5 text-sm">
        <div className="-mx-5 -mt-5 flex items-end gap-4 border-b border-slate-800 bg-[radial-gradient(circle_at_15%_100%,rgba(251,191,36,.25),transparent_45%)] px-5 pt-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={leader ? leaderUrl(npc.id) : lookUrl(trainerSpot(npc.id)?.look ?? "man")} alt="" className={`shrink-0 object-contain object-bottom [image-rendering:pixelated] ${leader ? "h-32 w-32" : "h-24 w-14"}`} />
          <div className="min-w-0 self-center pb-3">{leader && <p className="text-xs font-bold text-yellow-300">Líder de ginásio</p>}<h2 id="battle-title" className="text-xl font-bold text-white">{npc.name}</h2>{!result && <p className="mt-1">“{npc.intro}”</p>}</div></div>

        {!result && (
          <>
            <div className="flex flex-wrap gap-4">{npc.team.map((id, i) => <div key={i} className="text-center text-xs"><Sprite mascot={{ sprite: getSpriteUrl(id) }} className="mx-auto h-16 w-16" /><strong className="block text-slate-100">{getPokemonName(id)}</strong><span className="flex justify-center gap-1"><TypeBadges types={getPokemonTypes(id)} /></span><AbilityStateChip slug={resolveAbilitySlug({ pokemonId: id })} /></div>)}</div>
            {npc.rules && <div className="rounded-lg border border-amber-300/40 bg-amber-950/30 px-3 py-2"><h3 className="font-semibold text-amber-100">Regras desta luta</h3><Rules rules={npc.rules} team={team} /></div>}
            {quiz && <fieldset className="rounded-lg border border-slate-700 p-3"><legend className="px-1 font-semibold text-white">{quiz.question}</legend><div className="grid grid-cols-2 gap-2">{quiz.options.map((option, i) => <button key={option} type="button" disabled={answer !== null} onClick={() => { setAnswer(i); quizzes.set(npc.id, { quiz, answer: i }); }} className={`${BUTTON} ${answer !== null && i === quiz.answer ? "!border-emerald-300 !opacity-100" : answer === i ? "!border-red-400" : ""}`}>{option}</button>)}</div>{answer !== null && <p className="mt-2 text-xs">{answer === quiz.answer ? "Certo! Nenhuma penalidade." : "Errado. Seu time começa com menos vida."}</p>}</fieldset>}
            <div>
              <h3 className="font-semibold text-white">Quem vai lutar? Até {plural(npc.team.length, "mascote", "mascotes")}.</h3>
              {npc.team.length > 1 && <p className="text-xs text-slate-400">Se você levar menos, o outro lado também leva menos.</p>}
              <div className="mt-2 grid items-start gap-2 sm:grid-cols-2">{team.map((mascot) => {
                const chosen = ids.includes(mascot.id);
                return <MascotCard key={mascot.id} mascot={mascot} save={save} active={chosen}>
                  <button type="button" aria-pressed={chosen} disabled={mascot.hp <= 0} onClick={() => setIds(chosen ? ids.filter((id) => id !== mascot.id) : [...ids, mascot.id].slice(-npc.team.length))} className={`${BUTTON} flex-1`}>{chosen ? "Tirar da luta" : "Escolher"}</button>
                  {chosen && <select aria-label={`Postura de ${mascot.name}`} value={mascot.role} onChange={(event) => dispatch({ type: "role", mascot: mascot.id, role: event.target.value })} className={`${FIELD} flex-1`}>{ROLES.map((role) => <option key={role.id} value={role.id}>{role.label}</option>)}</select>}
                </MascotCard>;
              })}</div>
            </div>
            <div className="sticky bottom-0 -mx-5 -mb-5 space-y-2 border-t border-slate-800 bg-slate-950 px-5 py-4">
              {problem && <p role="status" className="text-amber-200">{problem}</p>}
              <div className="flex gap-2"><button type="button" disabled={Boolean(problem)} onClick={start} className={`${MAIN_BUTTON} flex-1`}>Lutar</button><button type="button" className={BUTTON} onClick={() => dialog.current?.close()}>Agora não</button></div>
            </div>
          </>
        )}

        {result && (
          <div role="status" className="space-y-3">
            <p className={`text-lg font-bold ${result.won && result.completed ? "text-emerald-300" : "text-amber-200"}`}>{result.note}</p>
            {result.reason && <p>{result.reason}</p>}
            <p className="text-xs text-slate-400">A luta levou {plural(result.rounds, "rodada", "rodadas")}. Seu time saiu assim:</p>
            <div className="grid items-start gap-2 sm:grid-cols-2">{picks.map((mascot) => <MascotCard key={mascot.id} mascot={mascot} save={save} />)}</div>
            <div className="flex gap-2"><button type="button" className={`${MAIN_BUTTON} flex-1`} onClick={() => dialog.current?.close()}>Continuar</button><button type="button" className={BUTTON} onClick={() => setWatching(true)}>Rever a luta</button></div>
          </div>
        )}
      </div>
    </dialog>
  );
}
