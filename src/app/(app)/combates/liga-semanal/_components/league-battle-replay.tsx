"use client";

import { MascotInfoTrigger } from "@/components/mascot/mascot-info";
import { useState, useEffect, useRef, useMemo } from "react";
import { getSpriteUrl, getPokemonName } from "@/lib/mascot-data";
import { EffectChips } from "@/components/replay-effect-chips";
import { towerReplayCanUseModern, towerReserveVisible } from "@/lib/tower/ui-formation";
import { ModernReplayModal } from "@/components/replay/modern-replay-modal";
import { buildModernReplay, type ReplayLogEntry } from "@/lib/replay-modern";

export type ReplayStyle = "classic" | "modern";
function preferredReplayStyle(): ReplayStyle {
  try { return localStorage.getItem("zc:replayStyle") === "modern" ? "modern" : "classic"; } catch { return "classic"; }
}

export type TurnLog = {
  turn: number;
  actorId: string;
  actorName: string;
  actorOwnerId?: string | null;
  actorPokemonId?: number;
  actorLevel?: number;
  targetId: string;
  targetName: string;
  targetOwnerId?: string | null;
  targetPokemonId?: number;
  targetLevel?: number;
  action: "ATTACK" | "DEFEND" | "HEAL" | "ABILITY";
  damage: number;
  /** HP do alvo gravado pelo motor (lutas com habilidades): vale mais que a conta por subtração. */
  targetHpAfter?: number;
  multiplier: number;
  advantageApplied: boolean;
  typeStep?: number;
  typeDelta?: number;
  critical?: boolean;
  actorRole?: string;
  targetRole?: string;
  effect?: string;
};

function buildCinematicReplay(replay: TurnLog[]) {
  // Cada entrada persistida corresponde a uma ação oficial. Não fragmentar nem
  // limitar: o replay deve sempre alcançar a última ação que decidiu o combate.
  return replay.map((turn, index) => ({ ...turn, turn: index + 1 }));
}

interface Fighter {
  id: string;
  name: string;
  pokemonId?: number;
  level?: number;
  side: "A" | "B";
  maxHp: number;
  hp: number;
  hasExactMaxHp: boolean;
  role?: string;
  startHp?: number;
}

export type ReplayLineupFighter = {
  id: string;
  name: string;
  pokemonId?: number;
  level?: number;
  ownerId?: string;
  role?: string;
  maxHp?: number;
  hp?: number; // snapshot do combate guarda o HP máximo aqui (ex.: Liga Rush)
  /** HP com que o mascote ENTRA na luta, se menor que o máximo (ex.: líder da Raid de Johto com dano persistente). */
  startHp?: number;
};
const EMPTY_LINEUP: ReplayLineupFighter[] = [];

function resolveName(name: string, pokemonId?: number) {
  if (name && !name.startsWith("#")) return name;
  if (pokemonId) return getPokemonName(pokemonId);
  return name;
}

function getGuardianAbsorption(turn: TurnLog) {
  const match = turn.effect?.match(/Guardião (.+?) absorveu (\d+) de dano\./i);
  if (!match) return null;
  return { guardianName: match[1], damage: Number(match[2]) };
}

