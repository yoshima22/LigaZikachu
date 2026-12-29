"use client";

import { TrainerBadge } from "@/components/trainer/trainer-badge";
import React, { useState, useTransition, useEffect, useCallback } from "react";
import { LabStarsBadge } from "@/components/mascot/lab-stars-badge";
import { toast } from "sonner";
import { WEEKLY_MODIFIERS, LEAGUE_ITEMS, POINTS, BATTLE_TIMES_BRT } from "../constants";
import { COMBAT_ROLE_OPTIONS, selectableCombatRoleOptions, getCombatRoleLabel, COMBAT_ROLE_DESCRIPTIONS, recommendCombatRole, defaultCombatRoleFor, type CombatRole } from "@/lib/combat-roles";
import { getPokemonName, mascotTypes, getStaticSpriteUrl, getTypeAdvantageMultiplier } from "@/lib/mascot-data";
import { PlayerDayGames, type PlayerDayGame } from "@/components/league/player-day-games";
import { LeagueTeamAbilities } from "@/components/league/league-team-abilities";
import { leagueAbilitiesLive } from "@/lib/abilities/schedule";
import { TYPE_LABELS_PT } from "@/lib/mascot-data";

// Monta os 3 jogos do dia do jogador (uma linha por rodada) na Liga Semanal.
function semanalDayGames(todayMatches: any[], playerId: string): PlayerDayGame[] {
  return [1,2,3].map(slot => {
    const m = todayMatches.find((x:any) => x.battleSlot===slot && (x.playerAId===playerId || x.playerBId===playerId));
    const time = BATTLE_TIMES_BRT[slot-1] ?? "";
    if (!m) return null;
    if (m.status==="BYE") return { slot, time, opponentName: null, opponentId: null, status: "BYE", myResult: null };
    const opponentName = m.playerAId===playerId ? (m.playerBName ?? null) : m.playerAName;
    const resolved = m.status==="RESOLVED" || m.status==="WO";
    const myResult: PlayerDayGame["myResult"] = !resolved ? null : m.isDraw ? "DRAW" : m.winnerId===playerId ? "WIN" : "LOSS";
    const opponentId: string | null = m.playerAId===playerId ? (m.playerBId ?? null) : m.playerAId;
    return { slot, time, opponentName, opponentId, status: m.status, myResult };
  }).filter((g): g is PlayerDayGame => g !== null);
}
import { CombatRoleHelpButton } from "@/components/combat-role-help";
import { TeamCombatAnalysisButton } from "@/components/team-combat-analysis";
import {
  startWeeklyLeagueNowAction,
  joinLeagueAction,
  setAutoEnrollAction,
  setModifierAction,
  simulateRoundAction,
  seedLeagueItemsAction,
  saveDailyTeamAction,
  swapTeamSlotsAction,
  swapTeamMascotPositionsAction,
  clearTeamSlotAction,
  buyLeagueItemAction,
  finalizeLeagueAction,
  selectBattleItemsAction,
  cancelLeagueAction,
  deleteLeagueAction,
  purgeAdminsFromLeagueAction,
  toggleLeagueBetsAction,
  generateDailyMatchupsAction,
  purgeInactivePlayersAction,
  resetAndResimulateAction,
  fullLeagueResetAction,
  regenerateReplaysAction,
  getWeeklyScoutingAnalysisAction,
  setHideLeagueResultsAction,
  revealLeagueMatchResultAction,
  listWeeklyPresetsAction,
  saveWeeklyPresetAction,
  deleteWeeklyPresetAction,
  equipWeeklyPresetAction,
} from "../actions";
import { LeagueBattleReplayModal, type TurnLog } from "./league-battle-replay";
import { MysteryStepButton } from "@/app/(app)/combates/ordem-da-trapaca/_components/mystery-step-button";
import { BattleDivisionControl } from "@/components/battle-division-control";

type Tab = "liga" | "times" | "resultados" | "colinha" | "itens" | "admin";

export type OpponentAnalysis = {
  playerId: string; playerName: string; matches: number; wins: number; losses: number; draws: number;
  score: number; winRate: number; averageDamage: number;
  topMascots: Array<{ pokemonId: number; name: string; uses: number }>;
  typePreferences: Array<{ name: string; count: number }>;
  rolePreferences: Array<{ name: string; count: number }>;
  recentMatches: Array<{ id: string; weekKey: string; opponentName: string; result: "W" | "L" | "D"; damage: number; resolvedAt: string | Date | null }>;
};

const SCOUTING_TYPE_LABELS: Record<string, string> = TYPE_LABELS_PT;

type PageData = {
  player: { id: string; displayName: string; walletBalance: number; isAdmin: boolean };
  currentLeague: any;
  participants: any[];
  myTeams: any[];
  teamSelection: {
    battleDate: string;
    locked: boolean;
    preparingNextDay: boolean;
    lockStartsAt: string;
    unlocksAt: string;
  };
  todayMatches: any[];
  previousMatches?: any[];
  availableMascots: any[];
  weeklyDivision?: "LIMITED" | "UNLIMITED";
  leagueInventory: { type: string; quantity: number }[];
  selectedBattleItems: { battleSlot: number; effectType: string }[];
  orderSabotage: {
    title: string;
    description: string | null;
    affectedSlots: number[];
    statMultiplier: number;
    affectedStats: string[];
  } | null;
  orderLeagueStepState?: {
    active: boolean;
    unlocked: boolean;
    resolved: boolean;
    generalClues: number;
    specificClues: number;
    requiredGeneralClues: number;
    requiredSpecificClues: number;
  };
  weekHighlights: Array<{ id: string; name: string; pokemonId: number; ownerId: string; ownerName: string; role: string; damageDealt: number; damageTaken: number; kosDealt: number; heals: number; attackActions: number; matches: number; wins: number }>;
  opponentAnalyses: Record<string, OpponentAnalysis>;
  lastChampion: {
    playerName: string; weekKey: string; points: number; wins: number; losses: number;
    avatarUrl: string | null; playerId: string;
    topAttacker: { name: string; pokemonId: number; damageDealt: number } | null;
    topDefender: { name: string; pokemonId: number; damageTaken: number } | null;
    topSupport: { name: string; pokemonId: number; heals: number } | null;
    runnersUp: { position: number; playerName: string; avatarUrl: string | null; points: number; wins: number; losses: number; playerId: string }[];
  } | null;
  hideResults: boolean;
  autoEnroll: boolean;
  casualMode: boolean;
  revealedMatchIds: string[];
  casualForcedNotice?: boolean;
  exclusionNotice?: { weekKey: string; mascotCount: number; min: number } | null;
};

