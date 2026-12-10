"use client";

import { createPortal } from "react-dom";
import { useMemo, useState, useTransition } from "react";
import { Film, Flag, Swords } from "lucide-react";
import { ModernReplayModal } from "@/components/replay/modern-replay-modal";
import { BattleAnimationModal, type AnimTurn, type MascotInfo } from "@/app/(app)/arena-z/_components/arena-z-buttons";
import { buildModernReplay } from "@/lib/replay-modern";
import { getCombatRoleLabel, normalizeCombatRole } from "@/lib/combat-roles";
import { PVE_CONFIG } from "@/lib/pve-challenge/config";
import type { FightView, PveMascotCard, getPveState } from "@/lib/pve-challenge/service";
import { pveFightAction, pveQuitAction } from "../actions";
import { Bar, ModeIcon, Panel, Pill, type ModeTheme } from "./pve-ui";
import { RunReport } from "./report";
import { runScore } from "@/lib/pve-challenge/support";

type State = Awaited<ReturnType<typeof getPveState>>;

export function RunStage({
  state, theme, onRefresh, notify,
}: {
  state: State;
  theme: ModeTheme;
  onRefresh: () => Promise<void>;
  notify: (m: string | null) => void;
}) {
  const run = state.run!;
  const [fight, setFight] = useState<FightView | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [busy, start] = useTransition();
  const [fighting, setFighting] = useState(false);

  const team = useMemo(() => {
    const byId = new Map(state.mascots.map((m) => [m.id, m]));
    return run.mascotIds.map((id) => byId.get(id)).filter((m): m is PveMascotCard => !!m);
  }, [state.mascots, run.mascotIds]);

  const replay = useMemo(() => {
    if (!fight) return null;
    const r = fight.replay;
    const data = buildModernReplay(r.lineA, r.lineB, r.log, {
      winnerName: fight.won ? r.sideA : r.sideB,
      sideNames: { A: r.sideA, B: r.sideB },
    });
    // Imagens customizadas (e shiny) entram no canvas no lugar do sprite padrão.
    data.teams = data.teams.map((c) => (r.sprites[c.id] ? { ...c, sprite: r.sprites[c.id] } : c));
    return data;
  }, [fight]);

  // Estilo do replay: preferência do perfil (clássico por padrão); dá para alternar na hora.
  const [replayModern, setReplayModern] = useState(() => {
    try { return localStorage.getItem("zc:replayStyle") === "modern"; } catch { return false; }
  });
  // Mesmo log, no formato do replay clássico (o mesmo da Arena Z).
  const classic = useMemo(() => {
    if (!fight) return null;
    const r = fight.replay;
    const toInfo = (list: typeof r.lineA, lv: { level: number }[]): MascotInfo[] => list.map((m, i) => ({
      id: m.id, pokemonId: m.pokemonId ?? 0, name: m.name ?? "?", level: lv[i]?.level ?? 0, maxHp: m.maxHp ?? 1, slot: m.ability?.slot,
      ability: m.ability ? { slug: m.ability.slug, state: (m.ability.state ?? "NONE") as "ACTIVE" | "REDUCED" | "OFF" | "NONE", factor: m.ability.factor ?? 0, reason: m.ability.reason ?? null } : null,
    }));
    const mine = toInfo(r.lineA, fight.mine);
    const theirs = toInfo(r.lineB, fight.theirs);
    const all = new Map([...mine, ...theirs].map((m) => [m.id, m]));
    const mineIds = new Set(mine.map((m) => m.id));
    const turns: AnimTurn[] = r.log.map((t) => ({
      turn: t.turn, action: t.action, hpAfter: t.targetHpAfter,
      attackerId: t.actorId, attackerName: all.get(t.actorId)?.name ?? "?", attackerPokemonId: all.get(t.actorId)?.pokemonId ?? 0,
      defenderId: t.targetId, defenderName: all.get(t.targetId)?.name ?? "?", defenderPokemonId: all.get(t.targetId)?.pokemonId ?? 0,
      damage: t.damage, advantageApplied: !!t.advantageApplied, isPlayerAttacker: mineIds.has(t.actorId),
      actorRole: t.actorRole, targetRole: t.targetRole, effect: t.effect, attackerType: t.attackerType,
      typeStep: t.typeStep, typeDelta: t.typeDelta, critical: t.critical, guardianIntercept: t.guardianIntercept ?? null,
      debuffEvents: (t.debuffEvents ?? undefined) as unknown[] | undefined,
    }));
    return { turns, mine, theirs };
  }, [fight]);

  const onFight = () => start(async () => {
    notify(null);
    setFighting(true);
    const r = await pveFightAction(run.id);
    setFighting(false);
    if (!r.ok) return notify(r.error);
    setFight(r.data);
    setReplayOpen(true); // o resultado só aparece depois que o replay fecha
  });
  const onContinue = () => start(async () => { setFight(null); await onRefresh(); });
  const onQuit = () => start(async () => {
    if (!confirm(`Desistir agora? ${PVE_CONFIG.quitFeePct * 100}% do banco fica como taxa.`)) return;
    const r = await pveQuitAction(run.id);
    if (!r.ok) return notify(r.error);
    const e = r.data;
    notify(e.granted > 0 ? `Encerrado: +${e.granted} moedas${e.capped ? " (limite diário)" : ""}.` : "Desafio encerrado.");
    await onRefresh();
  });

  const showResult = fight && !replayOpen;
  const debuff = Math.round(state.nextDebuffPct * 100);

  return (
    <div className="space-y-4">
      <Panel className={`overflow-hidden border ${theme.border} bg-gradient-to-br ${theme.grad}`}>
        <div className="flex flex-wrap items-center gap-3">
          <ModeIcon theme={theme} size="big" px={64} float />
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-black text-white">{theme.title}</h2>
            <p className="text-xs text-slate-300">Batalha {run.battles + 1} · {run.battles} vitória{run.battles === 1 ? "" : "s"}</p>
          </div>
          {run.practice && <Pill className="border-rose-400/50 bg-rose-400/15 text-rose-200">TREINO · SEM RECOMPENSAS</Pill>}
          {run.debug && <Pill className="border-sky-400/50 bg-sky-400/15 text-sky-200">DEBUG</Pill>}
          {state.nextIsDoppel && !fight && <Pill className="border-fuchsia-400/60 bg-fuchsia-500/20 text-fuchsia-100" title="Próxima luta é contra um clone"><span style={{ animation: "pveGlow 1.6s infinite", ["--glow" as string]: theme.glow }}>🪞 Próxima: clone!</span></Pill>}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <p className="mb-1 flex justify-between text-[11px] font-bold text-slate-300"><span>Progresso</span><span>{run.battles}/{state.maxBattles}</span></p>
            <Bar value={run.battles} max={state.maxBattles} className="bg-emerald-400" label="Progresso" />
          </div>
          <div>
            <p className="mb-1 flex justify-between text-[11px] font-bold text-slate-300"><span>Debuff nos atributos</span><span className="text-rose-300">−{debuff}%</span></p>
            <Bar value={debuff} max={Math.round(PVE_CONFIG.debuffCapPct * 100)} className="bg-rose-400" label="Debuff" />
          </div>
          <div className="text-right">
            <p className="text-[11px] font-bold text-slate-300">Banco de recompensas</p>
            <p key={run.bank} className="text-2xl font-black text-amber-300" style={{ animation: "pveCount .5s ease-out both" }}>🪙 {run.bank}</p>
          </div>
        </div>
      </Panel>

      {run.practice && <p className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-sm text-rose-100">⚠️ <b>Modo treino:</b> a participação de hoje já foi usada. Esta run <b>não rende moedas nem EXP</b>, mas uma derrota ainda manda a equipe para o SUS.</p>}

      <Panel delay={80}>
        <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-slate-400">Equipe em campo</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {team.map((m, i) => (
            <div key={m.id} className="pve-anim rounded-xl border border-white/10 bg-black/30 p-2 text-center" style={{ animation: `pveFadeUp .4s ease-out ${i * 60}ms both` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.sprite} alt={m.name} className="mx-auto h-14 w-14 object-contain" style={{ imageRendering: "pixelated", animation: `pveFloat ${3 + (i % 3) * 0.5}s ease-in-out infinite` }} />
              <p className="truncate text-xs font-bold text-white">{m.name}</p>
              <p className="text-[10px] text-slate-400">Nv. {m.level} · {getCombatRoleLabel(normalizeCombatRole(run.roles[m.id] ?? m.preferredRole))}</p>
            </div>
          ))}
        </div>
      </Panel>

      {showResult && (
        <Panel className={`border ${fight.won ? "border-emerald-400/40 bg-emerald-500/10" : "border-rose-400/40 bg-rose-500/10"}`} >
          <div style={{ animation: "pvePop .5s ease-out both" }}>
            <p className={`text-2xl font-black ${fight.won ? "text-emerald-300" : "text-rose-300"}`}>{fight.won ? "🏆 Vitória!" : "💀 Derrota"}</p>
            <p className="text-sm text-slate-300">
              Batalha {fight.number} contra {fight.botName}.{fight.won ? ` +${fight.coins} 🪙 no banco.` : " A equipe foi encaminhada ao SUS."}
            </p>
            {fight.ended && (
              <div className="mt-3 grid gap-2 rounded-xl border border-white/10 bg-black/30 p-3 text-xs text-slate-200 sm:grid-cols-4">
                <div><p className="text-slate-500">Banco final</p><p className="font-black">{fight.ended.kept + fight.ended.lost}</p></div>
                <div><p className="text-slate-500">Perdido</p><p className="font-black text-rose-300">−{fight.ended.lost}</p></div>
                <div><p className="text-slate-500">Moedas recebidas</p><p className="font-black text-amber-300">+{fight.ended.granted}{fight.ended.capped ? " (limite)" : ""}</p></div>
                <div><p className="text-slate-500">Pontuação</p><p className="font-black">{runScore([...run.fightLog, fight.entry]).toLocaleString("pt-BR")}</p></div>
              </div>
            )}
            {fight.ended && (
              <div className="mt-4"><RunReport fights={[...run.fightLog, fight.entry]} summary={fight.ended} /></div>
            )}
            {fight.debug && (
              <p className="mt-3 rounded-lg bg-sky-500/10 p-2 text-[11px] text-sky-200">
                debug · debuff −{Math.round(fight.debug.debuffPct * 100)}% · inimigo +{fight.debug.enemyExtraLevels} níveis · origem: {fight.debug.source} · níveis {fight.debug.myLevels.join("/")} vs {fight.debug.enemyLevels.join("/")}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button disabled={busy} onClick={onContinue} className={`rounded-xl px-5 py-2 text-sm font-black ${theme.solid}`}>{fight.ended ? "Concluir" : "Próxima batalha →"}</button>
              <button onClick={() => setReplayOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 px-4 py-2 text-sm font-bold text-slate-200 hover:bg-slate-800"><Film size={14} /> Rever replay</button>
            </div>
          </div>
        </Panel>
      )}

      {!fight && <NextBattle state={state} theme={theme} />}

      {!fight && run.fightLog.length > 0 && (
        <details className="rounded-2xl border border-white/10 bg-slate-950/70 p-3">
          <summary className="cursor-pointer text-xs font-black uppercase tracking-widest text-slate-300">📊 Relatório parcial ({run.fightLog.length} luta{run.fightLog.length === 1 ? "" : "s"})</summary>
          <div className="mt-3"><RunReport fights={run.fightLog} summary={null} compact /></div>
        </details>
      )}

      {!fight && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            disabled={busy}
            onClick={onFight}
            className={`pve-anim inline-flex items-center gap-2 rounded-2xl px-8 py-4 text-lg font-black shadow-lg transition hover:scale-[1.03] disabled:opacity-60 ${theme.solid}`}
            style={{ animation: "pveGlow 2.4s infinite", ["--glow" as string]: theme.glow }}
          >
            <Swords size={20} /> {fighting ? "Preparando a batalha…" : "Lutar"}
          </button>
          <button disabled={busy} onClick={onQuit} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 px-4 py-3 text-sm font-bold text-slate-200 hover:bg-slate-800"><Flag size={14} /> Desistir e resgatar</button>
          <p className="text-[11px] text-slate-500">{run.practice ? "Treino: derrota manda a equipe ao SUS. " : ""}Derrota: perde {PVE_CONFIG.defeatLossPct * 100}% do banco e a equipe vai ao SUS.</p>
        </div>
      )}

      {/* Portal: o modal é fixed e os painéis animados (transform) o encolhiam para dentro do card. */}
      {replayOpen && replay && fight && typeof document !== "undefined" && createPortal(
        replayModern ? (
          <ModernReplayModal
            data={replay}
            title={`Batalha ${fight.number} — ${fight.botName}`}
            subtitle={`${theme.title}${fight.doppel ? " · clone" : ""}`}
            onClose={() => setReplayOpen(false)}
            onUseClassic={() => setReplayModern(false)}
          />
        ) : classic && (
          <BattleAnimationModal
            turns={classic.turns}
            playerMascots={classic.mine}
            botMascots={classic.theirs}
            playerTeamName={fight.replay.sideA}
            botName={fight.replay.sideB}
            onFinish={() => setReplayOpen(false)}
            onUseModern={() => setReplayModern(true)}
          />
        ),
        document.body,
      )}
    </div>
  );
}


/** O que vem na próxima luta: debuff, nível do inimigo, prêmio com multiplicadores e, se houver, a prévia do clone. */
function NextBattle({ state, theme }: { state: State; theme: ModeTheme }) {
  const run = state.run!;
  const rw = state.nextReward!;
  const deb = Math.round(state.nextDebuffPct * 100);
  const capPct = Math.round(PVE_CONFIG.debuffCapPct * 100);
  const toNextDebuff = deb >= capPct ? null : PVE_CONFIG.debuffEveryBattles - (run.battles % PVE_CONFIG.debuffEveryBattles);
  const toNextLevel = state.nextEnemyExtra >= PVE_CONFIG.enemyLevelCap ? null : PVE_CONFIG.enemyLevelEveryBattles - (run.battles % PVE_CONFIG.enemyLevelEveryBattles);
  const sc = state.scout;
  return (
    <Panel delay={120} className={state.nextIsDoppel ? "border-fuchsia-400/40" : ""}>
      <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-slate-400">Próxima batalha · nº {run.battles + 1}</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3">
          <p className="text-[11px] font-bold text-rose-200">Debuff nos seus atributos</p>
          <p className="text-2xl font-black text-rose-300">−{deb}%</p>
          <p className="text-[11px] text-slate-400">{toNextDebuff ? `sobe −${Math.round(PVE_CONFIG.debuffStepPct * 100)}% em ${toNextDebuff} vitória${toNextDebuff === 1 ? "" : "s"}` : "no teto: não piora mais"}</p>
        </div>
        <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-3">
          <p className="text-[11px] font-bold text-sky-200">Nível do inimigo</p>
          <p className="text-2xl font-black text-sky-300">+{state.nextEnemyExtra}</p>
          <p className="text-[11px] text-slate-400">{state.nextIsDoppel ? "(clone usa o nível real da equipe dele)" : toNextLevel ? `+1 em ${toNextLevel} vitória${toNextLevel === 1 ? "" : "s"}` : "no teto"}</p>
        </div>
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3">
          <p className="text-[11px] font-bold text-amber-200">Prêmio se vencer</p>
          <p className="text-2xl font-black text-amber-300">+{rw.total} 🪙</p>
          <p className="text-[11px] text-slate-400">base {rw.base}{rw.mult > 1 ? ` × ${rw.mult.toFixed(1)} (clones vencidos)` : ""}{rw.bonus ? ` + ${rw.bonus} (bônus do clone${state.nextIsElite ? " de elite" : ""})` : ""}{rw.scale < 1 ? ` × ${rw.scale} (ajuste de economia)` : ""}</p>
        </div>
      </div>
      {theme.key === "DOPPELGANGER" && (
        <p className="mt-2 text-[11px] text-slate-400">Multiplicador de moedas por clones vencidos: <b className="text-fuchsia-200">×{state.coinMult.toFixed(1)}</b> (cada clone soma +{Math.round(PVE_CONFIG.cloneMultStep * 100)}%, até +{Math.round(PVE_CONFIG.cloneMultCap * 100)}%).</p>
      )}
      {state.nextIsDoppel && sc && (
        <div className="mt-3 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/10 p-3" style={{ animation: "pvePop .5s ease-out both" }}>
          <p className="text-sm font-black text-fuchsia-100">🪞 {sc.elite ? "👑 Clone de ELITE à frente!" : "Clone à frente!"} <span className="text-[11px] font-normal text-fuchsia-200/80">reconhecimento antes da luta</span></p>
          {sc.fallback ? (
            <p className="mt-1 text-xs text-slate-300">Nenhuma equipe da Liga Semanal na sua faixa de poder: o desafio traz um bot reforçado no lugar.</p>
          ) : (
            <>
              <p className="mt-1 text-xs text-slate-300">Equipe de outro jogador, com espécies, níveis, habilidades e posturas originais. Poder ≈ <b className="text-white">{sc.powerPct}%</b> do seu. Se achar arriscado, você ainda pode <b>desistir e resgatar</b> o banco (taxa de {Math.round(PVE_CONFIG.quitFeePct * 100)}%).</p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {sc.team.map((m, i) => (
                  <div key={i} className="rounded-lg border border-white/10 bg-black/30 p-1.5 text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.sprite} alt={m.name} className="mx-auto h-12 w-12 object-contain" style={{ imageRendering: "pixelated" }} />
                    <p className="break-words text-xs font-bold leading-tight text-white sm:truncate sm:text-[10px]">{m.name}</p>
                    <p className="text-[11px] text-slate-300 sm:text-[9px] sm:text-slate-400">Nv. {m.level} · {getCombatRoleLabel(normalizeCombatRole(m.role))}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </Panel>
  );
}