function buildFighters(turns: TurnLog[], playerAId?: string, survivorsA = 0, survivorsB = 0, lineupA: ReplayLineupFighter[] = [], lineupB: ReplayLineupFighter[] = []): Fighter[] {
  const seen = new Map<string, Fighter>();

  // Use the match's playerAId to determine sides, not turn order
  let ownerA: string | null = playerAId ?? null;
  if (!ownerA) {
    for (const t of turns) { if (t.actorOwnerId) { ownerA = t.actorOwnerId; break; } }
  }

  function getSide(ownerId?: string | null): "A" | "B" {
    if (!ownerId || !ownerA) return "A";
    return ownerId === ownerA ? "A" : "B";
  }

  for (const [side, lineup] of [["A", lineupA], ["B", lineupB]] as const) {
    for (const mascot of lineup) {
      // O snapshot do combate pode trazer o HP máximo em `maxHp` (Liga Semanal via
      // time salvo) ou em `hp` (Liga Rush / resultJson.lineup). Usa o que existir
      // para que a barra de HP seja exata e o replay chegue até o fim sincronizado.
      const exactMax = typeof mascot.maxHp === "number" && mascot.maxHp > 0 ? mascot.maxHp
        : typeof mascot.hp === "number" && mascot.hp > 0 ? mascot.hp
        : null;
      seen.set(mascot.id, {
        id: mascot.id,
        name: resolveName(mascot.name, mascot.pokemonId),
        pokemonId: mascot.pokemonId,
        level: mascot.level,
        side,
        maxHp: exactMax ?? 100,
        hp: exactMax ?? 100,
        hasExactMaxHp: exactMax !== null,
        role: mascot.role,
        startHp: typeof mascot.startHp === "number" ? mascot.startHp : undefined,
      });
    }
  }

  for (const t of turns) {
    if (!seen.has(t.actorId)) {
      seen.set(t.actorId, {
        id: t.actorId, name: resolveName(t.actorName, t.actorPokemonId),
        pokemonId: t.actorPokemonId, level: t.actorLevel, side: getSide(t.actorOwnerId),
        maxHp: 100, hp: 100, hasExactMaxHp: false, role: t.actorRole,
      });
    }
    if (!seen.has(t.targetId)) {
      seen.set(t.targetId, {
        id: t.targetId, name: resolveName(t.targetName, t.targetPokemonId),
        pokemonId: t.targetPokemonId, level: t.targetLevel, side: getSide(t.targetOwnerId),
        maxHp: 100, hp: 100, hasExactMaxHp: false, role: t.targetRole,
      });
    }
    if (t.actorPokemonId && !seen.get(t.actorId)!.pokemonId) seen.get(t.actorId)!.pokemonId = t.actorPokemonId;
    if (t.targetPokemonId && !seen.get(t.targetId)!.pokemonId) seen.get(t.targetId)!.pokemonId = t.targetPokemonId;
    if (t.actorLevel && !seen.get(t.actorId)!.level) seen.get(t.actorId)!.level = t.actorLevel;
    if (t.targetLevel && !seen.get(t.targetId)!.level) seen.get(t.targetId)!.level = t.targetLevel;
    // Postura: o lineup salvo pode não trazer o rótulo (ex.: Liga Rush guarda
    // combatRole em vez de role). Preenche a partir dos turnos, que sempre têm.
    if (t.actorRole && !seen.get(t.actorId)!.role) seen.get(t.actorId)!.role = t.actorRole;
    if (t.targetRole && !seen.get(t.targetId)!.role) seen.get(t.targetId)!.role = t.targetRole;
  }

  const damageTaken = new Map<string, number>();
  const lastActivity = new Map<string, number>();
  turns.forEach((turn, index) => {
    lastActivity.set(turn.actorId, index);
    lastActivity.set(turn.targetId, index);
    if (turn.action === "ATTACK") {
      damageTaken.set(turn.targetId, (damageTaken.get(turn.targetId) ?? 0) + turn.damage);
    }
    const absorption = getGuardianAbsorption(turn);
    if (absorption) {
      const guardian = [...seen.values()].find(fighter => fighter.name === absorption.guardianName);
      if (guardian) {
        damageTaken.set(guardian.id, (damageTaken.get(guardian.id) ?? 0) + absorption.damage);
      }
    }
  });
  const survivorIds = new Set<string>();
  for (const side of ["A", "B"] as const) {
    const count = side === "A" ? survivorsA : survivorsB;
    [...seen.values()]
      .filter(fighter => fighter.side === side)
      .sort((left, right) => (lastActivity.get(right.id) ?? -1) - (lastActivity.get(left.id) ?? -1))
      .slice(0, count)
      .forEach(fighter => survivorIds.add(fighter.id));
  }
  for (const fighter of seen.values()) {
    const received = damageTaken.get(fighter.id) ?? 0;
    if (!fighter.hasExactMaxHp) {
      fighter.maxHp = Math.max(received + (survivorIds.has(fighter.id) ? 100 : 0), 1);
    }
    fighter.hp = fighter.startHp !== undefined ? Math.min(fighter.maxHp, fighter.startHp) : fighter.maxHp;
  }
  return [...seen.values()];
}