export function LeagueClient({ initialData, replayStyle = "classic" }: { initialData: PageData; replayStyle?: "classic" | "modern" }) {
  const [tab, setTab] = useState<Tab>("liga");
  const [data, setData] = useState(initialData);
  const [refreshing, startRefresh] = useTransition();
  // Janela "você não foi incluído por ter menos de N mascotes" — uma vez por
  // campeonato (chave weekKey no localStorage do navegador).
  const [showExclusion, setShowExclusion] = useState(false);
  useEffect(() => {
    const ex = data.exclusionNotice;
    if (!ex) { setShowExclusion(false); return; }
    try {
      if (localStorage.getItem(`wl-exclusion-seen-${ex.weekKey}`) !== "1") setShowExclusion(true);
    } catch { setShowExclusion(true); }
  }, [data.exclusionNotice]);
  const closeExclusion = () => {
    const ex = data.exclusionNotice;
    if (ex) { try { localStorage.setItem(`wl-exclusion-seen-${ex.weekKey}`, "1"); } catch { /* ignore */ } }
    setShowExclusion(false);
  };

  const refresh = () => {
    startRefresh(async () => {
      try {
        const mod = await import("../actions");
        const res = await mod.getLeagueDataAction();
        if (res && !("error" in res)) setData(res as unknown as PageData);
      } catch {}
    });
  };

  const tabs = ([
    { id: "liga", label: "Liga Atual", emoji: "🏆" },
    { id: "times", label: "Meus Times", emoji: "👥" },
    { id: "resultados", label: "Resultados", emoji: "📊" },
    { id: "colinha", label: "Regras", emoji: "📋" },
    { id: "itens", label: "Itens", emoji: "🎒" },
    { id: "admin", label: "Admin", emoji: "⚙️" },
  ] satisfies { id: Tab; label: string; emoji: string }[]).filter((item) => item.id !== "admin" || data.player.isAdmin);

  return (
    <div className="space-y-4">
      {showExclusion && data.exclusionNotice && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-amber-400/40 bg-slate-950 shadow-[0_0_60px_rgba(251,191,36,.25)]">
            <div className="border-b border-amber-400/20 bg-amber-400/10 px-5 py-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">Liga Semanal</p>
              <h2 className="mt-0.5 text-lg font-black text-white">Você não foi incluído nesta liga</h2>
            </div>
            <div className="space-y-3 px-5 py-4 text-sm leading-relaxed text-slate-300">
              <p>
                Para disputar a Liga Semanal é preciso ter <strong className="text-amber-200">ao menos {data.exclusionNotice.min} mascotes</strong> em posse.
                Você tem <strong className="text-white">{data.exclusionNotice.mascotCount}</strong> no momento, então não foi registrado automaticamente neste campeonato.
              </p>
              <p className="text-xs text-slate-400">
                Assim que você tiver {data.exclusionNotice.min} mascotes ou mais, volta a ser registrado automaticamente na próxima liga. Consiga mais mascotes em ovos, no bazar ou em eventos.
              </p>
              <button onClick={closeExclusion} className="mt-1 w-full rounded-xl bg-amber-400 py-2.5 text-sm font-black text-amber-950 hover:bg-amber-300">
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
      {data.casualForcedNotice && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 text-sm text-amber-200">
          <p className="font-black">⚠️ Seu modo casual foi ativado</p>
          <p className="mt-1 text-xs text-amber-200/80">Na última Liga Semanal todas as suas partidas terminaram em W/O (sem comparecer), então você ficou sem recompensas e entrou no modo casual. Você pode desativar o modo casual quando quiser para voltar a competir.</p>
        </div>
      )}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-lg font-bold text-slate-100">🏆 Liga Semanal dos Mascotes</h1><BattleDivisionControl mode="WEEKLY_LEAGUE" isAdmin={data.player.isAdmin} initialDivision={data.weeklyDivision ?? "UNLIMITED"}/></div>
          <p className="text-xs text-slate-400">Liga automática de segunda a sexta · aberta a todos os jogadores</p>
          {!data.player.isAdmin && <span className="mt-1 inline-flex rounded-full border border-green-500/25 bg-green-500/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-green-300">Visão do jogador</span>}
        </div>
        <button onClick={refresh} disabled={refreshing} className="rounded-xl border border-border bg-slate-800 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 disabled:opacity-40 transition-colors">
          {refreshing ? "..." : "↻ Atualizar"}
        </button>
      </div>

      <div className="flex gap-1 overflow-x-auto">
        {tabs.map(({ id, label, emoji }) => (
          <button key={id} onClick={() => setTab(id)} className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${tab === id ? "bg-yellow-500/20 text-yellow-300" : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"}`}>
            {emoji} {label}
          </button>
        ))}
      </div>

      <div>
        {tab === "liga" && <div className="space-y-4">{!data.player.isAdmin && <AutoEnrollCard data={data} refresh={refresh} />}<LeagueTab data={data} /></div>}
        {tab === "times" && <TeamsTab data={data} refresh={refresh} />}
        {tab === "resultados" && <ResultsTab data={data} replayStyle={replayStyle} />}
        {tab === "colinha" && <ColinhaTab />}
        {tab === "itens" && <ItemsTab data={data} refresh={refresh} />}
        {tab === "admin" && data.player.isAdmin && <AdminTab data={data} refresh={refresh} />}
      </div>
    </div>
  );
}

// ── Inscrição automática ───────────────────────────────────────────────────

function AutoEnrollCard({ data, refresh }: { data: PageData; refresh: () => void }) {
  const [enabled, setEnabled] = useState(data.autoEnroll);
  const [pending, start] = useTransition();
  const inLeague = data.participants.some((p: any) => p.playerId === data.player.id);
  const leagueOpen = ["REGISTRATION", "ACTIVE"].includes(data.currentLeague?.status);

  const toggle = () => start(async () => {
    const next = !enabled;
    const r = await setAutoEnrollAction(next);
    if (!r.ok) { toast.error(r.error ?? "Não foi possível salvar."); return; }
    setEnabled(next);
    toast.success(next ? "Inscrição automática ligada." : "Inscrição automática desligada. Você fica de fora a partir da próxima liga.");
    refresh();
  });
  const join = () => start(async () => {
    const r = await joinLeagueAction(data.currentLeague.id);
    if (r.error) { toast.error(r.error); return; }
    toast.success("Você entrou na liga desta semana!");
    refresh();
  });

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-slate-900/60 p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-100">Inscrição automática</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            {enabled
              ? "Você entra sozinho em cada nova Liga Semanal. Desligue para ficar de fora sem ativar o Modo Casual."
              : `Você não será inscrito nas próximas Ligas Semanais.${inLeague && leagueOpen ? " Sua participação na liga desta semana continua até o fim." : ""} O resto do jogo não muda.`}
          </p>
          {data.casualMode && <p className="mt-1 text-[11px] text-sky-300">Seu Modo Casual está ativo e já deixa você fora das ligas.</p>}
        </div>
        <button type="button" role="switch" aria-checked={enabled} aria-label="Inscrição automática na Liga Semanal" disabled={pending} onClick={toggle} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${enabled ? "bg-green-500" : "bg-slate-600"}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${enabled ? "left-[22px]" : "left-0.5"}`} />
        </button>
      </div>
      {!enabled && !inLeague && leagueOpen && !data.casualMode && (
        <button type="button" disabled={pending} onClick={join} className="w-full rounded-xl border border-green-500/40 bg-green-500/10 px-4 py-2 text-xs font-bold text-green-300 hover:bg-green-500/20 disabled:opacity-50">Participar só da liga desta semana</button>
      )}
    </div>
  );
}

// ── Liga Atual ─────────────────────────────────────────────────────────────

function OrderSabotageBanner({
  sabotage,
  stepState,
  compact = false,
}: {
  sabotage: PageData["orderSabotage"];
  stepState?: PageData["orderLeagueStepState"];
  compact?: boolean;
}) {
  if (stepState?.resolved) return null;
  if (compact && !sabotage) return null;
  if (!sabotage && !stepState?.unlocked) return null;
  const hasActiveSabotage = !!sabotage;
  const statMultiplier = sabotage?.statMultiplier ?? 0.5;
  const affectedSlots = sabotage?.affectedSlots ?? [1, 2, 3];
  const percent = Math.round((1 - statMultiplier) * 100);
  const slots = affectedSlots.join(", ");

  return (
    <div className={`rounded-2xl border border-red-500/50 bg-[radial-gradient(circle_at_top_left,rgba(239,68,68,0.25),transparent_35%),rgba(127,29,29,0.18)] ${compact ? "p-3" : "p-4"} shadow-[0_0_24px_rgba(239,68,68,0.14)]`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.24em] text-red-200">Alerta da Ordem da Trapaca</p>
          <p className={`${compact ? "text-xs" : "text-sm"} font-black text-white`}>
            {hasActiveSabotage
              ? `Slots ${slots} estao lutando com -${percent}% nos atributos.`
              : "A solucao para a sabotagem da Liga Semanal foi liberada."}
          </p>
          {!compact && hasActiveSabotage && (
            <p className="mt-1 text-[11px] leading-relaxed text-red-100/80">
              Isto e uma sabotagem ativa do evento, nao um erro do sistema. O efeito aparece nos combates e no replay ate a travessura ser resolvida.
            </p>
          )}
        </div>
        <span className="shrink-0 rounded-full border border-red-300/40 bg-red-500/20 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-red-100">
          {hasActiveSabotage ? "Debuff ativo" : "Solucao liberada"}
        </span>
      </div>
      {!compact && stepState && !stepState.resolved && (
        <div className="mt-4 rounded-xl border border-red-300/20 bg-slate-950/35 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex justify-between text-[10px] text-red-100/80">
                <span>Pistas gerais</span>
                <span>{stepState.generalClues}/{stepState.requiredGeneralClues}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-900">
                <div
                  className="h-full rounded-full bg-purple-400"
                  style={{ width: `${Math.min(100, (stepState.generalClues / Math.max(1, stepState.requiredGeneralClues)) * 100)}%` }}
                />
              </div>
            </div>
            <div>
              <div className="mb-1 flex justify-between text-[10px] text-red-100/80">
                <span>Pistas da Liga Semanal</span>
                <span>{stepState.specificClues}/{stepState.requiredSpecificClues}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-900">
                <div
                  className="h-full rounded-full bg-[#FFCB05]"
                  style={{ width: `${Math.min(100, (stepState.specificClues / Math.max(1, stepState.requiredSpecificClues)) * 100)}%` }}
                />
              </div>
            </div>
          </div>
          {stepState.unlocked ? (
            <div className="mt-3">
              <MysteryStepButton
                stepKey="MASCOT_LEAGUE_LAST_PLACE_THREE_CLICKS"
                returnPath="/combates/liga-semanal"
                className="w-full rounded-xl border border-[#FFCB05]/60 bg-[#FFCB05] px-4 py-2 text-xs font-black text-slate-950 shadow-[0_0_18px_rgba(255,203,5,0.22)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
                showOnlySuccess
                pendingLabel="Corrigindo..."
                title="Resolver a sabotagem da Liga Semanal"
              >
                Corrigir tabela adulterada
              </MysteryStepButton>
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-red-100/75">
              Encontre mais pistas na Arena, Liga Semanal e expedicoes curtas para liberar a correcao.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function LeagueTab({ data }: { data: PageData }) {
  const league = data.currentLeague;
  const [ownAnalysis, setOwnAnalysis] = useState<OpponentAnalysis | null>(null);
  const [analysisPending, startAnalysis] = useTransition();

  const loadOwnAnalysis = () => {
    startAnalysis(async () => {
      const response = await getWeeklyScoutingAnalysisAction(data.player.id);
      if ("error" in response) {
        toast.error(response.error);
        return;
      }
      setOwnAnalysis(response.analysis as OpponentAnalysis);
    });
  };

  if (!league && !data.lastChampion) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        Nenhuma liga ativa nesta semana. A próxima liga será criada automaticamente.
      </div>
    );
  }

  const mod = league?.modifierJson as any;

  return (
    <div className="space-y-4">
      {ownAnalysis && <OpponentAnalysisModal analysis={ownAnalysis} myMascots={data.availableMascots} showRecommendations={false} onClose={() => setOwnAnalysis(null)} />}
      <div className="flex justify-end">
        <button onClick={loadOwnAnalysis} disabled={analysisPending} className="rounded-xl border border-cyan-400/25 bg-cyan-400/10 px-4 py-2 text-xs font-bold text-cyan-300 transition-colors hover:bg-cyan-400/15 disabled:cursor-wait disabled:opacity-50">
          {analysisPending ? "Calculando..." : "Ver análise própria"}
        </button>
      </div>
      {/* Champion banner */}
      {data.lastChampion && (
        <div className="relative overflow-hidden rounded-2xl border border-[#FFCB05]/40 bg-gradient-to-r from-[#1a1400] via-[#2a1d00] to-[#1a1400] p-5">
          <div className="absolute inset-0 opacity-10">
            <div className="absolute inset-0" style={{ background: "repeating-linear-gradient(45deg, transparent, transparent 20px, #FFCB05 20px, #FFCB05 21px)" }} />
          </div>
          <div className="relative space-y-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              {/* Campeão — destaque principal */}
              <div className="flex items-center gap-4">
                <div className="relative shrink-0">
                  {data.lastChampion.avatarUrl ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={data.lastChampion.avatarUrl} alt="" className="h-16 w-16 rounded-full border-2 border-[#FFCB05]/50 object-cover" />
                      <span className="absolute -top-2 -right-1 text-xl drop-shadow-lg">👑</span>
                    </>
                  ) : (
                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#FFCB05]/20 border-2 border-[#FFCB05]/50 text-3xl">
                      👑
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-[#FFCB05]/60">Campeão da Semana</p>
                  <p className="text-lg font-black text-[#FFCB05] drop-shadow-[0_0_12px_rgba(255,203,5,0.3)]">
                    <TrainerBadge playerId={data.lastChampion.playerId} className="h-10 w-10" /> {data.lastChampion.playerName}
                  </p>
                  <p className="text-xs text-slate-400">
                    {data.lastChampion.weekKey} · {data.lastChampion.wins}V {data.lastChampion.losses}D · {data.lastChampion.points} pts
                  </p>
                </div>
              </div>

              {/* Vice-campeão e 3º lugar — ao lado do destaque principal */}
              {data.lastChampion.runnersUp.length > 0 && (
                <div className="flex flex-wrap gap-2 lg:justify-end">
                  {data.lastChampion.runnersUp.map((r) => (
                    <div
                      key={r.playerId}
                      className={`flex min-w-[9.5rem] flex-1 items-center gap-2.5 rounded-xl border px-3 py-2 lg:flex-none ${
                        r.position === 2 ? "border-slate-300/25 bg-slate-300/10" : "border-amber-600/25 bg-amber-600/10"
                      }`}
                    >
                      <div className="relative shrink-0">
                        {r.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={r.avatarUrl} alt="" className="h-10 w-10 rounded-full border-2 border-slate-400/40 object-cover" />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-slate-400/40 bg-slate-700/50 text-base">
                            {r.position === 2 ? "🥈" : "🥉"}
                          </div>
                        )}
                        <span className="absolute -top-2 -right-1 text-sm drop-shadow-lg">{r.position === 2 ? "🥈" : "🥉"}</span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[9px] uppercase tracking-widest text-slate-400">
                          {r.position === 2 ? "Vice-campeão" : "3º lugar"}
                        </p>
                        <p className="truncate text-sm font-bold text-slate-100"><TrainerBadge playerId={r.playerId} /> {r.playerName}</p>
                        <p className="text-[10px] text-slate-400">{r.wins}V {r.losses}D · {r.points} pts</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {(data.lastChampion.topAttacker || data.lastChampion.topDefender || data.lastChampion.topSupport) && (
              <div className="grid grid-cols-3 gap-2">
                {data.lastChampion.topAttacker && (
                  <div className="flex flex-col items-center gap-1 rounded-xl border border-red-500/20 bg-red-500/5 p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={getStaticSpriteUrl(data.lastChampion.topAttacker.pokemonId)} alt="" className="h-10 w-10 object-contain" style={{ imageRendering: "pixelated" }} />
                    <p className="text-[9px] font-bold text-red-400">⚔️ Atacante</p>
                    <p className="text-[10px] font-semibold text-slate-200 text-center truncate w-full">{getPokemonName(data.lastChampion.topAttacker.pokemonId) || data.lastChampion.topAttacker.name}</p>
                    <p className="text-[9px] text-slate-500">{data.lastChampion.topAttacker.damageDealt.toLocaleString()} dano</p>
                  </div>
                )}
                {data.lastChampion.topDefender && (
                  <div className="flex flex-col items-center gap-1 rounded-xl border border-green-500/20 bg-green-500/5 p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={getStaticSpriteUrl(data.lastChampion.topDefender.pokemonId)} alt="" className="h-10 w-10 object-contain" style={{ imageRendering: "pixelated" }} />
                    <p className="text-[9px] font-bold text-green-400">🛡️ Defensor</p>
                    <p className="text-[10px] font-semibold text-slate-200 text-center truncate w-full">{getPokemonName(data.lastChampion.topDefender.pokemonId) || data.lastChampion.topDefender.name}</p>
                    <p className="text-[9px] text-slate-500">{data.lastChampion.topDefender.damageTaken.toLocaleString()} absorvido</p>
                  </div>
                )}
                {data.lastChampion.topSupport && (
                  <div className="flex flex-col items-center gap-1 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={getStaticSpriteUrl(data.lastChampion.topSupport.pokemonId)} alt="" className="h-10 w-10 object-contain" style={{ imageRendering: "pixelated" }} />
                    <p className="text-[9px] font-bold text-cyan-400">💚 Suporte</p>
                    <p className="text-[10px] font-semibold text-slate-200 text-center truncate w-full">{getPokemonName(data.lastChampion.topSupport.pokemonId) || data.lastChampion.topSupport.name}</p>
                    <p className="text-[9px] text-slate-500">{data.lastChampion.topSupport.heals} curas</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {!league && data.lastChampion && (
        <div className="py-6 text-center text-sm text-slate-500">
          A próxima liga será criada automaticamente na segunda-feira.
        </div>
      )}

      {league && (<>
      <OrderSabotageBanner sabotage={data.orderSabotage} stepState={data.orderLeagueStepState} />

      {/* League status */}
      <div className="rounded-2xl border border-border bg-slate-900/60 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-100">Liga Semanal — {league.weekKey}</h2>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            league.status === "ACTIVE" ? "bg-green-500/20 text-green-300" :
            league.status === "REGISTRATION" ? "bg-yellow-500/20 text-yellow-300" :
            league.status === "FINISHED" ? "bg-blue-500/20 text-blue-300" :
            "bg-slate-700 text-slate-400"
          }`}>{league.status}</span>
        </div>

        {mod && (
          <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-3 space-y-1">
            <p className="text-xs font-bold text-purple-300">🎯 Modificador: {mod.name}</p>
            <p className="text-[11px] text-slate-400">{mod.description}</p>
            {mod.example && <p className="text-[10px] text-slate-500 italic">{mod.example}</p>}
          </div>
        )}

        <div className="text-[10px] text-slate-500">
          <p>Combates diários: {BATTLE_TIMES_BRT.join(" · ")} BRT</p>
          <p>Pontuação: Vitória {POINTS.WIN}pts · Empate {POINTS.DRAW}pt · Derrota {POINTS.LOSS}pts</p>
          <p>Desempate: Pontos → Vitórias → Dano Causado → Saldo de Sobreviventes → Dano Recebido (menor)</p>
        </div>
      </div>

      {/* 3 jogos do dia do jogador */}
      <PlayerDayGames games={semanalDayGames(data.todayMatches ?? [], data.player.id)} accent="yellow" />

      {/* Standings table */}
      <div className="rounded-2xl border border-border bg-slate-900/60 p-4">
        <h3 className="text-xs font-bold text-slate-300 mb-3">Classificação ({data.participants.length} jogadores)</h3>
        {data.participants.length === 0 ? (
          <p className="text-[11px] text-slate-500">Nenhum participante ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-[10px] text-slate-500 border-b border-slate-700/50">
                  <th className="pb-2 pr-2 font-semibold">#</th>
                  <th className="pb-2 pr-2 font-semibold">Jogador</th>
                  <th className="pb-2 pr-2 font-semibold text-center">Pts</th>
                  <th className="pb-2 pr-2 font-semibold text-center">V</th>
                  <th className="pb-2 pr-2 font-semibold text-center">D</th>
                  <th className="pb-2 pr-2 font-semibold text-center">E</th>
                  <th className="pb-2 pr-2 font-semibold text-center" title="W/O recebidos">WO</th>
                  <th className="pb-2 pr-2 font-semibold text-center" title="Byes recebidos">Bye</th>
                  <th className="pb-2 pr-2 font-semibold text-center" title="Saldo de mascotes sobreviventes">Sobr</th>
                  <th className="pb-2 pr-2 font-semibold text-center" title="Dano total causado">Dano+</th>
                  <th className="pb-2 pr-2 font-semibold text-center" title="Dano total recebido (menor é melhor)">Dano−</th>
                  <th className="pb-2 font-semibold text-center" title="Times registrados hoje">Hoje</th>
                </tr>
              </thead>
              <tbody>
                {data.participants.map((p: any, i: number) => {
                  const isMe = p.playerId === data.player.id;
                  const rankColor = i === 0 ? "text-yellow-300" : i === 1 ? "text-slate-300" : i === 2 ? "text-amber-600" : "text-slate-500";
                  const teamsToday = p.teamsToday ?? 0;
                  return (
                    <tr key={p.id} className={`text-[11px] border-b border-slate-800/30 ${isMe ? "bg-yellow-500/5" : ""}`}>
                      <td className={`py-1.5 pr-2 font-bold ${rankColor}`}>{i + 1}°</td>
                      <td className="whitespace-nowrap py-1.5 pr-2">
                        <TrainerBadge playerId={p.playerId} />{" "}
                        <span className={`font-semibold ${isMe ? "text-yellow-300" : "text-slate-200"}`}>{p.playerName}</span>
                        {isMe && <span className="ml-1 text-[9px] text-yellow-500">(você)</span>}
                      </td>
                      <td className="py-1.5 pr-2 text-center font-bold text-slate-100">{p.points}</td>
                      <td className="py-1.5 pr-2 text-center text-green-400">{p.wins}</td>
                      <td className="py-1.5 pr-2 text-center text-red-400">{p.losses}</td>
                      <td className="py-1.5 pr-2 text-center text-slate-400">{p.draws}</td>
                      <td className="py-1.5 pr-2 text-center text-orange-400">{p.woLosses || "–"}</td>
                      <td className="py-1.5 pr-2 text-center text-slate-500">{p.byes || "–"}</td>
                      <td className="py-1.5 pr-2 text-center text-cyan-400">{p.survivorsScore}</td>
                      <td className="py-1.5 pr-2 text-center text-slate-300">{p.damageDealt.toLocaleString()}</td>
                      <td className="py-1.5 pr-2 text-center text-slate-500">{(p.damageTaken ?? 0).toLocaleString()}</td>
                      <td className="py-1.5 text-center">
                        {teamsToday >= 3 ? (
                          <span className="text-green-400" title="3/3 times registrados">✓✓✓</span>
                        ) : teamsToday > 0 ? (
                          <span className="text-yellow-400" title={`${teamsToday}/3 times registrados`}>{"✓".repeat(teamsToday)}{"·".repeat(3 - teamsToday)}</span>
                        ) : (
                          <span className="text-slate-600" title="Nenhum time registrado hoje">···</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Legend */}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[9px] text-slate-600">
          <span>Pts = Pontos</span>
          <span>V = Vitórias</span>
          <span>D = Derrotas</span>
          <span>E = Empates</span>
          <span>WO = W/O recebido</span>
          <span>Sobr = Saldo sobreviventes</span>
          <span>Dano+ = Causado</span>
          <span>Dano− = Recebido</span>
          <span>Hoje = Times registrados</span>
        </div>
      </div>

      {/* Highlights */}
      {data.weekHighlights.length > 0 && <WeekHighlights highlights={data.weekHighlights} />}
      </>)}
    </div>
  );
}

// ── Destaques da Semana ────────────────────────────────────────────────────

type HighlightEntry = PageData["weekHighlights"][number];

const HIGHLIGHT_CATEGORIES: Array<{
  title: string;
  emoji: string;
  color: string;
  sortFn: (a: HighlightEntry, b: HighlightEntry) => number;
  valueFn: (h: HighlightEntry) => string;
  filterFn?: (h: HighlightEntry) => boolean;
}> = [
  { title: "Maior Dano Causado", emoji: "⚔️", color: "text-red-400", sortFn: (a, b) => b.damageDealt - a.damageDealt, valueFn: h => `${h.damageDealt.toLocaleString()} dano` },
  { title: "Mais KOs", emoji: "💀", color: "text-orange-400", sortFn: (a, b) => b.kosDealt - a.kosDealt, valueFn: h => `${h.kosDealt} KOs`, filterFn: h => h.kosDealt > 0 },
  { title: "Mais Resistente", emoji: "🛡️", color: "text-green-400", sortFn: (a, b) => b.damageTaken - a.damageTaken, valueFn: h => `${h.damageTaken.toLocaleString()} dano absorvido` },
  { title: "Melhor Cuidador", emoji: "💚", color: "text-cyan-400", sortFn: (a, b) => b.heals - a.heals, valueFn: h => `${h.heals} curas`, filterFn: h => h.heals > 0 },
  { title: "Maior Taxa de Vitória", emoji: "🏆", color: "text-yellow-400", sortFn: (a, b) => (b.wins / Math.max(1, b.matches)) - (a.wins / Math.max(1, a.matches)) || (b.wins - a.wins), valueFn: h => `${Math.round((h.wins / Math.max(1, h.matches)) * 100)}% (${h.wins}V/${h.matches}P)`, filterFn: h => h.matches >= 2 && h.wins > 0 },
  { title: "Mais Presente", emoji: "📅", color: "text-violet-400", sortFn: (a, b) => b.matches - a.matches, valueFn: h => `${h.matches} combates`, filterFn: h => h.matches > 0 },
  { title: "Maior Dano Médio", emoji: "📈", color: "text-pink-400", sortFn: (a, b) => (b.damageDealt / Math.max(1, b.matches)) - (a.damageDealt / Math.max(1, a.matches)), valueFn: h => `${Math.round(h.damageDealt / Math.max(1, h.matches)).toLocaleString()} por combate`, filterFn: h => h.matches >= 2 && h.damageDealt > 0 },
  { title: "Melhor Finalizador", emoji: "🎯", color: "text-amber-400", sortFn: (a, b) => (b.kosDealt / Math.max(1, b.matches)) - (a.kosDealt / Math.max(1, a.matches)), valueFn: h => `${(h.kosDealt / Math.max(1, h.matches)).toFixed(1)} KOs/combate`, filterFn: h => h.matches >= 2 && h.kosDealt > 0 },
  { title: "Atacante Ágil", emoji: "💨", color: "text-sky-400", sortFn: (a, b) => b.attackActions - a.attackActions, valueFn: h => `${h.attackActions} ataques`, filterFn: h => h.attackActions > 0 },
];

function WeekHighlights({ highlights }: { highlights: HighlightEntry[] }) {
  if (highlights.length === 0) return null;

  return (
    <div className="rounded-2xl border border-border bg-slate-900/60 p-4 space-y-4">
      <h3 className="text-sm font-bold text-[#FFCB05]">🌟 Destaques da Semana</h3>

      <div className="grid gap-3 sm:grid-cols-2">
        {HIGHLIGHT_CATEGORIES.map(cat => {
          const filtered = cat.filterFn ? highlights.filter(cat.filterFn) : highlights.filter(h => h.damageDealt > 0);
          if (filtered.length === 0) return null;
          const sorted = [...filtered].sort(cat.sortFn);
          const top = sorted[0];
          if (!top) return null;

          return (
            <div key={cat.title} className="rounded-xl border border-slate-700/50 bg-slate-800/40 p-3 flex items-center gap-3">
              {top.pokemonId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={getStaticSpriteUrl(top.pokemonId)} alt="" className="h-12 w-12 shrink-0 object-contain" style={{ imageRendering: "pixelated" }} />
              ) : (
                <span className="text-2xl">{cat.emoji}</span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-slate-500">{cat.emoji} {cat.title}</p>
                <p className={`text-sm font-bold ${cat.color}`}>{getPokemonName(top.pokemonId) || top.name} <span className="font-medium text-slate-400">({top.ownerName})</span></p>
                <p className="text-[10px] text-slate-400">{top.name !== getPokemonName(top.pokemonId) ? `"${top.name}" · ` : ""}{cat.valueFn(top)}</p>
                <p className="text-[9px] text-slate-500">{top.role}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Top 3 per category */}
      <details className="group">
        <summary className="cursor-pointer text-[10px] text-slate-500 hover:text-slate-300">Ver ranking completo por categoria ▾</summary>
        <div className="mt-3 space-y-3">
          {HIGHLIGHT_CATEGORIES.map(cat => {
            const filtered = cat.filterFn ? highlights.filter(cat.filterFn) : highlights.filter(h => h.damageDealt > 0);
            const sorted = [...filtered].sort(cat.sortFn).slice(0, 5);
            if (sorted.length === 0) return null;
            return (
              <div key={cat.title}>
                <p className="text-[10px] font-bold text-slate-400 mb-1">{cat.emoji} {cat.title}</p>
                {sorted.map((h, i) => (
                  <div key={h.id} className="flex items-center gap-2 py-0.5">
                    <span className={`w-4 text-right text-[10px] font-bold ${i === 0 ? "text-yellow-300" : "text-slate-500"}`}>{i + 1}.</span>
                    {h.pokemonId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={getStaticSpriteUrl(h.pokemonId)} alt="" className="h-6 w-6 object-contain shrink-0" style={{ imageRendering: "pixelated" }} />
                    ) : null}
                    <span className="text-[10px] text-slate-300 truncate">{getPokemonName(h.pokemonId) || h.name}{h.name !== getPokemonName(h.pokemonId) ? ` "${h.name}"` : ""} <span className="text-slate-500">({h.ownerName})</span></span>
                    <span className={`ml-auto text-[10px] font-semibold ${cat.color}`}>{cat.valueFn(h)}</span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
}

// ── Meus Times ─────────────────────────────────────────────────────────────

const TYPE_COLORS: Record<string, string> = {
  normal: "bg-slate-500", fire: "bg-red-500", water: "bg-blue-500", grass: "bg-green-500",
  electric: "bg-yellow-400", ice: "bg-cyan-400", fighting: "bg-orange-600", poison: "bg-purple-500",
  ground: "bg-amber-600", flying: "bg-indigo-400", psychic: "bg-pink-500", bug: "bg-lime-500",
  rock: "bg-stone-500", ghost: "bg-violet-600", dragon: "bg-indigo-600", dark: "bg-slate-700",
  steel: "bg-slate-400", fairy: "bg-pink-400",
};

const ALL_TYPES = ["fire","water","grass","electric","ice","fighting","poison","ground","flying","psychic","bug","rock","ghost","dragon","dark","steel","fairy","normal"] as const;

const MASCOTS_PER_PAGE = 12;

type PresetMember = { id: string; pokemonId: number; name: string; level: number; role: string; missing: boolean };
type PresetView = { id: string; name: string; mascotIds: string[]; roles: Record<string, string>; members: PresetMember[] };

// Salva um preset a partir de uma seleção (montagem ou time salvo). Reutilizado
// pela Liga Semanal e pela Arena Z. Dispara evento para recarregar o menu aberto.
export async function savePresetFromSelection(mascotIds: string[], roles: Record<string, string>, defaultName: string) {
  if (mascotIds.length !== 6) { toast.error("O preset precisa de exatamente 6 mascotes."); return false; }
  const name = window.prompt("Nome do preset:", defaultName);
  if (!name || !name.trim()) return false;
  const res = await saveWeeklyPresetAction({ name: name.trim(), mascotIds, roles });
  if (res && "error" in res && res.error) { toast.error(res.error); return false; }
  toast.success("Preset salvo!");
  if (typeof window !== "undefined") window.dispatchEvent(new Event("zk:presets-changed"));
  return true;
}

function PresetsPanel({ data, refresh }: { data: PageData; refresh: () => void }) {
  const [open, setOpen] = useState(false);
  const [presets, setPresets] = useState<PresetView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pending, start] = useTransition();
  const [equipSlot, setEquipSlot] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    setLoading(true);
    const res = await listWeeklyPresetsAction();
    if (!("error" in res) && res.presets) setPresets(res.presets as PresetView[]);
    setLoaded(true);
    setLoading(false);
  }, []);

  // Carrega sob demanda: só busca os presets quando o menu é aberto (economia).
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !loaded) void load();
  };

  // Recarrega quando um preset é salvo/removido em qualquer lugar (se aberto).
  useEffect(() => {
    const onChanged = () => { if (open) void load(); };
    window.addEventListener("zk:presets-changed", onChanged);
    return () => window.removeEventListener("zk:presets-changed", onChanged);
  }, [open, load]);

  const equip = (presetId: string) => start(async () => {
    const slot = equipSlot[presetId] ?? 1;
    const res = await equipWeeklyPresetAction(data.currentLeague.id, slot, presetId);
    if ("error" in res && res.error) { toast.error(res.error, { duration: 9000 }); return; }
    toast.success(`Preset equipado no Time ${slot}.`);
    refresh();
  });

  const del = (id: string, name: string) => {
    if (!confirm(`Excluir o preset "${name}"?`)) return;
    start(async () => {
      const res = await deleteWeeklyPresetAction(id);
      if ("error" in res && res.error) { toast.error(res.error); return; }
      load();
    });
  };

  return (
    <div className="rounded-xl border border-purple-500/25 bg-purple-950/10">
      <button onClick={toggle} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left">
        <span className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-purple-200">
          🧩 Presets de equipe {loaded && `(${presets.length}/10)`}
        </span>
        <span className={`text-xs text-purple-300 transition-transform ${open ? "rotate-180" : ""}`}>▼</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-purple-500/20 p-3">
          <p className="text-[11px] text-slate-400">Combinações prontas (mascotes, ordem e posturas) para equipar num time sem montar de novo. Um mascote pode estar em vários presets, mas não em dois times ao mesmo tempo. Também disponíveis na Arena Z.</p>
          {loading ? (
            <p className="text-xs text-slate-500">Carregando presets…</p>
          ) : presets.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhum preset salvo ainda. Salve um pela montagem de equipe ou pelos cards de time.</p>
          ) : (
            <div className="space-y-2">
              {presets.map((p) => (
                <div key={p.id} className="rounded-xl border border-border bg-slate-950/50 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-bold text-white">{p.name}</p>
                    <button onClick={() => del(p.id, p.name)} disabled={pending} className="shrink-0 text-[10px] text-red-300 underline hover:text-red-200">Excluir</button>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    {p.members.map((mem) => (
                      <div key={mem.id} className={`rounded-lg border p-1.5 text-center ${mem.missing ? "border-red-500/40 bg-red-500/5" : "border-[#FFCB05]/20 bg-[#FFCB05]/5"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={getStaticSpriteUrl(mem.pokemonId)} alt="" className="mx-auto h-9 w-9 object-contain" style={{ imageRendering: "pixelated" }} />
                        <p className="truncate text-[10px] font-semibold text-slate-200">{mem.name}</p>
                        <p className="text-[9px] text-slate-500">Nv.{mem.level}</p>
                        <p className="truncate text-[9px] font-semibold text-yellow-300">{getCombatRoleLabel(mem.role)}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-slate-500">Equipar no</span>
                    {[1, 2, 3].map((slot) => (
                      <button key={slot} onClick={() => setEquipSlot((s) => ({ ...s, [p.id]: slot }))}
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${(equipSlot[p.id] ?? 1) === slot ? "bg-[#FFCB05] text-[#1A1A2E]" : "border border-border text-slate-300"}`}>
                        Time {slot}
                      </button>
                    ))}
                    <button onClick={() => equip(p.id)} disabled={pending} className="ml-auto rounded-lg bg-[#FFCB05] px-3 py-1 text-[10px] font-black text-[#1A1A2E] hover:bg-[#FFD700] disabled:opacity-50">Equipar</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TeamsTab({ data, refresh }: { data: PageData; refresh: () => void }) {
  const [pending, startTransition] = useTransition();
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [movingMascot, setMovingMascot] = useState<{ slot: number; index: number; name: string } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [year, month, day] = data.teamSelection.battleDate.split("-");
  const selectionDateLabel = `${day}/${month}/${year}`;

  const usedInOtherSlots = (slot: number) => {
    const otherTeams = data.myTeams.filter((t: any) => t.battleSlot !== slot);
    return new Set(otherTeams.flatMap((t: any) => (t.mascotIdsJson as string[]) ?? []));
  };

  // Adversário de cada rodada (para exibir acima do time montado).
  const opponentsBySlot: Record<number, string | null> = Object.fromEntries(
    semanalDayGames(data.todayMatches ?? [], data.player.id).map((g) => [g.slot, g.opponentName]),
  );
  const opponentLine = (slot: number) => {
    const name = opponentsBySlot[slot];
    return name
      ? <p className="text-[10px] text-slate-400">vs <strong className="text-slate-200">{name}</strong></p>
      : <p className="text-[10px] text-slate-600">Sem adversário definido</p>;
  };

  const startEditing = (slot: number) => {
    const existing = data.myTeams.find((t: any) => t.battleSlot === slot);
    setMovingMascot(null);
    setEditingSlot(slot);
    const ids = existing ? (existing.mascotIdsJson as string[] ?? []) : [];
    setSelected(ids);
    // Restore saved roles + auto-recommend for any mascot without a saved role
    const savedRoles = (existing?.rolesJson as Record<string, string>) ?? {};
    const mergedRoles: Record<string, string> = { ...savedRoles };
    for (const id of ids) {
      if (!mergedRoles[id]) {
        const m = data.availableMascots.find((x: any) => x.id === id);
        if (m) mergedRoles[id] = defaultCombatRoleFor(m as any, (m as any).unlockedStances);
      }
    }
    setRoles(mergedRoles);
    setSearch("");
    setTypeFilter(null);
    setPage(0);
  };

  const toggleMascot = (id: string) => {
    if (selected.includes(id)) {
      setSelected(prev => prev.filter(x => x !== id));
      setRoles(prev => { const copy = { ...prev }; delete copy[id]; return copy; });
    } else if (selected.length < 6) {
      setSelected(prev => [...prev, id]);
      const m = data.availableMascots.find((x: any) => x.id === id);
      if (m) {
        const rec = defaultCombatRoleFor(m as any, (m as any).unlockedStances);
        setRoles(prev => ({ ...prev, [id]: prev[id] ?? rec }));
      }
    }
  };

  const [saveError, setSaveError] = useState<string | null>(null);
  // Falha de reposicionamento vira janela, nao toast: a regra que barrou a troca
  // (teto de megas, combate ja resolvido, janela travada) precisa ficar na tela
  // ate o jogador ler — um toast some antes de ele entender o que aconteceu.
  const [swapError, setSwapError] = useState<{ from: string; to: string; reason: string } | null>(null);

  const handleMascotPositionClick = (slot: number, index: number, name: string) => {
    if (!data.currentLeague) return;
    if (!movingMascot) {
      setMovingMascot({ slot, index, name });
      return;
    }
    if (movingMascot.slot === slot && movingMascot.index === index) {
      setMovingMascot(null);
      return;
    }

    const from = movingMascot;
    setMovingMascot(null);
    startTransition(async () => {
      try {
        const res = await swapTeamMascotPositionsAction(data.currentLeague.id, from.slot, from.index, slot, index);
        if (res && "error" in res) {
          setSwapError({
            from: `${from.name} (Time ${from.slot})`,
            to: `Time ${slot}, posição ${index + 1}`,
            reason: res.error ?? "Não foi possível concluir a troca.",
          });
          return;
        }
        toast.success(`${from.name} reposicionado.`);
        refresh();
      } catch (err) {
        setSwapError({
          from: `${from.name} (Time ${from.slot})`,
          to: `Time ${slot}, posição ${index + 1}`,
          reason: String(err).slice(0, 200),
        });
      }
    });
  };

  const swapErrorDialog = swapError ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="swap-error-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={() => setSwapError(null)}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-red-500/30 bg-[#1A1A2E] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-lg">⚠️</div>
          <div className="min-w-0 flex-1">
            <h2 id="swap-error-title" className="font-pixel text-sm text-red-300">Troca não realizada</h2>
            <p className="mt-2 text-xs text-slate-400">
              Tentativa: <strong className="text-slate-200">{swapError.from}</strong> → <strong className="text-slate-200">{swapError.to}</strong>
            </p>
            <p className="mt-3 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-xs leading-relaxed text-slate-200">
              {swapError.reason}
            </p>
            <p className="mt-3 text-[11px] text-slate-500">
              Nada foi alterado — os dois times seguem como estavam.
            </p>
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            autoFocus
            onClick={() => setSwapError(null)}
            className="rounded-xl bg-[#FFCB05] px-4 py-2 text-xs font-bold text-[#1A1A2E] hover:bg-[#FFD700]"
          >
            Entendi
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const saveTeam = () => {
    setSaveError(null);
    if (!data.currentLeague || !editingSlot) return;
    startTransition(async () => {
      try {
        const res = await saveDailyTeamAction(data.currentLeague.id, editingSlot, selected, roles);
        if (res && "error" in res) { setSaveError(res.error ?? "Erro desconhecido"); toast.error(res.error); return; }
        setSaveError(null);
        toast.success(`Time ${editingSlot} salvo!`);
        setEditingSlot(null);
        refresh();
      } catch (err) {
        const msg = `Erro: ${String(err).slice(0, 200)}`;
        setSaveError(msg);
        toast.error(msg);
      }
    });
  };

  if (!data.currentLeague) {
    return <div className="py-10 text-center text-sm text-slate-500">Aguarde a abertura automática da liga desta semana.</div>;
  }

  // ── Editing mode ─────────────────────────────────────────────
  if (editingSlot) {
    const used = usedInOtherSlots(editingSlot);
    const allAvailable = data.availableMascots.filter((m: any) => !used.has(m.id));

    const filtered = allAvailable.filter((m: any) => {
      const name = (m.nickname ?? getPokemonName(m.pokemonId)).toLowerCase();
      if (search && !name.includes(search.toLowerCase())) return false;
      if (typeFilter) {
        const types = mascotTypes(m);
        if (!types.includes(typeFilter)) return false;
      }
      return true;
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / MASCOTS_PER_PAGE));
    const paginated = filtered.slice(page * MASCOTS_PER_PAGE, (page + 1) * MASCOTS_PER_PAGE);

    const selectedMascots = selected.map(id => data.availableMascots.find((m: any) => m.id === id)).filter(Boolean);

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div><h3 className="text-sm font-bold text-slate-100">Montando Time {editingSlot} — {BATTLE_TIMES_BRT[editingSlot - 1]}</h3>{opponentLine(editingSlot)}</div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => savePresetFromSelection(selected, roles, `Time ${editingSlot}`)}
              disabled={selected.length !== 6}
              title={selected.length !== 6 ? "Complete os 6 mascotes para salvar um preset" : "Salvar esta equipe como preset"}
              className="rounded-lg border border-purple-400/40 bg-purple-500/10 px-2.5 py-1 text-[11px] font-bold text-purple-200 hover:bg-purple-500/20 disabled:opacity-40"
            >
              💾 Salvar preset
            </button>
            <TeamCombatAnalysisButton mascots={selectedMascots as any[]} roles={roles} mode="LEAGUE" />
            <button onClick={() => setEditingSlot(null)} className="text-xs text-slate-400 hover:text-slate-200">← Voltar</button>
          </div>
        </div>

        {/* Slot grid (selected mascots) — em telas pequenas usa 2 colunas largas
            (mais espaço para status/postura); a partir de sm mantém 6 colunas. */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => {
            const m = selectedMascots[i] as any;
            const currentRole = m ? (roles[m.id] ?? "ATTACKER") as CombatRole : null;
            const recRole = m ? recommendCombatRole(m as any) : null;
            return (
              <div key={i} className={`relative rounded-xl border p-2 flex flex-col items-center gap-1 min-h-[128px] sm:min-h-[120px] ${m ? "bg-[#FFCB05]/10 border-[#FFCB05]/30" : "border-dashed border-slate-700"}`}>
                <span className="absolute top-1 left-1.5 text-[10px] text-slate-500 font-mono font-bold">{i + 1}</span>
                {m ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={getStaticSpriteUrl(m.pokemonId)} alt="" className="h-14 w-14 sm:h-10 sm:w-10 object-contain" style={{ imageRendering: "pixelated" }} />
                    <p className="text-xs sm:text-[10px] font-semibold text-slate-200 truncate w-full text-center">{m.nickname ?? getPokemonName(m.pokemonId)}</p>
                    <p className="text-[10px] sm:text-[9px] text-slate-400">Nv.{m.level} <LabStarsBadge origin={(m as { hatchedFromEggType?: string | null }).hatchedFromEggType} stars={(m as { labStars?: number }).labStars} /></p>
                    <div className="flex w-full items-center gap-1">
                      <select
                        value={currentRole ?? "ATTACKER"}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRoles(prev => ({ ...prev, [m.id]: e.target.value }))}
                        title={currentRole ? COMBAT_ROLE_DESCRIPTIONS[currentRole] : ""}
                        className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 sm:py-0.5 text-[11px] sm:text-[9px] font-semibold text-yellow-300 outline-none hover:border-yellow-500/50"
                      >
                        {selectableCombatRoleOptions((m as any).unlockedStances).map(r => (
                          <option key={r.value} value={r.value} title={r.description}>
                            {r.label}{r.value === recRole ? " ★" : ""}
                          </option>
                        ))}
                      </select>
                      <CombatRoleHelpButton role={currentRole} stats={m} teamStats={selectedMascots as any[]} mode="LEAGUE" className="h-6 w-6 sm:h-5 sm:w-5" />
                    </div>
                    {recRole && currentRole !== recRole && (
                      <p className="text-[10px] sm:text-[8px] text-cyan-400">Sugerido: {getCombatRoleLabel(recRole)}</p>
                    )}
                    <button onClick={() => toggleMascot(m.id)} className="absolute top-0.5 right-0.5 rounded-full p-1 text-slate-500 hover:text-red-400 text-xs">✕</button>
                  </>
                ) : (
                  <span className="text-xs text-slate-700 mt-10">vazio</span>
                )}
              </div>
            );
          })}
        </div>

        {/* Tooltip da postura selecionada */}
        {selectedMascots.length > 0 && (() => {
          const lastM = selectedMascots[selectedMascots.length - 1] as any;
          const lastRole = (roles[lastM?.id] ?? "ATTACKER") as CombatRole;
          return (
            <div className="rounded-lg border border-slate-700/50 bg-slate-900/80 px-3 py-2">
              <p className="text-[11px] font-semibold text-yellow-300">{getCombatRoleLabel(lastRole)}</p>
              <p className="text-[10px] text-slate-400">{COMBAT_ROLE_DESCRIPTIONS[lastRole]}</p>
            </div>
          );
        })()}

        {selectedMascots.length > 0 && leagueAbilitiesLive(data.currentLeague.weekStart) && <LeagueTeamAbilities mascots={selectedMascots as any[]} onSaved={refresh} />}

        {/* Search + filter */}
        <div className="space-y-2">
          <div className="relative">
            <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Buscar mascote por nome..."
              className="w-full rounded-lg border border-border bg-slate-900 pl-3 pr-3 py-2.5 text-sm text-slate-100 outline-none focus:border-[#FFCB05] placeholder:text-slate-500" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => { setTypeFilter(null); setPage(0); }} className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${!typeFilter ? "bg-yellow-500/20 text-yellow-300" : "bg-slate-800 text-slate-500 hover:text-slate-300"}`}>Todos</button>
            {ALL_TYPES.map(t => (
              <button key={t} onClick={() => { setTypeFilter(typeFilter === t ? null : t); setPage(0); }} className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors ${typeFilter === t ? "bg-yellow-500/20 text-yellow-300" : "bg-slate-800 text-slate-500 hover:text-slate-300"}`}>{SCOUTING_TYPE_LABELS[t] ?? t}</button>
            ))}
          </div>
        </div>

        {/* Mascot grid */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {paginated.map((m: any) => {
            const isSelected = selected.includes(m.id);
            const types = mascotTypes(m);
            const rec = recommendCombatRole(m as any);
            return (
              <button key={m.id} onClick={() => toggleMascot(m.id)} className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                isSelected ? "border-yellow-500/50 bg-yellow-500/10" : "border-border bg-slate-900/60 hover:border-slate-600"
              } ${!isSelected && selected.length >= 6 ? "opacity-30 pointer-events-none" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={getStaticSpriteUrl(m.pokemonId)} alt="" className="h-12 w-12 shrink-0 object-contain" style={{ imageRendering: "pixelated" }} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-200 truncate">{m.nickname ?? getPokemonName(m.pokemonId)} <LabStarsBadge origin={(m as { hatchedFromEggType?: string | null }).hatchedFromEggType} stars={(m as { labStars?: number }).labStars} /></p>
                  <p className="text-[11px] text-slate-400">Nv.{m.level}</p>
                  <div className="flex gap-1 mt-1">
                    {types.map(t => (
                      <span key={t} className={`rounded-full px-2 py-0.5 text-[9px] font-bold text-white capitalize ${TYPE_COLORS[t] ?? "bg-slate-600"}`}>{SCOUTING_TYPE_LABELS[t] ?? t}</span>
                    ))}
                  </div>
                  <div className="mt-1.5 grid grid-cols-5 gap-0.5 text-[10px] font-semibold">
                    <span className="text-red-400" title="Força">F{m.statForce}</span>
                    <span className="text-blue-400" title="Agilidade">A{m.statAgility}</span>
                    <span className="text-purple-400" title="Instinto">I{m.statInstinct}</span>
                    <span className="text-green-400" title="Vitalidade">V{m.statVitality}</span>
                    <span className="text-pink-400" title="Carisma">C{m.statCharisma}</span>
                  </div>
                  <p className="mt-1 text-[9px] text-cyan-400/80" title={COMBAT_ROLE_DESCRIPTIONS[rec]}>★ {getCombatRoleLabel(rec)}</p>
                </div>
              </button>
            );
          })}
        </div>

        {filtered.length === 0 && <p className="text-sm text-slate-500 text-center py-4">Nenhum mascote encontrado.</p>}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3">
            <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0} className="rounded-lg border border-border bg-slate-800 px-4 py-1.5 text-xs text-slate-300 disabled:opacity-30">← Anterior</button>
            <span className="text-xs text-slate-500">{page + 1}/{totalPages}</span>
            <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1} className="rounded-lg border border-border bg-slate-800 px-4 py-1.5 text-xs text-slate-300 disabled:opacity-30">Próxima →</button>
          </div>
        )}

        <button onClick={saveTeam} disabled={pending || selected.length !== 6} className="w-full rounded-xl bg-yellow-500/20 border border-yellow-500/30 py-2.5 text-sm font-bold text-yellow-300 hover:bg-yellow-500/30 disabled:opacity-40 transition-colors">
          {pending ? "Salvando..." : `Salvar Time ${editingSlot} (${selected.length}/6)`}
        </button>
        {saveError && <p className="text-xs text-red-400 text-center mt-1">{saveError}</p>}
      </div>
    );
  }

  // ── Overview mode ────────────────────────────────────────────
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-400">Monte até 3 times por dia (6 mascotes cada, sem repetição entre times).</p>

      <PresetsPanel data={data} refresh={refresh} />

      <div className={`rounded-xl border px-3 py-2 text-xs ${
        data.teamSelection.locked
          ? "border-red-500/30 bg-red-500/10 text-red-200"
          : data.teamSelection.preparingNextDay
            ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-200"
            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
      }`}>
        {data.teamSelection.locked
          ? `Equipes travadas durante os combates das 20:00, 20:10 e 20:20. A edição volta às ${data.teamSelection.unlocksAt}.`
          : data.teamSelection.preparingNextDay
            ? `Preparando as equipes de ${selectionDateLabel}. As partidas de hoje continuam preservadas no histórico.`
            : `Equipes de hoje (${selectionDateLabel}). A edição trava às ${data.teamSelection.lockStartsAt} e volta às ${data.teamSelection.unlocksAt} para preparar o próximo dia.`}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
        {movingMascot ? (
          <div className="flex flex-wrap items-center gap-2">
            <span>Reposicionando <span className="font-bold text-yellow-300">{movingMascot.name}</span>. Clique em outro mascote para trocar de lugar.</span>
            <button type="button" onClick={() => setMovingMascot(null)} className="rounded-full border border-slate-700 px-2 py-0.5 text-slate-300 hover:text-white">
              cancelar
            </button>
          </div>
        ) : (
          <span>Para reposicionar, clique em um mascote montado e depois em outro slot ocupado. A postura acompanha o mascote.</span>
        )}
      </div>

      {[1, 2, 3].map((slot, idx) => {
        const nextSlot = slot < 3 ? slot + 1 : null;
        const team = data.myTeams.find((t: any) => t.battleSlot === slot);
        const mascotIds = team ? (team.mascotIdsJson as string[] ?? []) : [];
        // "Limpo" = slot sem mascotes. Um slot com mascotes é um time real mesmo
        // que o `source` tenha ficado como CLEARED (estado inconsistente antigo);
        // o combate já usa o time quando há mascotes (checa mascotIdsJson, não o source).
        const isCleared = !!team && mascotIds.length === 0;
        const hasTeam = team && mascotIds.length > 0;
        const teamRoles = team?.rolesJson as Record<string, string> | undefined;
        // Aviso: em divisão Limitada, megas além do 2º ficam inválidos (serão
        // removidos antes do combate). Em Ilimitado, nada é marcado.
        const invalidInfo = new Map<string, string>();
        if (data.weeklyDivision === "LIMITED") {
          let megaCount = 0;
          for (const id of mascotIds) {
            const mm = data.availableMascots.find((x: any) => x.id === id) as any;
            if (!mm?.isMega) continue;
            if (megaCount >= 2) invalidInfo.set(id, "Mega excedente: a divisão Limitada permite no máximo 2 megas na equipe.");
            else megaCount++;
          }
        }
        const invalidNames = mascotIds.filter((id: string) => invalidInfo.has(id)).map((id: string) => {
          const mm = data.availableMascots.find((x: any) => x.id === id) as any;
          return mm?.nickname ?? (mm ? getPokemonName(mm.pokemonId) : "mascote");
        });
        return (
          <React.Fragment key={slot}>
          <div className="rounded-2xl border border-border bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div><h3 className="text-xs font-bold text-slate-300">Time {slot} — Combate {BATTLE_TIMES_BRT[slot - 1]}</h3>{opponentLine(slot)}</div>
              <div className="flex items-center gap-2">
                {isCleared ? (
                  <span className="text-[10px] text-slate-500">🗑 Limpo</span>
                ) : hasTeam ? (
                  team.inherited
                    ? <span className="text-[10px] text-cyan-400">↩ Herdado</span>
                    : <span className="text-[10px] text-green-400">✓ Montado</span>
                ) : <span className="text-[10px] text-orange-400">Não montado</span>}
                {hasTeam && mascotIds.length === 6 && (
                  <button
                    onClick={() => savePresetFromSelection(mascotIds, (teamRoles ?? {}), `Time ${slot}`)}
                    title="Salvar este time como preset"
                    className="rounded-lg border border-purple-400/40 bg-purple-500/10 px-2 py-1 text-[10px] font-bold text-purple-200 hover:bg-purple-500/20 transition-colors"
                  >
                    💾 Preset
                  </button>
                )}
                <button onClick={() => startEditing(slot)} className="rounded-lg border border-border bg-slate-800 px-2 py-1 text-[10px] text-slate-300 hover:text-yellow-300 transition-colors">
                  {hasTeam ? "Editar" : "Montar"}
                </button>
                {hasTeam && (
                  <button
                    onClick={() => {
                      if (!confirm(`Limpar Time ${slot}? Os mascotes ficarão livres e o sistema usará auto-preenchimento.`)) return;
                      startTransition(async () => {
                        try {
                          const res = await clearTeamSlotAction(data.currentLeague.id, slot);
                          if (res && "error" in res) { toast.error(res.error); return; }
                          toast.success(`Time ${slot} limpo.`);
                          refresh();
                        } catch (err) { toast.error(`Erro: ${String(err).slice(0, 100)}`); }
                      });
                    }}
                    disabled={pending}
                    className="rounded-lg border border-red-500/30 bg-red-500/5 px-2 py-1 text-[10px] text-red-400 hover:bg-red-500/10 disabled:opacity-30 transition-colors"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>
            {hasTeam && invalidNames.length > 0 && (
              <div className="rounded-xl border border-red-400/40 bg-red-500/10 p-2.5 text-[11px] leading-relaxed text-red-200">
                <strong>⚠ Seu time tem elementos inválidos:</strong> {invalidNames.join(", ")} — mega excedente (a divisão Limitada permite no máximo 2 megas).
                <span className="mt-1 block text-red-300/80">Caso não altere, o mega excedente será removido antes do combate. O sistema tenta preencher a vaga com outro mascote seu; se você não tiver mascotes suficientes, o time entra incompleto.</span>
              </div>
            )}
            {hasTeam && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                {mascotIds.map((id: string, i: number) => {
                  const m = data.availableMascots.find((x: any) => x.id === id) as any;
                  if (!m) return <div key={id} className="rounded-xl border border-dashed border-slate-700 p-2 min-h-[80px] flex items-center justify-center text-[9px] text-slate-600">?</div>;
                  const types = mascotTypes(m);
                  const role = teamRoles?.[id] || defaultCombatRoleFor(m as any, (m as any).unlockedStances);
                  const mascotName = m.nickname ?? getPokemonName(m.pokemonId);
                  const isMoving = movingMascot?.slot === slot && movingMascot.index === i;
                  const invalidReason = invalidInfo.get(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={pending}
                      onClick={() => handleMascotPositionClick(slot, i, mascotName)}
                      title={invalidReason ? invalidReason : isMoving ? "Clique novamente para cancelar" : "Clique para escolher este mascote para reposicionar"}
                      className={`relative rounded-xl border p-2 flex flex-col items-center gap-0.5 text-left transition-all disabled:opacity-50 ${
                        invalidReason
                          ? "border-red-400/60 bg-red-500/10 ring-1 ring-red-400/40"
                          : isMoving
                            ? "border-yellow-300 bg-yellow-400/20 shadow-[0_0_18px_rgba(255,203,5,0.35)]"
                            : "border-[#FFCB05]/20 bg-[#FFCB05]/5 hover:border-yellow-400/60 hover:bg-yellow-400/10"
                      }`}
                    >
                      <span className="absolute top-1 left-1.5 text-[9px] text-slate-600 font-mono">{i + 1}</span>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={getStaticSpriteUrl(m.pokemonId)} alt="" className={`h-12 w-12 sm:h-9 sm:w-9 object-contain ${invalidReason ? "opacity-70 grayscale" : ""}`} style={{ imageRendering: "pixelated" }} />
                      <p className={`text-[11px] sm:text-[8px] truncate w-full text-center ${invalidReason ? "font-bold text-red-200" : "text-slate-300"}`}>{mascotName} <LabStarsBadge origin={(m as { hatchedFromEggType?: string | null }).hatchedFromEggType} stars={(m as { labStars?: number }).labStars} /></p>
                      <p className="text-[10px] sm:text-[8px] text-slate-500">Nv.{m.level}</p>
                      {invalidReason ? (
                        <p className="text-[9px] sm:text-[7px] font-semibold text-red-300">Mega excedente · será removido</p>
                      ) : (
                        <>
                          <div className="flex flex-wrap justify-center gap-0.5">
                            {types.map(t => <span key={t} className={`rounded-full px-1.5 py-px text-[9px] sm:text-[6px] font-bold text-white capitalize ${TYPE_COLORS[t] ?? "bg-slate-600"}`}>{SCOUTING_TYPE_LABELS[t] ?? t}</span>)}
                          </div>
                          <p className={`text-[11px] sm:text-[7px] font-semibold ${teamRoles?.[id] ? "text-yellow-400" : "text-slate-500"}`}>{getCombatRoleLabel(role)}</p>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            {hasTeam && leagueAbilitiesLive(data.currentLeague.weekStart) && (
              <details>
                <summary className="cursor-pointer text-xs font-bold text-fuchsia-300">✨ Habilidades do time</summary>
                <div className="mt-2"><LeagueTeamAbilities mascots={mascotIds.map((id: string) => data.availableMascots.find((x: any) => x.id === id)).filter(Boolean) as any[]} onSaved={refresh} /></div>
              </details>
            )}
            {isCleared && <p className="text-[10px] text-slate-500">Time limpo. O sistema usará auto-preenchimento no horário do combate, ou monte um novo time.</p>}
            {!hasTeam && !isCleared && <p className="text-[10px] text-slate-500">Clique "Montar" para selecionar mascotes. Sem time, o sistema usará auto-preenchimento.</p>}
          </div> {/* end team card */}
          {nextSlot && (
            <div className="flex justify-center -my-1">
              <button
                onClick={() => {
                  startTransition(async () => {
                    try {
                      const res = await swapTeamSlotsAction(data.currentLeague.id, slot, nextSlot);
                      if (res && "error" in res) { toast.error(res.error); return; }
                      toast.success(`Time ${slot} ↔ Time ${nextSlot} trocados!`);
                      refresh();
                    } catch (err) { toast.error(`Erro: ${String(err).slice(0, 100)}`); }
                  });
                }}
                disabled={pending}
                className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-[10px] text-slate-400 hover:text-yellow-300 hover:border-yellow-500/30 disabled:opacity-30 transition-colors"
              >
                ↕ Trocar Time {slot} ↔ {nextSlot}
              </button>
            </div>
          )}
          </React.Fragment>
        );
      })}

      <div className="text-[10px] text-slate-500">
        <p>Mascotes disponíveis: {data.availableMascots.length}</p>
        <p>Precisa de 18 mascotes diferentes para os 3 combates do dia.</p>
      </div>

      {swapErrorDialog}
    </div>
  );
}

// ── Resultados ─────────────────────────────────────────────────────────────

function buildMascotRecommendations(analysis: OpponentAnalysis, mascots: PageData["availableMascots"]) {
  const opponentPool = analysis.topMascots.filter((mascot) => mascot.pokemonId > 0);
  const totalOpponentUses = Math.max(1, opponentPool.reduce((sum, mascot) => sum + mascot.uses, 0));
  const scored = mascots.map((mascot) => {
    const types = mascotTypes(mascot);
    let offensive = 1;
    let incoming = 1;
    let bestTargetName = "";
    let bestTargetMultiplier = 0;
    if (opponentPool.length > 0) {
      offensive = opponentPool.reduce((sum, target) => {
        const multiplier = getTypeAdvantageMultiplier(types, mascotTypes(target));
        if (multiplier > bestTargetMultiplier) {
          bestTargetName = getPokemonName(target.pokemonId) || target.name;
          bestTargetMultiplier = multiplier;
        }
        return sum + multiplier * target.uses;
      }, 0) / totalOpponentUses;
      incoming = opponentPool.reduce((sum, target) => sum + getTypeAdvantageMultiplier(mascotTypes(target), types) * target.uses, 0) / totalOpponentUses;
    }
    const stats = Number(mascot.statForce ?? 0) + Number(mascot.statAgility ?? 0) + Number(mascot.statInstinct ?? 0) + Number(mascot.statVitality ?? 0) + Number(mascot.statCharisma ?? 0);
    const score = offensive * 55 - incoming * 28 + Math.min(100, Number(mascot.level ?? 1)) * 0.3 + stats * 0.025;
    const reasons: string[] = [];
    if (bestTargetName && bestTargetMultiplier > 1) reasons.push(`vantagem contra ${bestTargetName}`);
    if (incoming < 0.98) reasons.push("boa resistência ao padrão rival");
    if (offensive > 1.05) reasons.push("pressão ofensiva favorável");
    if (Number(mascot.level ?? 1) >= 75) reasons.push(`nível ${mascot.level}`);
    if (reasons.length === 0) reasons.push("bom equilíbrio de atributos e confronto");
    return { mascot, score, offensive, incoming, reasons: reasons.slice(0, 2), role: recommendCombatRole(mascot) };
  }).sort((a, b) => b.score - a.score);

  // Evita uma sugestão excessivamente repetitiva: no máximo 2 mascotes com o mesmo tipo primário.
  const selected: typeof scored = [];
  const primaryTypeCounts = new Map<string, number>();
  for (const entry of scored) {
    const primaryType = mascotTypes(entry.mascot)[0] ?? "normal";
    if ((primaryTypeCounts.get(primaryType) ?? 0) >= 2) continue;
    selected.push(entry);
    primaryTypeCounts.set(primaryType, (primaryTypeCounts.get(primaryType) ?? 0) + 1);
    if (selected.length === 6) break;
  }
  if (selected.length < 6) {
    for (const entry of scored) {
      if (!selected.includes(entry)) selected.push(entry);
      if (selected.length === 6) break;
    }
  }
  return selected;
}

export function OpponentAnalysisModal({ analysis, myMascots, showRecommendations = true, contextLabel = "Liga Semanal", onClose }: { analysis: OpponentAnalysis; myMascots: PageData["availableMascots"]; showRecommendations?: boolean; contextLabel?:string; onClose: () => void }) {
  const maxType = Math.max(1, ...analysis.typePreferences.map((entry) => entry.count));
  const maxRole = Math.max(1, ...analysis.rolePreferences.map((entry) => entry.count));
  const recommendations = buildMascotRecommendations(analysis, myMascots);
  const resultColor = { W: "bg-emerald-500 text-emerald-950", L: "bg-red-500 text-white", D: "bg-slate-500 text-white" } as const;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-3xl border border-cyan-400/25 bg-[#080d1c] shadow-2xl shadow-cyan-950/40" onClick={(event) => event.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-800 bg-[#080d1c]/95 p-5 backdrop-blur">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-cyan-400">{showRecommendations ? `Scouting do adversário · ${contextLabel}` : `Sua análise · ${contextLabel}`}</p>
            <h2 className="mt-1 text-xl font-black text-white"><TrainerBadge playerId={analysis.playerId} className="h-10 w-10" /> {analysis.playerName}</h2>
            <p className="text-xs text-slate-500">Histórico competitivo consolidado para apoiar o planejamento da equipe.</p>
          </div>
          <button onClick={onClose} className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-400 hover:text-white">Fechar ✕</button>
        </div>

        <div className="space-y-5 p-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ["Score geral", analysis.score, "text-yellow-300"], ["Combates", analysis.matches, "text-white"],
              ["Vitórias", analysis.wins, "text-emerald-400"], ["Derrotas", analysis.losses, "text-red-400"],
              ["Dano médio", analysis.averageDamage.toLocaleString(), "text-orange-300"],
            ].map(([label, value, color]) => <div key={String(label)} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3"><p className="text-[9px] uppercase tracking-wider text-slate-500">{label}</p><p className={`mt-1 text-xl font-black ${color}`}>{value}</p></div>)}
          </div>

          <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
            <div className="flex items-center gap-4 rounded-2xl border border-slate-800 bg-slate-900/55 p-4 lg:flex-col lg:justify-center">
              <div className="grid h-32 w-32 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(#22d3ee ${analysis.winRate}%, #172033 0)` }}>
                <div className="grid h-24 w-24 place-items-center rounded-full bg-[#0b1120] text-center"><div><p className="text-2xl font-black text-cyan-300">{analysis.winRate}%</p><p className="text-[9px] uppercase text-slate-500">vitórias</p></div></div>
              </div>
              <p className="text-xs text-slate-400"><span className="font-bold text-slate-200">{analysis.wins}V</span> · {analysis.draws}E · {analysis.losses}D</p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/55 p-4">
              <h3 className="text-xs font-bold text-slate-200">Top 6 mascotes mais utilizados</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {analysis.topMascots.map((mascot, index) => <div key={`${mascot.name}-${index}`} className="flex items-center gap-3 rounded-xl bg-slate-950/60 px-3 py-2">
                  <span className="w-4 text-xs font-black text-cyan-500">#{index + 1}</span>
                  {mascot.pokemonId > 0 && <img src={getStaticSpriteUrl(mascot.pokemonId)} alt="" className="h-9 w-9 object-contain" style={{ imageRendering: "pixelated" }} />}
                  <div className="min-w-0"><p className="truncate text-xs font-bold text-white">{getPokemonName(mascot.pokemonId) || mascot.name}</p><p className="text-[9px] text-slate-500">{mascot.name !== getPokemonName(mascot.pokemonId) ? `“${mascot.name}” · ` : ""}{mascot.uses} escalações</p></div>
                </div>)}
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {[["Preferência de tipos", analysis.typePreferences, maxType, "bg-cyan-400"], ["Posturas mais usadas", analysis.rolePreferences, maxRole, "bg-violet-400"]].map(([title, entries, max, bar]) => (
              <div key={String(title)} className="rounded-2xl border border-slate-800 bg-slate-900/55 p-4">
                <h3 className="text-xs font-bold text-slate-200">{String(title)}</h3>
                <div className="mt-3 space-y-2">{(entries as Array<{ name: string; count: number }>).map((entry) => <div key={entry.name}><div className="mb-1 flex justify-between text-[10px]"><span className="capitalize text-slate-300">{title === "Preferência de tipos" ? (SCOUTING_TYPE_LABELS[entry.name.toLowerCase()] ?? entry.name) : entry.name}</span><span className="text-slate-500">{entry.count}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.max(8, (entry.count / Number(max)) * 100)}%` }} /></div></div>)}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/55 p-4">
            <h3 className="text-xs font-bold text-slate-200">Últimos 5 jogos</h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-5">{analysis.recentMatches.map((match) => <div key={match.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3"><span className={`inline-grid h-6 w-6 place-items-center rounded-lg text-[10px] font-black ${resultColor[match.result]}`}>{match.result === "W" ? "V" : match.result === "L" ? "D" : "E"}</span><p className="mt-2 truncate text-[10px] font-semibold text-slate-200">vs {match.opponentName}</p><p className="text-[9px] text-slate-500">{match.weekKey} · {match.damage.toLocaleString()} dano</p></div>)}</div>
          </div>

          {showRecommendations && <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.04] p-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-400">Seu elenco contra este adversário</p><h3 className="mt-1 text-sm font-black text-white">6 mascotes recomendados</h3></div>
              <p className="text-[9px] text-slate-500">Sugestão por confronto de tipos, nível e atributos; não altera suas equipes.</p>
            </div>
            <div className="mt-3 rounded-xl border border-cyan-400/15 bg-cyan-400/[0.04] px-3 py-2 text-[9px] leading-relaxed text-slate-400">
              <p><span className="font-bold text-cyan-300">Como ler:</span> o <span className="font-semibold text-yellow-300">Índice</span> é uma pontuação comparativa para ordenar apenas os seus mascotes — não representa chance de vitória. Ele combina vantagem de tipos contra o histórico do rival, risco defensivo, nível e atributos.</p>
              <p className="mt-1"><span className="font-semibold text-cyan-300">Ataque</span> acima de 1,00× indica confronto ofensivo favorável. <span className="font-semibold text-emerald-300">Risco</span> abaixo de 1,00× indica que o mascote tende a resistir melhor aos tipos mais usados pelo adversário.</p>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recommendations.map(({ mascot, score, offensive, incoming, reasons, role }, index) => {
                const types = mascotTypes(mascot);
                return <div key={mascot.id} className="relative overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-950/70 p-3">
                  <span className="absolute right-2 top-2 text-2xl font-black text-slate-800">#{index + 1}</span>
                  <div className="flex items-center gap-3">
                    <img src={getStaticSpriteUrl(mascot.pokemonId)} alt="" className="h-12 w-12 object-contain" style={{ imageRendering: "pixelated" }} />
                    <div className="min-w-0"><p className="truncate text-xs font-bold text-white">{getPokemonName(mascot.pokemonId)}</p><p className="truncate text-[9px] text-slate-500">{mascot.nickname ? `“${mascot.nickname}” · ` : ""}Nv.{mascot.level} · {getCombatRoleLabel(role)}</p></div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">{types.map((type) => <span key={type} className="rounded-full bg-slate-800 px-2 py-0.5 text-[8px] font-semibold text-slate-300">{SCOUTING_TYPE_LABELS[type] ?? type}</span>)}</div>
                  <p className="mt-2 text-[9px] leading-relaxed text-emerald-200/80">{reasons.join(" · ")}</p>
                  <div className="mt-2 grid grid-cols-3 gap-1 text-center"><div className="rounded-lg bg-slate-900 p-1"><p className="text-[7px] text-slate-600">ÍNDICE</p><p className="text-[10px] font-bold text-yellow-300">{Math.round(score)}</p></div><div className="rounded-lg bg-slate-900 p-1"><p className="text-[7px] text-slate-600">ATAQUE</p><p className="text-[10px] font-bold text-cyan-300">{offensive.toFixed(2)}×</p></div><div className="rounded-lg bg-slate-900 p-1"><p className="text-[7px] text-slate-600">RISCO</p><p className={`text-[10px] font-bold ${incoming <= 1 ? "text-emerald-300" : "text-red-300"}`}>{incoming.toFixed(2)}×</p></div></div>
                </div>;
              })}
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
}

function ResultsTab({ data, replayStyle }: { data: PageData; replayStyle: "classic" | "modern" }) {
  const [replayPending, startReplay] = useTransition();
  const [replayMatch, setReplayMatch] = useState<any>(null);
  const [opponentAnalysis, setOpponentAnalysis] = useState<OpponentAnalysis | null>(null);
  const [analysisTargetId, setAnalysisTargetId] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<{ matchId: string; message: string } | null>(null);
  const [analysisPending, startAnalysis] = useTransition();

  // Preferência de esconder resultados (spoiler) + partidas já reveladas.
  const [hideResults, setHideResults] = useState(data.hideResults);
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set(data.revealedMatchIds));
  const [savingPref, startSavingPref] = useTransition();
  const [view, setView] = useState<"today" | "history">("today");

  const toggleHideResults = () => {
    const next = !hideResults;
    setHideResults(next); // otimista
    startSavingPref(async () => {
      const res = await setHideLeagueResultsAction(next);
      if (!res.ok) {
        setHideResults(!next); // reverte
        toast.error(res.error ?? "Não foi possível salvar a preferência.");
      }
    });
  };

  // Revela permanentemente o resultado de uma partida (clique ou ao assistir replay).
  const revealMatch = (matchId: string) => {
    setRevealed((current) => {
      if (current.has(matchId)) return current;
      const next = new Set(current);
      next.add(matchId);
      return next;
    });
    void revealLeagueMatchResultAction(matchId);
  };

  const openReplay = (match: any) => {
    startReplay(async () => {
      try {
        const { getWeeklyReplayAction } = await import("../replay-actions");
        const replay = await getWeeklyReplayAction(match.id);
        revealMatch(match.id);
        setReplayMatch({ ...match, ...replay });
      } catch { toast.error("Não foi possível carregar o replay. Tente novamente."); }
    });
  };

  // Um resultado está visível se a opção está desligada ou se a partida foi revelada.
  const isSpoiled = (matchId: string) => !hideResults || revealed.has(matchId);

  const loadOpponentAnalysis = (playerId: string, matchId: string) => {
    setAnalysisTargetId(playerId);
    setAnalysisError(null);
    startAnalysis(async () => {
      try {
        const response = await getWeeklyScoutingAnalysisAction(playerId, matchId);
        if ("error" in response) {
          const message = response.error ?? "Não foi possível carregar a análise.";
          toast.error(message);
          setAnalysisError({ matchId, message });
        } else {
          setOpponentAnalysis(response.analysis as OpponentAnalysis);
        }
      } catch {
        const message = "Não foi possível carregar a análise. Tente novamente.";
        toast.error(message);
        setAnalysisError({ matchId, message });
      } finally {
        setAnalysisTargetId(null);
      }
    });
  };

  if (data.todayMatches.length === 0) {
    return <div className="py-10 text-center text-sm text-slate-500">Matchups ainda não gerados. Admin pode gerar na aba Admin.</div>;
  }

  const renderMatch = (match: any) => {
            const odds = match.resultJson as any;
            const isScheduled = match.status === "SCHEDULED";
            const isResolved = match.status === "RESOLVED";
            const isWO = match.status === "WO";
            const isBye = match.status === "BYE";
            const hasResult = isResolved || isWO;
            const spoiled = isSpoiled(match.id);
            const showResult = hasResult && spoiled;
            const winnerIsA = match.winnerId === match.playerAId;
            const winnerIsB = match.winnerId === match.playerBId;
            const involvesMe = match.playerAId === data.player.id || match.playerBId === data.player.id;
            const opponentId = match.playerAId === data.player.id ? match.playerBId : match.playerBId === data.player.id ? match.playerAId : null;

            if (isBye) {
              return (
                <div key={match.id} className="rounded-xl border border-slate-700/50 bg-slate-900/40 px-4 py-2 text-[11px] text-slate-500">
                  <TrainerBadge playerId={match.playerAId} /> {match.playerAName} — <span className="text-slate-600">BYE (+3 pts)</span>
                </div>
              );
            }

            const woInfo = isWO ? (match.resultJson as any) : null;
            const woLoserId = woInfo?.loserId ?? match.loserId ?? null;
            const woLoserName = woLoserId === match.playerAId ? match.playerAName : woLoserId === match.playerBId ? (match.playerBName ?? "o jogador") : "o jogador";
            const woReasonText = (woInfo?.reason === "NO_MASCOTS" || woInfo?.availableMascots === 0)
              ? `Não há mascotes disponíveis para uso do jogador "${woLoserName}".`
              : `O jogador "${woLoserName}" não tinha 6 mascotes disponíveis${typeof woInfo?.availableMascots === "number" ? ` (tinha ${woInfo.availableMascots})` : ""}.`;

            return (
              <div key={match.id} className={`rounded-xl border p-3 space-y-1 ${
                involvesMe ? "ring-1 ring-[#FFCB05]/45 " : ""
              }${
                isScheduled ? "border-yellow-500/20 bg-yellow-500/5" :
                isWO && showResult ? "border-orange-500/25 bg-orange-500/5" :
                isResolved && showResult ? "border-green-500/20 bg-green-500/5" :
                "border-border bg-slate-900/60"
              }`}>
                <div className="flex items-center justify-between">
                  {isScheduled && <span className="text-[10px] font-semibold text-yellow-400">⏳ Agendado</span>}
                  {hasResult && !spoiled && <span className="text-[10px] font-semibold text-slate-500">🙈 Resultado oculto</span>}
                  {isResolved && showResult && <span className="text-[10px] font-semibold text-green-400">✓ Resolvido</span>}
                  {isWO && showResult && <span className="text-[10px] font-semibold text-orange-400">⚠ W/O (vitória sem combate)</span>}
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-center">
                  <div className={`text-right ${match.playerAId === data.player.id ? "text-[#FFCB05]" : showResult && winnerIsA ? "text-green-300" : "text-slate-200"}`}>
                    <p className="text-xs font-bold">{match.playerAName} <TrainerBadge playerId={match.playerAId} /></p>
                    {odds?.oddsA && isScheduled && <p className="text-[10px] text-yellow-400 font-semibold">{Number(odds.oddsA).toFixed(2)}×</p>}
                    {isResolved && showResult && <p className="text-[9px] text-slate-500">Dano: {match.playerADamageDealt} | Sobr: {match.playerASurvivors}</p>}
                  </div>

                  <span className="text-xs font-bold text-slate-500 px-2">vs</span>

                  <div className={`text-left ${match.playerBId === data.player.id ? "text-[#FFCB05]" : showResult && winnerIsB ? "text-green-300" : "text-slate-200"}`}>
                    <p className="text-xs font-bold"><TrainerBadge playerId={match.playerBId} /> {match.playerBName ?? "—"}</p>
                    {odds?.oddsB && isScheduled && <p className="text-[10px] text-yellow-400 font-semibold">{Number(odds.oddsB).toFixed(2)}×</p>}
                    {isResolved && showResult && <p className="text-[9px] text-slate-500">Dano: {match.playerBDamageDealt} | Sobr: {match.playerBSurvivors}</p>}
                  </div>
                </div>

                {isResolved && showResult && match.isDraw && <p className="text-[10px] text-center text-slate-400 font-semibold">Empate</p>}
                {isWO && showResult && (
                  <p className="rounded-lg border border-orange-500/20 bg-orange-500/5 px-2 py-1 text-[10px] text-orange-200">
                    <strong>Vitória por W/O.</strong> {woReasonText}
                  </p>
                )}

                {hasResult && !spoiled && (
                  <button
                    onClick={() => revealMatch(match.id)}
                    className="mt-1 w-full rounded-lg border border-slate-500/30 bg-slate-500/10 py-1 text-[10px] font-semibold text-slate-300 hover:bg-slate-500/20 transition-colors"
                  >
                    Revelar resultado
                  </button>
                )}

                {opponentId && involvesMe && (
                  <>
                    <button disabled={analysisPending && analysisTargetId === opponentId} onClick={() => loadOpponentAnalysis(opponentId, match.id)} className="mt-1 w-full rounded-lg border border-cyan-400/25 bg-cyan-400/5 py-1 text-[10px] font-semibold text-cyan-300 hover:bg-cyan-400/10 disabled:cursor-wait disabled:opacity-50 transition-colors">
                      {analysisPending && analysisTargetId === opponentId ? "Calculando análise..." : "Analisar adversário"}
                    </button>
                    {analysisError?.matchId === match.id && <p className="text-center text-[9px] text-red-300">{analysisError?.message}</p>}
                  </>
                )}
                {isResolved && match.hasReplay && (
                  <button
                    disabled={replayPending}
                    onClick={() => openReplay(match)}
                    className="mt-1 w-full rounded-lg border border-[#FFCB05]/20 bg-[#FFCB05]/5 py-1 text-[10px] font-semibold text-[#FFCB05] hover:bg-[#FFCB05]/10 transition-colors"
                  >
                    {hasResult && !spoiled ? "Assistir replay (revela o resultado)" : "Ver Replay"}
                  </button>
                )}
              </div>
            );
  };

  const renderSlotGroups = (dayMatches: any[]) => [1, 2, 3].map(slot => {
    const matches = dayMatches.filter((m: any) => m.battleSlot === slot);
    return (
      <div key={slot} className="space-y-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-yellow-300">Rodada {slot}</span>
          <span className="text-[10px] text-slate-500">{BATTLE_TIMES_BRT[slot - 1]} BRT</span>
        </div>
        {matches.length === 0 ? <p className="text-[11px] text-slate-600 pl-2">Sem confrontos nesta rodada.</p> : matches.map(renderMatch)}
      </div>
    );
  });

  const previousMatches: any[] = data.previousMatches ?? [];
  const previousByDay = new Map<string, any[]>();
  for (const m of previousMatches) { const arr = previousByDay.get(m.battleDate) ?? []; arr.push(m); previousByDay.set(m.battleDate, arr); }
  const previousDays = [...previousByDay.keys()].sort((a, b) => b.localeCompare(a));

  return (
    <div className="space-y-4">
      {replayMatch && replayMatch.replayJson && (
        <LeagueBattleReplayModal
          playerAName={replayMatch.playerAName}
          playerBName={replayMatch.playerBName ?? "???"}
          playerAId={replayMatch.playerAId}
          winnerId={replayMatch.winnerId}
          isDraw={replayMatch.isDraw}
          replay={replayMatch.replayJson as TurnLog[]}
          lineupA={replayMatch.replayLineupA ?? []}
          lineupB={replayMatch.replayLineupB ?? []}
          playerASurvivors={replayMatch.playerASurvivors}
          playerBSurvivors={replayMatch.playerBSurvivors}
          orderSabotage={data.orderSabotage}
          onFinish={() => setReplayMatch(null)}
          defaultStyle={replayStyle}
          arenaBg="https://fwxqywivezsixamietps.supabase.co/storage/v1/object/public/assets/arenas/liga-semanal-v1.webp"
          arenaTv={data.participants.slice(0, 3).map((p: any) => ({ name: p.playerName, points: p.points }))}
        />
      )}
      {opponentAnalysis && <OpponentAnalysisModal analysis={opponentAnalysis} myMascots={data.availableMascots} onClose={() => setOpponentAnalysis(null)} />}

      <h3 className="text-sm font-bold text-slate-200">Confrontos</h3>

      {/* Preferência de esconder resultados (spoiler) */}
      <div className="rounded-xl border border-border bg-slate-900/60 p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm">{hideResults ? "🙈" : "👁️"}</span>
            <span className="text-xs font-bold text-slate-100">Esconder resultados</span>
          </div>
          <button
            type="button"
            onClick={toggleHideResults}
            disabled={savingPref}
            role="switch"
            aria-checked={hideResults}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${hideResults ? "bg-[#FFCB05]" : "bg-slate-600"}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${hideResults ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>
        <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
          Com a opção ligada, os resultados (vencedor, dano e sobreviventes) ficam ocultos para você assistir aos replays sem spoiler.
          Assistir a um combate revela o resultado dele permanentemente. Você também pode revelar uma partida específica sem assistir, no botão ao lado de cada confronto.
          Desligar a opção revela todos os resultados na hora. A preferência fica salva na sua conta.
        </p>
      </div>

      <OrderSabotageBanner sabotage={data.orderSabotage} stepState={data.orderLeagueStepState} compact />

      {/* Sub-abas: hoje x dias anteriores (mesma semana, todos os jogadores) */}
      <div className="flex gap-1">
        {([["today", "Hoje"], ["history", "Dias anteriores"]] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setView(id)} className={`rounded-lg px-3 py-1 text-[11px] font-bold transition-colors ${view === id ? "bg-yellow-500/20 text-yellow-300" : "text-slate-400 hover:bg-slate-800"}`}>{label}</button>
        ))}
      </div>

      {view === "today"
        ? renderSlotGroups(data.todayMatches)
        : previousDays.length === 0
          ? <p className="text-xs text-slate-500">Ainda não há confrontos de dias anteriores nesta semana.</p>
          : previousDays.map((day) => (
              <div key={day} className="space-y-2">
                <h4 className="text-xs font-black uppercase tracking-wide text-yellow-300">{new Date(day + "T12:00:00").toLocaleDateString("pt-BR")}</h4>
                {renderSlotGroups(previousByDay.get(day) ?? [])}
              </div>
            ))}
    </div>
  );
}

// ── Colinha ────────────────────────────────────────────────────────────────

function ColinhaTab() {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-slate-900/60 p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-100">📋 Status</h3>
        <div className="space-y-1 text-[11px]">
          <p><span className="font-semibold text-red-400">Força</span> — aumenta dano e ajuda ações ofensivas</p>
          <p><span className="font-semibold text-blue-400">Agilidade</span> — melhora iniciativa, esquiva e ações rápidas</p>
          <p><span className="font-semibold text-pink-400">Carisma</span> — melhora suporte, encorajamento, blefes e efeitos sociais</p>
          <p><span className="font-semibold text-purple-400">Instinto</span> — melhora leitura, efeitos especiais, debuffs e oportunismo</p>
          <p><span className="font-semibold text-green-400">Vitalidade</span> — aumenta resistência, sobrevivência e defesa</p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-slate-900/60 p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-100">⚔️ Posturas de Combate</h3>
        <div className="space-y-2">
          {COMBAT_ROLE_OPTIONS.map(({ value, label, description }) => (
            <div key={value} className="rounded-lg bg-slate-800/50 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-yellow-300">{label}</p>
                <CombatRoleHelpButton role={value} mode="LEAGUE" className="h-5 w-5" />
              </div>
              <p className="text-[10px] text-slate-400">{description}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-slate-900/60 p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-100">📅 Regras da Liga</h3>
        <div className="space-y-1 text-[10px] text-slate-400">
          <p>• Liga roda de segunda a sexta, zerada toda semana</p>
          <p>• 3 combates por dia: 20:00, 20:10, 20:20 BRT</p>
          <p>• Cada combate é 6v6</p>
          <p>• Mascotes NÃO podem repetir no mesmo dia (precisa de até 18 diferentes)</p>
          <p>• Mascotes NÃO ficam bloqueados/feridos — modo isolado</p>
          <p>• Até 2 itens por combate</p>
          <p>• Vitória: 3pts | Empate: 1pt | Derrota: 0pts</p>
          <p>• Top 3 recebem Caixa Surpresa + Ovo de Evento</p>
          <p>• Participação válida ganha 1 Ovo de Evento</p>
          <p>• Restante da tabela ganha ZikaCoins proporcionais</p>
        </div>
      </div>
    </div>
  );
}

// ── Itens ──────────────────────────────────────────────────────────────────

function ItemsTab({ data, refresh }: { data: PageData; refresh: () => void }) {
  const [pending, startTransition] = useTransition();
  const [battleSlot, setBattleSlot] = useState(1);
  const [selectedItems, setSelectedItems] = useState<string[]>(() => data.selectedBattleItems.filter((item) => item.battleSlot === 1).map((item) => item.effectType));
  const positive = LEAGUE_ITEMS.filter(i => i.effectType === "POSITIVE");
  const negative = LEAGUE_ITEMS.filter(i => i.effectType === "NEGATIVE");
  const balance = data.player.walletBalance;

  const getOwned = (type: string) => data.leagueInventory.find(i => i.type === type)?.quantity ?? 0;

  const changeSlot = (slot: number) => {
    setBattleSlot(slot);
    setSelectedItems(data.selectedBattleItems.filter((item) => item.battleSlot === slot).map((item) => item.effectType));
  };

  const toggleSelected = (type: string) => {
    setSelectedItems((current) => current.includes(type) ? current.filter((item) => item !== type) : current.length < 2 ? [...current, type] : current);
  };

  const saveSelection = () => {
    if (!data.currentLeague) return;
    startTransition(async () => {
      const result = await selectBattleItemsAction(data.currentLeague.id, battleSlot, selectedItems);
      if ("error" in result) { toast.error(result.error); return; }
      toast.success(`Itens do combate ${battleSlot} reservados.`);
      refresh();
    });
  };

  const buy = (type: string) => {
    startTransition(async () => {
      try {
        const res = await buyLeagueItemAction(type);
        if (res && "error" in res) { toast.error(res.error); return; }
        toast.success("Item comprado!");
        refresh();
      } catch (err) { toast.error(`Erro: ${String(err).slice(0, 150)}`); }
    });
  };

  function ItemRow({ item }: { item: typeof LEAGUE_ITEMS[number] }) {
    const owned = getOwned(item.type);
    const canBuy = balance >= item.price;
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-slate-900/60 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-xs font-semibold text-slate-200">{item.name}</p>
            {owned > 0 && (
              <span className="rounded-full bg-green-500/20 px-1.5 py-px text-[9px] font-bold text-green-400">×{owned}</span>
            )}
          </div>
          <p className="text-[10px] text-slate-400">{item.description}</p>
        </div>
        <button
          onClick={() => buy(item.type)}
          disabled={pending || !canBuy}
          className="shrink-0 rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-3 py-1.5 text-xs font-bold text-yellow-300 hover:bg-yellow-500/20 disabled:opacity-40 transition-colors"
        >
          {item.price} ZC
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {data.currentLeague && (
        <div className="rounded-2xl border border-yellow-500/25 bg-yellow-500/5 p-4 space-y-3">
          <div>
            <p className="text-xs font-bold text-yellow-300">Preparar itens do combate</p>
            <p className="text-[10px] text-slate-400">Escolha ate 2. Eles ficam reservados agora e so sao consumidos quando o combate acontece.</p>
          </div>
          <div className="rounded-xl border border-border bg-slate-950/50 p-3">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">Seu inventário disponível</p>
            {data.leagueInventory.length === 0 ? (
              <p className="text-[10px] text-slate-500">Você ainda não possui itens da Liga. Compre na ZikaShop, negocie no Bazar ou encontre em drops.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {data.leagueInventory.map((entry) => {
                  const item = LEAGUE_ITEMS.find((candidate) => candidate.type === entry.type);
                  return <span key={entry.type} className="rounded-full border border-green-500/25 bg-green-500/10 px-2 py-1 text-[9px] text-green-200">{item?.name ?? entry.type} ×{entry.quantity}</span>;
                })}
              </div>
            )}
          </div>
          <div className="flex gap-2">
            {[1, 2, 3].map((slot) => <button key={slot} onClick={() => changeSlot(slot)} className={`flex-1 rounded-lg border px-2 py-1.5 text-[10px] ${battleSlot === slot ? "border-yellow-400 bg-yellow-400/15 text-yellow-200" : "border-border text-slate-400"}`}>Combate {slot}<br />{BATTLE_TIMES_BRT[slot - 1]}</button>)}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {LEAGUE_ITEMS.map((item) => {
              const owned = getOwned(item.type);
              const isSelected = selectedItems.includes(item.type);
              const available = owned + (isSelected ? 1 : 0);
              const canSelect = available > 0 && !isSelected && selectedItems.length < 2;
              return (
                <button key={item.type} onClick={() => { if (isSelected || canSelect) toggleSelected(item.type); }}
                  disabled={!isSelected && !canSelect}
                  className={`rounded-lg border p-2 text-left transition-colors ${
                    isSelected ? "border-yellow-400 bg-yellow-400/10" :
                    available > 0 ? "border-border bg-slate-900/60 hover:border-slate-600" :
                    "border-border/30 bg-slate-950/30 opacity-40"
                  }`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-slate-200">{item.name}</span>
                    {available > 0 ? (
                      <span className="rounded-full bg-green-500/20 px-1.5 py-px text-[8px] font-bold text-green-400">×{available}</span>
                    ) : (
                      <span className="text-[8px] text-slate-600">sem estoque</span>
                    )}
                  </div>
                  <p className="text-[8px] text-slate-500 mt-0.5">{item.effectType === "POSITIVE" ? "✨" : "💀"} {item.description.slice(0, 60)}...</p>
                  {isSelected && <p className="text-[8px] text-yellow-300 mt-0.5 font-semibold">✓ Selecionado para este combate</p>}
                </button>
              );
            })}
          </div>
          <button onClick={saveSelection} disabled={pending} className="w-full rounded-lg bg-yellow-400 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-40">Salvar itens ({selectedItems.length}/2)</button>
        </div>
      )}
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-400">Itens consumíveis por combate (até 2 por combate).</p>
        <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-bold text-yellow-300">
          💰 {balance.toLocaleString()} ZC
        </span>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-bold text-green-300">✨ Itens Positivos (próprio time)</h3>
        {positive.map(item => <ItemRow key={item.type} item={item} />)}
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-bold text-red-300">💀 Itens Negativos (adversário)</h3>
        {negative.map(item => <ItemRow key={item.type} item={item} />)}
      </div>
    </div>
  );
}

// ── Admin ──────────────────────────────────────────────────────────────────

function AdminTab({ data, refresh }: { data: PageData; refresh: () => void }) {
  const [pending, startTransition] = useTransition();
  const [modId, setModId] = useState(WEEKLY_MODIFIERS[0].id);

  const [lastResult, setLastResult] = useState<string | null>(null);
  const [resimSlots, setResimSlots] = useState<Set<number>>(new Set());

  const createLeague = () => {
    setLastResult("Processando...");
    startTransition(async () => {
      try {
        const res = await startWeeklyLeagueNowAction();
        if (res && "error" in res) {
          setLastResult(`Erro: ${res.error}`);
          toast.error(res.error);
          return;
        }
        const msg = `Liga sincronizada com ${(res as any).participants ?? 0} jogadores!`;
        setLastResult(msg);
        toast.success(msg);
        refresh();
      } catch (err) {
        const msg = `Exceção: ${String(err).slice(0, 200)}`;
        setLastResult(msg);
        toast.error(msg);
      }
    });
  };

  const setMod = () => {
    if (!data.currentLeague) { toast.error("Crie uma liga primeiro"); return; }
    startTransition(async () => {
      try {
        const res = await setModifierAction(data.currentLeague.id, modId);
        if (res && "error" in res) { toast.error(res.error); return; }
        toast.success("Modificador definido!");
        refresh();
      } catch (err) { toast.error(`Exceção: ${String(err).slice(0, 150)}`); }
    });
  };

  const simRound = (slot: number) => {
    if (!data.currentLeague) { toast.error("Crie uma liga primeiro"); return; }
    startTransition(async () => {
      try {
        const res = await simulateRoundAction(data.currentLeague.id, slot);
        if (res && "error" in res) { toast.error(res.error); return; }
        toast.success(`Rodada slot ${slot} simulada!`);
        refresh();
      } catch (err) { toast.error(`Exceção: ${String(err).slice(0, 150)}`); }
    });
  };

  const seedItems = () => {
    startTransition(async () => {
      try {
        const res = await seedLeagueItemsAction();
        if (res && "error" in res) { toast.error(res.error); return; }
        toast.success(`${(res as any).created ?? 0} itens criados!`);
      } catch (err) { toast.error(`Exceção: ${String(err).slice(0, 150)}`); }
    });
  };

  const finalizeLeague = () => {
    if (!data.currentLeague || !confirm("Encerrar a liga e distribuir todas as recompensas agora?")) return;
    startTransition(async () => {
      try {
        const res = await finalizeLeagueAction(data.currentLeague.id);
        if ("error" in res) { toast.error(res.error); return; }
        toast.success(`Liga encerrada. ${(res as any).granted} jogadores premiados.`);
        refresh();
      } catch (err) { toast.error(`Exceção: ${String(err).slice(0, 150)}`); }
    });
  };

  const cancelLeague = () => {
    if (!data.currentLeague || !confirm("Cancelar a liga atual? Todos os dados (partidas, times, itens) serão removidos. A liga ficará com status CANCELLED.")) return;
    startTransition(async () => {
      try {
        const res = await cancelLeagueAction(data.currentLeague.id);
        if (res && "error" in res) { toast.error(res.error); return; }
        toast.success("Liga cancelada.");
        refresh();
      } catch (err) { toast.error(`Exceção: ${String(err).slice(0, 150)}`); }
    });
  };

  const genMatchups = (force = false) => {
    if (!data.currentLeague) { toast.error("Crie uma liga primeiro"); return; }
    if (force && !confirm("Refazer a chave do dia? Matchups atuais serão deletados e BYEs revertidos.")) return;
    startTransition(async () => {
      try {
        const res = await generateDailyMatchupsAction(data.currentLeague.id, force);
        if (res && "error" in res) { toast.error(res.error); return; }
        toast.success(`${(res as any).matchups ?? 0} confrontos gerados para hoje!`);
        refresh();
      } catch (err) { toast.error(`Exceção: ${String(err).slice(0, 150)}`); }
    });
  };

  const purgeAdmins = () => {
    if (!data.currentLeague) return;
    startTransition(async () => {
      try {
        const res = await purgeAdminsFromLeagueAction(data.currentLeague.id);
        if (res && "error" in res) { toast.error(res.error); return; }
        toast.success(`${(res as any).removed ?? 0} admin(s) removido(s) do torneio.`);
        refresh();
      } catch (err) { toast.error(`Exceção: ${String(err).slice(0, 150)}`); }
    });
  };

  const deleteLeague = () => {
    if (!data.currentLeague || !confirm("EXCLUIR completamente a liga? Isso remove TUDO (liga, participantes, partidas, times). Essa ação não pode ser desfeita.")) return;
    startTransition(async () => {
      try {
        const res = await deleteLeagueAction(data.currentLeague.id);
        if (res && "error" in res) { toast.error(res.error); return; }
        toast.success("Liga excluída completamente.");
        refresh();
      } catch (err) { toast.error(`Exceção: ${String(err).slice(0, 150)}`); }
    });
  };

  return (
    <div className="space-y-6">
      {data.currentLeague && (
        <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/5 p-4 space-y-3">
          <p className="text-xs font-bold text-yellow-300">Encerramento e premios</p>
          <p className="text-[10px] text-slate-400">Fecha a semana uma unica vez, define a classificacao e envia ovos, caixas e ZikaCoins. Participantes sem combate valido nao recebem premio.</p>
          <button onClick={finalizeLeague} disabled={pending || data.currentLeague.status === "FINISHED"} className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-2 text-xs font-bold text-yellow-300 disabled:opacity-40">
            Encerrar e distribuir recompensas
          </button>
        </div>
      )}

      {/* Purge admins */}
      {data.currentLeague && (
        <div className="rounded-xl border border-orange-500/20 bg-orange-500/5 p-4 space-y-3">
          <p className="text-xs font-bold text-orange-300">Remover Admins do Torneio</p>
          <p className="text-[10px] text-slate-400">Remove todas as contas admin do chaveamento, partidas e ranking da liga atual.</p>
          <button onClick={purgeAdmins} disabled={pending} className="rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-2 text-xs font-bold text-orange-300 hover:bg-orange-500/20 disabled:opacity-40 transition-colors">
            Remover Admins
          </button>
        </div>
      )}

      {/* Full league reset */}
      {data.currentLeague && (
        <div className="rounded-xl border border-red-600/30 bg-red-600/5 p-4 space-y-3">
          <p className="text-xs font-bold text-red-300">⚡ Zerar Tabela e Resimular Tudo</p>
          <p className="text-[10px] text-slate-400">Zera TODOS os pontos/vitórias/derrotas, remove inativos, gera nova chave diversificada e simula os 3 rounds com as equipes registradas.</p>
          <button
            onClick={() => {
              if (!confirm("ATENÇÃO: Isso vai zerar TODA a tabela e resimular os 3 rounds do zero. Continuar?")) return;
              startTransition(async () => {
                try {
                  const res = await fullLeagueResetAction(data.currentLeague.id);
                  if (res && "error" in res) { toast.error(res.error); return; }
                  toast.success(`Reset completo! ${(res as any).matchups ?? 0} confrontos, 3 rounds simulados.`);
                  refresh();
                } catch (err) { toast.error(`Erro: ${String(err).slice(0, 150)}`); }
              });
            }}
            disabled={pending}
            className="rounded-xl border border-red-600/30 bg-red-600/10 px-4 py-2 text-xs font-bold text-red-300 hover:bg-red-600/20 disabled:opacity-40 transition-colors"
          >
            {pending ? "Processando..." : "Zerar e Resimular Tudo"}
          </button>
        </div>
      )}

      {/* Purge inactive players */}
      {data.currentLeague && (
        <div className="rounded-xl border border-orange-500/20 bg-orange-500/5 p-4 space-y-3">
          <p className="text-xs font-bold text-orange-300">Limpar Jogadores Inativos</p>
          <p className="text-[10px] text-slate-400">Remove jogadores deletados, suspensos ou inativos da liga atual (partidas, times, stats).</p>
          <button
            onClick={() => {
              startTransition(async () => {
                try {
                  const res = await purgeInactivePlayersAction(data.currentLeague.id);
                  if (res && "error" in res) { toast.error(res.error); return; }
                  toast.success(`${(res as any).removed ?? 0} jogador(es) inativo(s) removido(s).`);
                  refresh();
                } catch (err) { toast.error(`Erro: ${String(err).slice(0, 150)}`); }
              });
            }}
            disabled={pending}
            className="rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-2 text-xs font-bold text-orange-300 hover:bg-orange-500/20 disabled:opacity-40 transition-colors"
          >
            Limpar Jogadores Inativos
          </button>
        </div>
      )}

      {/* Reset and re-simulate slots */}
      {data.currentLeague && (
        <div className="rounded-xl border border-pink-500/20 bg-pink-500/5 p-4 space-y-3">
          <p className="text-xs font-bold text-pink-300">Resetar e Resimular Rodadas</p>
          <p className="text-[10px] text-slate-400">Reverte stats, deleta partidas dos slots selecionados e re-simula os combates.</p>
          <div className="flex gap-2">
            {[1, 2, 3].map(slot => (
              <label key={slot} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resimSlots.has(slot)}
                  onChange={() => setResimSlots(prev => {
                    const next = new Set(prev);
                    if (next.has(slot)) next.delete(slot);
                    else next.add(slot);
                    return next;
                  })}
                  className="rounded border-slate-600"
                />
                <span className="text-[10px] text-slate-300">Slot {slot} ({BATTLE_TIMES_BRT[slot - 1]})</span>
              </label>
            ))}
          </div>
          <button
            onClick={() => {
              if (resimSlots.size === 0) { toast.error("Selecione pelo menos 1 slot."); return; }
              if (!confirm(`Resetar e resimular slots ${[...resimSlots].join(", ")}? Stats serao revertidos e novos combates simulados.`)) return;
              startTransition(async () => {
                try {
                  const res = await resetAndResimulateAction(data.currentLeague.id, [...resimSlots]);
                  if (res && "error" in res) { toast.error(res.error); return; }
                  toast.success("Slots resimulados com sucesso!");
                  setResimSlots(new Set());
                  refresh();
                } catch (err) { toast.error(`Erro: ${String(err).slice(0, 150)}`); }
              });
            }}
            disabled={pending || resimSlots.size === 0}
            className="rounded-xl border border-pink-500/30 bg-pink-500/10 px-4 py-2 text-xs font-bold text-pink-300 hover:bg-pink-500/20 disabled:opacity-40 transition-colors"
          >
            Resetar e Resimular ({resimSlots.size} slot{resimSlots.size !== 1 ? "s" : ""})
          </button>
        </div>
      )}

      {/* Cancel / Delete league */}
      {data.currentLeague && data.currentLeague.status !== "FINISHED" && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 space-y-3">
          <p className="text-xs font-bold text-red-300">Cancelar / Excluir Liga</p>
          <p className="text-[10px] text-slate-400">Cancelar mantém o registro mas remove dados. Excluir apaga tudo permanentemente.</p>
          <div className="flex gap-2">
            <button onClick={cancelLeague} disabled={pending} className="flex-1 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-bold text-red-300 hover:bg-red-500/20 disabled:opacity-40 transition-colors">
              Cancelar Liga
            </button>
            <button onClick={deleteLeague} disabled={pending} className="flex-1 rounded-xl border border-red-700/30 bg-red-700/10 px-4 py-2 text-xs font-bold text-red-400 hover:bg-red-700/20 disabled:opacity-40 transition-colors">
              Excluir Completamente
            </button>
          </div>
        </div>
      )}
      {/* Toggle bets */}
      {data.currentLeague && (() => {
        const betsOn = (data.currentLeague.modifierJson as any)?.betsEnabled !== false;
        return (
          <div className="rounded-xl border border-slate-600/30 bg-slate-800/30 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-slate-200">Apostas da Liga no ZikaBet</p>
              <p className="text-[10px] text-slate-500">{betsOn ? "Jogadores podem apostar nos combates da liga." : "Apostas desabilitadas. Combates não aparecem no ZikaBet."}</p>
            </div>
            <button
              onClick={() => {
                startTransition(async () => {
                  try {
                    const res = await toggleLeagueBetsAction(data.currentLeague.id, !betsOn);
                    if (res && "error" in res) { toast.error(res.error); return; }
                    toast.success(betsOn ? "Apostas desabilitadas. Todas as apostas abertas foram reembolsadas." : "Apostas habilitadas!");
                    refresh();
                  } catch (err) { toast.error(`Erro: ${String(err).slice(0, 100)}`); }
                });
              }}
              disabled={pending}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-40 ${betsOn ? "bg-green-500" : "bg-slate-600"}`}
            >
              <span className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${betsOn ? "translate-x-6" : "translate-x-1"}`} />
            </button>
          </div>
        );
      })()}

      {/* Create league */}
      <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 space-y-3">
        <p className="text-xs font-bold text-blue-300">Contingência do cron</p>
        <p className="text-[10px] text-slate-400">Cria ou completa a semana, inscreve todos os jogadores ativos, sorteia o modificador do dia e ativa a Liga.</p>
        <button onClick={createLeague} disabled={pending || data.currentLeague?.status === "FINISHED"} className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-2 text-xs font-bold text-blue-300 hover:bg-blue-500/20 disabled:opacity-40 transition-colors">
          {pending ? "Processando..." : data.currentLeague ? "Sincronizar Liga Automática Agora" : "Iniciar Liga Automática Agora"}
        </button>
        {lastResult && (
          <p className={`text-[10px] mt-1 ${lastResult.startsWith("Erro") || lastResult.startsWith("Exceção") ? "text-red-400" : "text-green-400"}`}>
            {lastResult}
          </p>
        )}
      </div>

      {/* Set modifier */}
      <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-4 space-y-3">
        <p className="text-xs font-bold text-purple-300">Definir Modificador Semanal</p>
        <select value={modId} onChange={(e) => setModId(e.target.value)} className="w-full rounded-lg border border-border bg-slate-800 px-3 py-2 text-xs text-slate-200">
          {WEEKLY_MODIFIERS.map(m => (
            <option key={m.id} value={m.id}>{m.name} — {m.description.slice(0, 60)}...</option>
          ))}
        </select>
        <button onClick={setMod} disabled={pending} className="rounded-xl border border-purple-500/30 bg-purple-500/10 px-4 py-2 text-xs font-bold text-purple-300 hover:bg-purple-500/20 disabled:opacity-40 transition-colors">
          Definir Modificador
        </button>
      </div>

      {/* Generate matchups */}
      <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-4 space-y-3">
        <p className="text-xs font-bold text-cyan-300">Gerar Confrontos do Dia</p>
        <p className="text-[10px] text-slate-400">Gera os 3 rounds do dia com odds automáticas. Os jogadores poderão ver os confrontos antes dos combates.</p>
        <div className="flex gap-2">
          <button onClick={() => genMatchups(false)} disabled={pending} className="flex-1 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-40 transition-colors">
            Gerar Matchups + Odds
          </button>
          <button onClick={() => genMatchups(true)} disabled={pending} className="rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-2 text-xs font-bold text-orange-300 hover:bg-orange-500/20 disabled:opacity-40 transition-colors">
            Refazer Chave
          </button>
        </div>
      </div>

      {/* Regenerate replays only */}
      {data.currentLeague && (
        <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-4 space-y-3">
          <p className="text-xs font-bold text-indigo-300">Regenerar Replays</p>
          <p className="text-[10px] text-slate-400">Resimula os combates de hoje apenas para atualizar as animações de replay. Ranking e resultados não são alterados.</p>
          <button
            onClick={() => {
              startTransition(async () => {
                try {
                  const res = await regenerateReplaysAction(data.currentLeague.id);
                  if (res && "error" in res) { toast.error(res.error); return; }
                  toast.success(`${(res as any).updated ?? 0} replay(s) regenerado(s)!`);
                  refresh();
                } catch (err) { toast.error(`Erro: ${String(err).slice(0, 150)}`); }
              });
            }}
            disabled={pending}
            className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2 text-xs font-bold text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-40 transition-colors"
          >
            {pending ? "Regenerando..." : "Regenerar Replays (sem alterar ranking)"}
          </button>
        </div>
      )}

      {/* Simulate round */}
      <div className="rounded-xl border border-green-500/20 bg-green-500/5 p-4 space-y-3">
        <p className="text-xs font-bold text-green-300">Simular Rodada</p>
        <p className="text-[10px] text-slate-400">Roda uma rodada de combates para o slot selecionado. Todos os participantes jogam.</p>
        <div className="flex gap-2">
          {[1, 2, 3].map(slot => (
            <button key={slot} onClick={() => simRound(slot)} disabled={pending} className="flex-1 rounded-xl border border-green-500/30 bg-green-500/10 py-2 text-xs font-bold text-green-300 hover:bg-green-500/20 disabled:opacity-40 transition-colors">
              Slot {slot} ({BATTLE_TIMES_BRT[slot - 1]})
            </button>
          ))}
        </div>
      </div>

      {/* Seed items */}
      <div className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 p-4 space-y-3">
        <p className="text-xs font-bold text-yellow-300">Seed — Itens da Liga (desabilitados)</p>
        <button onClick={seedItems} disabled={pending} className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-2 text-xs font-bold text-yellow-300 hover:bg-yellow-500/20 disabled:opacity-40 transition-colors">
          Criar Itens
        </button>
      </div>

      {/* Modifiers catalog */}
      <div className="rounded-xl border border-slate-700/50 bg-slate-900/40 p-4 space-y-2">
        <p className="text-xs font-bold text-slate-300">Catálogo de Modificadores ({WEEKLY_MODIFIERS.length})</p>
        <div className="space-y-1 max-h-48 overflow-y-auto">
          {WEEKLY_MODIFIERS.map(m => (
            <div key={m.id} className="text-[10px]">
              <span className="font-semibold text-slate-300">{m.name}</span>
              <span className="ml-1 text-slate-500">— {m.description}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