function HpBar({ hp, maxHp }: { hp: number; maxHp: number }) {
  const safeMaxHp = Math.max(1, Math.round(maxHp));
  const currentHp = Math.max(0, Math.min(safeMaxHp, Math.round(hp)));
  const pct = Math.max(0, Math.min(100, (currentHp / safeMaxHp) * 100));
  const color = pct > 50 ? "bg-green-500" : pct > 25 ? "bg-yellow-500" : "bg-red-500";
  return (
    <div className="mt-0.5 w-full" aria-label={`${currentHp} de ${safeMaxHp} pontos de vida`}>
      <div className="mb-0.5 flex items-center justify-between gap-2 text-[9px] leading-none">
        <span className="font-bold uppercase tracking-wide text-slate-500">HP</span>
        <span className="shrink-0 font-semibold tabular-nums text-slate-300">
          {currentHp} / {safeMaxHp}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function FighterRow({ f, isActor, isTarget, action }: { f: Fighter; isActor: boolean; isTarget: boolean; action?: TurnLog["action"] }) {
  const isAttack = action === "ATTACK";
  const isHeal = action === "HEAL";
  return (
    <MascotInfoTrigger pokemonId={f.pokemonId} displayName={f.name} level={f.level}>
    <div className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 transition-all duration-300 ${
      isActor ? "bg-blue-500/10 ring-1 ring-blue-500/40" :
      isTarget && isAttack ? "bg-red-500/10 ring-1 ring-red-500/40" :
      isTarget && isHeal ? "bg-emerald-500/10 ring-1 ring-emerald-500/40" : ""
    }`}
    style={{ animation: isTarget && isAttack ? "leagueShake 0.4s ease" : isActor && isAttack ? "leagueAttack 0.5s ease" : "none" }}>
      {f.pokemonId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={getSpriteUrl(f.pokemonId, true)}
          alt={f.name}
          className={`h-10 w-10 object-contain shrink-0 ${f.hp <= 0 ? "grayscale opacity-30" : ""} ${f.side === "B" ? "scale-x-[-1]" : ""}`}
          style={{ imageRendering: "pixelated" }}
        />
      ) : (
        <div className={`h-10 w-10 rounded-full bg-slate-800 flex items-center justify-center text-sm shrink-0 ${f.hp <= 0 ? "opacity-30" : ""}`}>
          {f.side === "A" ? "🔵" : "🔴"}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-1 gap-y-0.5">
          <span className={`text-[11px] font-semibold leading-tight break-words ${f.hp <= 0 ? "text-slate-600 line-through" : f.side === "A" ? "text-blue-300" : "text-red-300"}`}>
            {f.name}
          </span>
          {f.level ? <span className="text-[9px] text-slate-400 shrink-0">Nv.{f.level}</span> : null}
          {f.role && <span className="text-[9px] text-yellow-400 shrink-0">{f.role}</span>}
        </div>
        <HpBar hp={f.hp} maxHp={f.maxHp} />
      </div>
    </div>
    </MascotInfoTrigger>
  );
}

export function LeagueBattleReplayModal({
  playerAName,
  playerBName,
  playerAId,
  winnerId,
  isDraw,
  replay,
  playerASurvivors = 0,
  playerBSurvivors = 0,
  orderSabotage,
  specialRule,
  specialRuleDetails = [],
  lineupA = EMPTY_LINEUP,
  lineupB = EMPTY_LINEUP,
  reserveLineupA = EMPTY_LINEUP,
  onFinish,
  defaultStyle,
  arenaBg,
  arenaTv,
  defaultSpeed = 1,
  resultNote,
  unfinished = false,
}: {
  playerAName: string;
  playerBName: string;
  playerAId?: string;
  winnerId?: string | null;
  isDraw?: boolean;
  replay: TurnLog[];
  playerASurvivors?: number;
  playerBSurvivors?: number;
  orderSabotage?: { affectedSlots: number[]; statMultiplier: number } | null;
  specialRule?: { name: string; description?: string | null } | null;
  specialRuleDetails?: string[];
  lineupA?: ReplayLineupFighter[];
  lineupB?: ReplayLineupFighter[];
  /** Optional Tower-only second formation; ordinary league replays remain unchanged. */
  reserveLineupA?: ReplayLineupFighter[];
  onFinish: () => void;
  /** Estilo inicial; se ausente, usa a preferência salva (localStorage) ou clássico. */
  defaultStyle?: ReplayStyle;
  /** Fundo da arena no replay moderno; ausente = arena padrão. */
  arenaBg?: string;
  /** Top-3 do ranking para as TVs da arena da Liga Semanal. */
  arenaTv?: { name: string; points: number }[];
  /** Velocidade inicial do replay clássico (1, 2 ou 4). */
  defaultSpeed?: 1 | 2 | 4;
  /** Explicação de como o resultado foi decidido (mostrada ao fim do replay). */
  resultNote?: string;
  /** Luta interrompida de propósito: sem `winnerId`, não anuncia vencedor. */
  unfinished?: boolean;
}) {
  const [mode, setMode] = useState<ReplayStyle>(() => defaultStyle ?? preferredReplayStyle());
  const canModern = towerReplayCanUseModern(replay.length, lineupA.length, lineupB.length, reserveLineupA.length);
  const modernWinnerName = isDraw ? "Empate" : winnerId ? (winnerId === playerAId ? playerAName : playerBName) : null;
  // Memoizado: NUNCA recriar o objeto a cada render — senão o canvas reinicia o
  // replay do zero toda vez que o componente re-renderiza (bug "repete 2 ataques").
  const modernData = useMemo(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    () => (canModern ? buildModernReplay(lineupA as any, lineupB as any, replay as unknown as ReplayLogEntry[], { winnerName: modernWinnerName, sideNames: { A: playerAName, B: playerBName }, bgUrl: arenaBg, tv: arenaTv }) : null),
    [canModern, lineupA, lineupB, replay, modernWinnerName, playerAName, playerBName, arenaBg, arenaTv],
  );
  const [turnIdx, setTurnIdx] = useState(-1);
  const [autoPlay, setAutoPlay] = useState(true);
  const [speed, setSpeed] = useState<number>(defaultSpeed);
  const [showBondIntro, setShowBondIntro] = useState(false);
  const [showBondDetails, setShowBondDetails] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setAutoPlay(false);
  }, []);
  const onFinishRef = useRef(onFinish);
  const cinematicReplay = useMemo(() => buildCinematicReplay(replay), [replay]);
  const bondEvents = useMemo(() => replay.filter((turn) => turn.effect?.startsWith("LAÇO:")), [replay]);
  const bondIntros = useMemo(() => bondEvents.slice(0, 4), [bondEvents]);
  useEffect(() => { onFinishRef.current = onFinish; });

  // baseFighters é DERIVADO — recomputar não reinicia a reprodução. Isso evita que
  // uma simples mudança de referência de lineup/props reinicie o replay no meio.
  const baseFighters = useMemo(
    () => buildFighters(cinematicReplay, playerAId, playerASurvivors, playerBSurvivors, [...lineupA, ...reserveLineupA], lineupB),
    [cinematicReplay, playerAId, playerASurvivors, playerBSurvivors, lineupA, reserveLineupA, lineupB],
  );
  // Só volta ao início quando o replay em si muda (outra partida), não a cada render.
  useEffect(() => { setTurnIdx(-1); }, [cinematicReplay]);
  useEffect(() => {
    if (bondIntros.length === 0) return;
    setShowBondIntro(true);
    const timer = window.setTimeout(() => setShowBondIntro(false), 3000);
    return () => window.clearTimeout(timer);
  }, [bondIntros]);

  // Derive current HP state from baseFighters + all turns up to turnIdx
  const fighters = useMemo(() => {
    const state = baseFighters.map(f => ({ ...f }));
    for (let i = 0; i <= turnIdx && i < cinematicReplay.length; i++) {
      const t = cinematicReplay[i];
      if (t.action === "ATTACK") {
        const target = state.find(f => f.id === t.targetId);
        if (target) target.hp = Math.max(0, target.hp - t.damage);
      } else if (t.action === "HEAL") {
        const target = state.find(f => f.id === t.targetId);
        // A cura recompõe a barra, mas nunca ressuscita um mascote.
        if (target && target.hp > 0) target.hp = Math.min(target.maxHp, target.hp + t.damage);
      }
      if (typeof t.targetHpAfter === "number") {
        const target = state.find(f => f.id === t.targetId);
        if (target) target.hp = Math.min(target.maxHp, t.targetHpAfter);
      }
      const absorption = getGuardianAbsorption(t);
      if (absorption) {
        const guardian = state.find(fighter => fighter.name === absorption.guardianName);
        if (guardian) guardian.hp = Math.max(0, guardian.hp - absorption.damage);
      }
    }
    return state;
  }, [baseFighters, turnIdx, cinematicReplay]);

  const baseDelay = 2100;
  const delay = Math.round(baseDelay / speed);

  useEffect(() => {
    if (mode === "modern" && canModern) return; // no modo moderno o canvas controla o tempo
    if (!autoPlay || showBondIntro) return;
    if (turnIdx >= cinematicReplay.length) return;
    const t = setTimeout(() => setTurnIdx(prev => prev + 1), turnIdx < 0 ? 600 / speed : delay);
    return () => clearTimeout(t);
  }, [turnIdx, autoPlay, cinematicReplay, delay, speed, showBondIntro, mode, canModern]);

  const current = turnIdx >= 0 && turnIdx < cinematicReplay.length ? cinematicReplay[turnIdx] : null;
  const finished = turnIdx >= cinematicReplay.length;
  const progress = cinematicReplay.length > 0 ? Math.round(((turnIdx + 1) / cinematicReplay.length) * 100) : 0;

  const reserveIds = new Set(reserveLineupA.map((mascot) => mascot.id));
  const reservesDeployed = towerReserveVisible(cinematicReplay, turnIdx);
  const teamA = fighters.filter(c => c.side === "A" && (reservesDeployed || !reserveIds.has(c.id)));
  const teamB = fighters.filter(c => c.side === "B");
  const aliveA = teamA.filter(c => c.hp > 0).length;
  const aliveB = teamB.filter(c => c.hp > 0).length;

  // Use actual match result, not animated HP state
  const resultText = isDraw ? "Empate!"
    : winnerId === playerAId ? `${playerAName} venceu!`
    : winnerId ? `${playerBName} venceu!`
    : unfinished ? "Fim dos turnos."
    : aliveA > aliveB ? `${playerAName} venceu!` : aliveB > aliveA ? `${playerBName} venceu!` : "Empate!";

  const resolvedActorName = current ? resolveName(current.actorName, current.actorPokemonId) : "";
  const resolvedTargetName = current ? resolveName(current.targetName, current.targetPokemonId) : "";

  // Modo moderno (animado): mesma fonte de dados, renderização alternativa.
  if (mode === "modern" && canModern && modernData) {
    return (
      <ModernReplayModal
        title={`${playerAName} × ${playerBName}`}
        subtitle={resultNote ? `Replay animado · ${resultNote}` : "Replay animado"}
        data={modernData}
        onClose={onFinish}
        onUseClassic={() => setMode("classic")}
      />
    );
  }

  return (
    <>
      <style>{`
        @keyframes leagueAttack { 0%,100%{transform:translateX(0)} 50%{transform:translateX(10px)} }
        @keyframes leagueShake { 0%,100%{transform:translateX(0)} 25%{transform:translateX(-5px)} 75%{transform:translateX(5px)} }
        @media (prefers-reduced-motion: reduce) { .league-replay-modal * { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }
      `}</style>

      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-2" onClick={onFinish}>
        <div className="league-replay-modal relative w-full max-w-2xl max-h-[95vh] overflow-y-auto rounded-2xl border border-[#FFCB05]/30 bg-slate-950 shadow-2xl" onClick={e => e.stopPropagation()}>
          {showBondIntro && <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-slate-950/95 p-5 backdrop-blur-md"><p className="text-[10px] font-black uppercase tracking-[.28em] text-fuchsia-300">Laços ativos neste combate</p>{bondIntros.map((bond, index) => { const parts = bond.effect?.split(":") ?? []; return <div key={`${bond.actorId}-${bond.targetId}-${index}`} className="w-full max-w-lg rounded-2xl border border-fuchsia-300/25 bg-fuchsia-300/[.06] p-3"><div className="grid grid-cols-[1fr_80px_1fr] items-center gap-2"><div className="text-center"><img src={getSpriteUrl(bond.actorPokemonId ?? 0)} alt="" className="mx-auto h-14 w-14 object-contain" /><p className="truncate text-xs font-bold text-white">{resolveName(bond.actorName, bond.actorPokemonId)}</p></div><div><div className="h-1 rounded-full bg-gradient-to-r from-cyan-300 via-fuchsia-400 to-rose-300 shadow-[0_0_18px_rgba(217,70,239,.8)]" /><p className="mt-1 text-center text-[8px] font-black uppercase text-fuchsia-200">{parts[2] ?? "Laço ativo"}</p></div><div className="text-center"><img src={getSpriteUrl(bond.targetPokemonId ?? 0)} alt="" className="mx-auto h-14 w-14 object-contain" /><p className="truncate text-xs font-bold text-white">{resolveName(bond.targetName, bond.targetPokemonId)}</p></div></div><p className="mt-2 text-center text-[10px] text-slate-300">{parts.slice(3).join(":")}</p></div>; })}<p className="text-[9px] text-slate-500">O replay começa em instantes…</p></div>}
          {/* Header */}
          <div className="flex items-center justify-between px-5 pt-5 pb-2">
            <p className="text-sm font-bold uppercase tracking-widest text-[#FFCB05]">⚔️ Replay da Batalha</p>
            <div className="flex gap-1.5">
              {bondEvents.length > 0 && <button onClick={() => { setShowBondDetails(true); setAutoPlay(false); }} className="rounded-lg border border-fuchsia-400/35 bg-fuchsia-400/10 px-2.5 py-1.5 text-xs font-bold text-fuchsia-200 hover:bg-fuchsia-400/20" title="Consultar os Laços ativos neste combate">♥ Laços ({bondEvents.length})</button>}
              <button onClick={() => setAutoPlay(!autoPlay)} className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-slate-400 hover:text-white">
                {autoPlay ? "⏸" : "▶"}
              </button>
              <button onClick={() => { setAutoPlay(false); setTurnIdx(cinematicReplay.length); }} className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-slate-400 hover:text-white" title="Ir direto para o resultado">⏭</button>
              <button onClick={() => setSpeed(s => s === 1 ? 2 : s === 2 ? 4 : 1)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  speed > 1 ? "border-yellow-500/50 bg-yellow-500/10 text-yellow-300" : "border-border text-slate-400 hover:text-white"
                }`}>
                {speed}×
              </button>
              {canModern && <button onClick={() => setMode("modern")} className="rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/20" title="Assistir no modo animado">🎬 Moderno</button>}
              <button onClick={onFinish} className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-slate-400 hover:text-white">✕</button>
            </div>
          </div>

          {showBondDetails && <div className="absolute inset-0 z-[60] flex items-center justify-center bg-slate-950/95 p-4 backdrop-blur-md">
            <div className="flex max-h-[88%] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-fuchsia-300/30 bg-[#090817] shadow-2xl shadow-fuchsia-950/40">
              <div className="flex items-start justify-between border-b border-white/10 p-4">
                <div><p className="text-[10px] font-black uppercase tracking-[.25em] text-fuchsia-300">Consulta do replay</p><h3 className="mt-1 text-lg font-black text-white">Laços ativos na batalha</h3><p className="mt-1 text-xs text-slate-400">O replay fica pausado enquanto você consulta. Todos os pares são mostrados; bônus repetidos não acumulam, mas a melhor amizade e a rivalidade mais intensa podem atuar juntas.</p></div>
                <button onClick={() => setShowBondDetails(false)} className="ml-3 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 hover:text-white">✕</button>
              </div>
              <div className="space-y-3 overflow-y-auto p-4">
                {bondEvents.map((bond, index) => { const parts = bond.effect?.split(":") ?? []; return <div key={`${bond.actorId}-${bond.targetId}-${index}`} className="rounded-2xl border border-fuchsia-300/20 bg-fuchsia-300/[.05] p-3"><div className="grid grid-cols-[minmax(0,1fr)_72px_minmax(0,1fr)] items-center gap-2"><div className="text-center"><img src={getSpriteUrl(bond.actorPokemonId ?? 0)} alt="" className="mx-auto h-14 w-14 object-contain" /><p className="truncate text-xs font-bold text-white">{resolveName(bond.actorName, bond.actorPokemonId)}</p></div><div><div className="h-1 rounded-full bg-gradient-to-r from-cyan-300 via-fuchsia-400 to-rose-300 shadow-[0_0_14px_rgba(217,70,239,.65)]" /><p className="mt-1 text-center text-[8px] font-black uppercase text-fuchsia-200">{parts[2] ?? "Laço ativo"}</p></div><div className="text-center"><img src={getSpriteUrl(bond.targetPokemonId ?? 0)} alt="" className="mx-auto h-14 w-14 object-contain" /><p className="truncate text-xs font-bold text-white">{resolveName(bond.targetName, bond.targetPokemonId)}</p></div></div><p className="mt-3 rounded-xl bg-black/25 px-3 py-2 text-center text-[11px] leading-5 text-slate-300">{parts.slice(3).join(":").trim()}</p></div>; })}
              </div>
              <div className="border-t border-white/10 p-4"><button onClick={() => setShowBondDetails(false)} className="w-full rounded-xl bg-gradient-to-r from-cyan-300 to-fuchsia-400 py-2.5 text-sm font-black text-slate-950">Voltar ao replay</button></div>
            </div>
          </div>}

          {specialRule && (
            <div className="mx-5 mb-3 rounded-xl border border-purple-500/40 bg-purple-500/10 px-4 py-2 text-xs text-purple-100">
              <p className="font-black uppercase tracking-wide text-purple-200">⚡ {specialRule.name} ativo</p>
              {specialRule.description && <p className="mt-0.5 text-purple-300">{specialRule.description}</p>}
              {specialRuleDetails.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {specialRuleDetails.map((detail, index) => <span key={`${detail}-${index}`} className="rounded-lg border border-purple-400/20 bg-slate-950/50 px-2 py-1 text-[10px]">{detail}</span>)}
                </div>
              )}
            </div>
          )}

          {reserveLineupA.length > 0 && <p role="status" className={`mx-5 mb-3 rounded-xl border p-2.5 text-xs font-bold ${reservesDeployed ? "border-violet-300/40 bg-violet-300/10 text-violet-100" : "border-slate-700 bg-slate-900/70 text-slate-400"}`}>{reservesDeployed ? "⚡ Segunda formação em campo: as reservas entraram após o K.O. dos ativos, sem reiniciar o combate." : "Segunda formação na reserva · entra somente se os dois ativos caírem."}</p>}

          {orderSabotage && (
            <div className="mx-5 mb-3 rounded-xl border border-red-500/45 bg-red-500/10 px-4 py-2 text-xs text-red-100">
              <p className="font-black uppercase tracking-wide text-red-200">Sabotagem ativa no replay</p>
              <p className="mt-0.5">
                Os slots {orderSabotage.affectedSlots.join(", ")} lutaram com -{Math.round((1 - orderSabotage.statMultiplier) * 100)}% nos atributos por efeito da Ordem da Trapaca.
              </p>
            </div>
          )}

          {/* Progress */}
          <div className="mx-5 mb-3 h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-[#FFCB05] transition-all duration-500" style={{ width: `${progress}%` }} />
          </div>

          {/* Team headers */}
          <div className="mx-5 mb-3 flex justify-between text-sm font-bold">
            <span className="text-blue-300">{playerAName} ({aliveA}/{teamA.length})</span>
            <span className="text-xs text-slate-600">Turno {Math.max(0, turnIdx + 1)}/{cinematicReplay.length}</span>
            <span className="text-red-300">{playerBName} ({aliveB}/{teamB.length})</span>
          </div>

          {/* Fighter panels */}
          <div className="mx-5 grid grid-cols-2 gap-3 mb-3">
            <div className="space-y-1.5">
              {teamA.map(f => (
                <FighterRow key={f.id} f={f}
                  isActor={current?.actorId === f.id}
                  isTarget={current?.targetId === f.id}
                  action={current?.action}
                />
              ))}
            </div>
            <div className="space-y-1.5">
              {teamB.map(f => (
                <FighterRow key={f.id} f={f}
                  isActor={current?.actorId === f.id}
                  isTarget={current?.targetId === f.id}
                  action={current?.action}
                />
              ))}
            </div>
          </div>

          {/* Action text */}
          <div className="mx-5 mb-4 rounded-xl border border-border bg-slate-900/60 px-4 py-3 text-center min-h-[60px] flex flex-col items-center justify-center">
            {current ? (
              <>
                <p className="text-sm text-slate-300">
                  <span className="font-bold text-[#FFCB05]">{resolvedActorName}{current.actorLevel ? ` - Nv.${current.actorLevel}` : ""}</span>
                  {current.action === "ATTACK" ? " atacou " : current.action === "HEAL" ? " curou " : current.action === "ABILITY" ? " · habilidade" : " defendeu "}
                  {current.action !== "ABILITY" && <span className="font-bold text-[#FFCB05]">{resolvedTargetName}{current.targetLevel ? ` - Nv.${current.targetLevel}` : ""}</span>}
                </p>
                {current.action === "ATTACK" && (() => {
                  const step = current.typeStep ?? (current.advantageApplied ? 1 : 0);
                  const d = current.typeDelta ?? 0;
                  return (
                    <p className="text-xs mt-0.5">
                      <span className="font-bold text-red-400">-{current.damage} HP</span>
                      {d > 0 && <span className="ml-1 text-[10px] text-amber-300">(+{d} por vantagem)</span>}
                      {d < 0 && <span className="ml-1 text-[10px] text-sky-300">({d} por resistência)</span>}
                      {current.critical && <span className="ml-1.5 text-yellow-300 text-[10px] font-black">💥 CRÍTICO! +15%</span>}
                      {step >= 2 && <span className="ml-1.5 text-amber-300 text-[10px] font-bold">✦ Super efetivo! ×4</span>}
                      {step === 1 && <span className="ml-1.5 text-amber-300 text-[10px] font-bold">✦ Super efetivo!</span>}
                      {step === -1 && <span className="ml-1.5 text-sky-300 text-[10px]">Resistiu</span>}
                      {step <= -2 && <span className="ml-1.5 text-sky-300 text-[10px] font-bold">Muito resistente</span>}
                    </p>
                  );
                })()}
                {current.action === "HEAL" && (
                  <p className="mt-0.5 text-xs">
                    <span className="font-bold text-emerald-400">+{current.damage} HP</span>
                  </p>
                )}
                {current.effect && <EffectChips effect={current.effect} className="mt-1 max-w-full justify-center [&_.truncate]:whitespace-normal" />}
              </>
            ) : finished ? (
              <div>
                <p className="text-lg font-bold text-[#FFCB05]">🏁 Batalha Encerrada!</p>
                <p className="text-xs text-slate-400 mt-1">{resultText}</p>
                {resultNote && <p className="mx-auto mt-2 max-w-md rounded-lg border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-xs text-amber-100">{resultNote}</p>}
              </div>
            ) : (
              <p className="text-sm text-slate-500">Preparando batalha...</p>
            )}
          </div>

          {/* Controls */}
          <div className="flex items-center justify-center gap-3 px-5 pb-5">
            <button onClick={() => { setAutoPlay(false); setTurnIdx(i => Math.max(-1, i - 1)); }} disabled={turnIdx <= 0}
              className="rounded-lg border border-border bg-slate-900 px-4 py-1.5 text-xs text-slate-400 hover:text-white disabled:opacity-30">← Anterior</button>
            <button onClick={() => { setAutoPlay(false); setTurnIdx(i => Math.min(cinematicReplay.length, i + 1)); }} disabled={finished}
              className="rounded-lg border border-border bg-slate-900 px-4 py-1.5 text-xs text-slate-400 hover:text-white disabled:opacity-30">Próximo →</button>
            <button onClick={() => { setAutoPlay(false); setTurnIdx(cinematicReplay.length); }}
              className="rounded-lg border border-border bg-slate-900 px-4 py-1.5 text-xs text-slate-400 hover:text-white">Pular</button>
          </div>
        </div>
      </div>
    </>
  );
}
