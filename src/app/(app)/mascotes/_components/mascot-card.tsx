"use client";

import { MascotAbilityPanel } from "./mascot-ability-panel";
import { criticalChance } from "@/lib/critical";
import Link from "next/link";
import { useState, useTransition, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Heart, Swords, Utensils, Candy, Edit2, Check, X, MapPin, Info, Star, ChevronLeft, ChevronRight, Lock, Unlock } from "lucide-react";
import { SweetKindMenu } from "./sweet-kind-menu";
import {
  getSpriteUrl, getStaticSpriteUrl, getPokemonName, getPokemonTypes, expToNextLevel as expToNext,
  MOOD_EMOJI, MOOD_LABEL, PERSONALITY_LABEL, shortMascotCode,
  getHungerStatus, getHappinessStatus, getChallengeStatus,
  HUNGER_LABEL, HAPPINESS_LABEL, CHALLENGE_LABEL,
  HUNGER_COLOR, HAPPINESS_COLOR, CHALLENGE_COLOR,
} from "@/lib/mascot-data";
import { getMascotImageRendering, getPreferredSpriteUrl, type PlayerSpritePreferences } from "@/lib/sprite-preferences";
import { mascotOriginIcon } from "@/lib/mascot-origin-icons";
import { getHatchedEggLabel } from "@/lib/egg-origin";
import { shouldShowExpeditionCancellation, shouldShowExpeditionStatus } from "@/lib/mascot-expedition-visibility";
import {
  interactAction, equipMascotAction, unequipMascotAction,
  renameMascotAction, startExpeditionAction, claimExpeditionAction,
  skipExpeditionAction, cancelExpeditionAction, addExpAdminAction,
  adminBattleMascotsAction, adminFormFriendshipAction,
  adminTriggerSocialEventsAction,
  healMascotSusAction,
  toggleFavoriteMascotAction,
  toggleEvolutionLockAction,
  toggleExpLockAction,
  toggleMascotOperationsLockAction,
  removeXpShareAction,
  activateMascotTrainingJourneyAction,
  cancelMascotTrainingJourneyAction,
} from "../actions";
import { EXPEDITION_DURATIONS, TRAINING_EXP_MULT, EXP_REWARDS, expeditionPersonalityExpMult, getExpeditionAgilityReduction, getExpeditionOdds, getExpeditionEggRarityChances, getShinySprite, EVOLUTION_MAP, getPokemonName as getEvoName } from "@/lib/mascot-data";
import type { ExpeditionDuration, ExpeditionMode } from "@/lib/mascot-data";
import { getMegaStoneByType } from "@/lib/mega-evolution";
import { MascotSpeechBubble } from "./mascot-speech-bubble";
import { PerformanceTagPicker } from "./performance-tag-picker";
import { PreferredRolePicker } from "./preferred-role-picker";
import { FavoriteReorderButtons } from "./favorite-reorder-buttons";
import { useTimerExpiry, formatRemaining } from "@/hooks/use-timer-expiry";
import { PERSONALITY_DESCRIPTION, getMascotRarity, RARITY_LABEL, RARITY_COLOR } from "@/lib/mascot-data";
import { TypeBadges } from "@/components/mascot/type-badges";
import { eventEggBonusForStat, type MascotStatKey } from "@/lib/event-egg-bonus";
import type { TrainingMilestoneInventoryItem } from "@/lib/training-milestone-inventory";
import { getTrainingMilestoneDisplay, getUnlockedTrainingStances } from "@/lib/training-journey-display";

interface Expedition { id: string; finishAt: Date; status: string; mode?: string }
interface MascotRelation {
  type: string;
  interactionCount: number;
  relationshipScore: number;
  specialBondType: string | null;
  mascotB: { id: string; pokemonId: number; nickname: string | null; ownerName: string; ownerId: string };
}

interface MascotEvent { id: string; emoji: string; description: string; createdAt: Date }

interface MascotData {
  id: string;
  pokemonId: number;
  nickname: string | null;
  speciesNameOverride?: string | null;
  primaryTypeOverride?: string | null;
  secondaryTypeOverride?: string | null;
  staticSpriteUrlOverride?: string | null;
  animatedSpriteUrlOverride?: string | null;
  level: number;
  exp: number;
  happiness: number;
  mood: string;
  personality: string;
  isEquipped: boolean;
  isFavorite: boolean;
  statForce: number;
  statAgility: number;
  statCharisma: number;
  statInstinct: number;
  statVitality: number;
  battleWins: number;
  battleLosses: number;
  arenaState: string;
  bazarListed: boolean;
  injuredAt: Date | null;
  restingUntil: Date | null;
  hatchedAt: Date;
  hatchedFromEggType?: string | null;
  hatchedFromEggOrigin?: string | null;
  labStars?: number;
  megaStoneName?: string | null;
  hiddenAbilityUnlocked?: boolean;
  abilityChoice?: string | null;
  abilityTypeChoice?: string | null;
  pokedexLink?: { url: string | null; note: string | null } | null;
  lastInteractedAt: Date | null;
  lastPlayedAt?: Date | null;  // presente após migração SQL
  lastPettedAt?: Date | null;  // presente após migração SQL
  lastFedAt: Date | null;
  diseasedAt?: Date | null;
  socialCooldownUntil: Date | null;
  evolutionLocked: boolean;
  expLocked: boolean;
  operationsLocked: boolean;
  primordialBoundPlayerId?: string | null;
  isShiny: boolean;
  season?: number;
  ivRating?: string | null;
  ivScore?: number | null;
  performanceTag?: string | null;
  preferredCombatRole?: string | null;
  eventBonusStat?: string | null;
  eventBonusValue?: number | null;
  unlockedStances?: string[];
  trainingJourney?: { id: string; stanceKey: string; startedAt: Date; milestones: Array<{ milestoneKey: string; target: number; value: number; details: unknown }> } | null;
  activeBuffs: { type: string; expiresAt: Date }[];
  relations?: MascotRelation[];
  expeditions: Expedition[];
  refugeRoutine?: { locationType: string } | null;
  events: MascotEvent[];
  hasFood: boolean;
  hasSweet: boolean;
  hasRareSweet?: boolean;
  // Admin: lista de outros mascotes para debug
  otherMascots?: { id: string; name: string }[];
}

interface Props {
  mascot: MascotData;
  isAdmin?: boolean;
  compactView?: boolean;
  onRefresh?: () => void;
  spritePreferences?: PlayerSpritePreferences | null;
  /** % de bônus de EXP de evento ativo por modo, para a prévia bater com o recebido. */
  eventExpBonusPct?: Partial<Record<ExpeditionMode, number>>;
  trainingMilestoneItems?: TrainingMilestoneInventoryItem[];
}

const IV_RATING_STYLE: Record<string, string> = {
  SSS: "text-fuchsia-300 border-fuchsia-400/50 bg-fuchsia-500/15",
  SS:  "text-purple-300 border-purple-400/50 bg-purple-500/15",
  S:   "text-amber-300 border-amber-400/50 bg-amber-500/15",
  A:   "text-emerald-300 border-emerald-400/50 bg-emerald-500/15",
  B:   "text-sky-300 border-sky-400/50 bg-sky-500/15",
  C:   "text-slate-300 border-slate-400/40 bg-slate-500/15",
  D:   "text-orange-300 border-orange-400/40 bg-orange-500/10",
  E:   "text-red-300 border-red-400/40 bg-red-500/10",
};


// Map de módulo — persiste mesmo que o componente remonte (ex: router.refresh em Next.js App Router)
const _playedAt = new Map<string, number>(); // mascotId → timestamp ms
const _pettedAt = new Map<string, number>();

const LS_PLAY_PREFIX = "playCd_";
const LS_PET_PREFIX = "petCd_";
function lsPlayGet(mascotId: string): number {
  try { return parseInt(localStorage.getItem(LS_PLAY_PREFIX + mascotId) ?? "0", 10) || 0; } catch { return 0; }
}
function lsPlaySet(mascotId: string, ts: number) {
  try { localStorage.setItem(LS_PLAY_PREFIX + mascotId, String(ts)); } catch { /* ignorado */ }
}
/** Lê o timestamp de carinho do localStorage (sobrevive a page refresh) */
function lsPetGet(mascotId: string): number {
  try { return parseInt(localStorage.getItem(LS_PET_PREFIX + mascotId) ?? "0", 10) || 0; } catch { return 0; }
}
/** Grava o timestamp de carinho no localStorage */
function lsPetSet(mascotId: string, ts: number) {
  try { localStorage.setItem(LS_PET_PREFIX + mascotId, String(ts)); } catch { /* ignorado */ }
}

const PLAY_CD_MS = 45 * 60 * 1000;
const PET_CD_MS  = 25 * 60 * 1000;

/** Marca que o mascote acabou de brincar */
export function markPlayed(mascotId: string) {
  const now = Date.now();
  _playedAt.set(mascotId, now);
  lsPlaySet(mascotId, now);
}
export function clearPlayed(mascotId: string) {
  _playedAt.delete(mascotId);
  try { localStorage.removeItem(LS_PLAY_PREFIX + mascotId); } catch { /* ignorado */ }
}
/** Marca que o mascote acabou de receber carinho (persiste no localStorage) */
export function markPetted(mascotId: string) {
  const now = Date.now();
  _pettedAt.set(mascotId, now);
  lsPetSet(mascotId, now);
}
export function clearPetted(mascotId: string) {
  _pettedAt.delete(mascotId);
  try { localStorage.removeItem(LS_PET_PREFIX + mascotId); } catch { /* ignorado */ }
}
/** Restaura os marcadores locais depois que o componente monta no navegador. */
export function hydrateInteractionCooldown(mascotId: string) {
  const playedAt = lsPlayGet(mascotId);
  const pettedAt = lsPetGet(mascotId);
  if (playedAt > (_playedAt.get(mascotId) ?? 0)) _playedAt.set(mascotId, playedAt);
  if (pettedAt > (_pettedAt.get(mascotId) ?? 0)) _pettedAt.set(mascotId, pettedAt);
}
/** Verifica se brincar está em cooldown agora */
export function isPlayOnCooldown(mascotId: string, nowMs: number): boolean {
  const t = _playedAt.get(mascotId) ?? 0;
  return t > 0 && t + PLAY_CD_MS > nowMs;
}
/** Verifica se carinho está em cooldown agora */
export function isPetOnCooldown(mascotId: string, nowMs: number): boolean {
  const t = _pettedAt.get(mascotId) ?? 0;
  return t > 0 && t + PET_CD_MS > nowMs;
}
/** Tempo restante de cooldown de brincar em ms */
export function playRemainingMs(mascotId: string, nowMs: number): number {
  const t = _playedAt.get(mascotId) ?? 0;
  return Math.max(0, t + PLAY_CD_MS - nowMs);
}
/** Tempo restante de cooldown de carinho em ms */
export function petRemainingMs(mascotId: string, nowMs: number): number {
  const t = _pettedAt.get(mascotId) ?? 0;
  return Math.max(0, t + PET_CD_MS - nowMs);
}

// Tooltip component
function Tip({ text, children, wide = false }: { text: string; children: React.ReactNode; wide?: boolean }) {
  // `wide`: para textos longos (ex.: descrição de personalidade), quebra linha e
  // limita a largura para não estourar/cortar no mobile.
  return (
    <div className="group relative">
      {children}
      <div className={`pointer-events-none absolute bottom-full left-1/2 z-50 mb-1.5 -translate-x-1/2 rounded-lg border border-border bg-slate-900 px-2.5 py-1.5 text-[10px] text-slate-300 opacity-0 shadow-xl transition-opacity group-hover:opacity-100 ${wide ? "w-[220px] max-w-[calc(100vw-1.5rem)] whitespace-normal break-words text-left leading-snug" : "whitespace-nowrap"}`}>
        {text}
        <div className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
      </div>
    </div>
  );
}

// Countdown de expedição (tempo restante, atualizado a cada segundo)
function ExpeditionCountdown({ finishAt }: { finishAt: Date }) {
  // Inicializa com 0 para evitar hydration mismatch (server vs client Date.now())
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    // Atualiza imediatamente após montar (evita hydration mismatch)
    setRemaining(Math.max(0, new Date(finishAt).getTime() - Date.now()));
    const iv = setInterval(() => {
      const r = Math.max(0, new Date(finishAt).getTime() - Date.now());
      setRemaining(r);
      if (r === 0) clearInterval(iv);
    }, 1000);
    return () => clearInterval(iv);
  }, [finishAt]);

  if (remaining === 0) return <span className="text-green-400 font-semibold">Pronto para coletar! 🎁</span>;
  const totalMin = Math.floor(remaining / 60000);
  const hours    = Math.floor(totalMin / 60);
  const mins     = totalMin % 60;
  const secs     = Math.floor((remaining % 60000) / 1000);
  return (
    <span>
      {hours > 0 ? `${hours}h ` : ""}{String(mins).padStart(2,"0")}m {String(secs).padStart(2,"0")}s
    </span>
  );
}

// Status pill
function StatusPill({ label, color, size = "normal" }: { label: string; color: string; size?: "sm" | "normal" }) {
  return (
    <span className={`font-semibold ${color} ${size === "sm" ? "text-[10px]" : "text-[11px]"}`}>{label}</span>
  );
}

function arenaStatus(mascot: MascotData) {
  const restingUntil = mascot.restingUntil ? new Date(mascot.restingUntil) : null;
  const restingActive = mascot.arenaState === "RESTING" && restingUntil && restingUntil > new Date();
  if (mascot.arenaState === "INJURED") {
    return {
      locked: true,
      tone: "border-red-500/30 bg-red-500/10 text-red-200",
      label: "Ferido - Atendimento SUS",
      detail: mascot.injuredAt ? `Ferido desde ${new Date(mascot.injuredAt).toLocaleString("pt-BR")}. Use Atendimento SUS para iniciar recuperacao.` : "Precisa de Atendimento SUS.",
    };
  }
  if (restingActive) {
    return {
      locked: true,
      tone: "border-blue-500/30 bg-blue-500/10 text-blue-200",
      label: "Recuperando",
      detail: `Volta ao banco apos ${restingUntil.toLocaleString("pt-BR")}.`,
    };
  }
  if (mascot.arenaState === "ARENA") {
    return {
      locked: true,
      tone: "border-[#FFCB05]/30 bg-[#FFCB05]/10 text-[#FFCB05]",
      label: "Na Arena Z",
      detail: "Retire a equipe da Arena Z para liberar interacoes e expedicoes.",
    };
  }
  if (mascot.arenaState === "RESTING") {
    return {
      locked: false,
      tone: "border-green-500/30 bg-green-500/10 text-green-200",
      label: "Repouso concluido",
      detail: "Mascote ja pode voltar para atividades.",
    };
  }
  // FREE + restingUntil no futuro = cooldown de re-entrada na arena
  if (mascot.arenaState === "FREE" && restingUntil && restingUntil > new Date()) {
    const remMin = Math.ceil((restingUntil.getTime() - Date.now()) / 60_000);
    return {
      locked: false,
      tone: "border-orange-500/30 bg-orange-500/10 text-orange-200",
      label: `⏳ Cooldown Arena (${remMin}min)`,
      detail: `Pode voltar à Arena em ${restingUntil.toLocaleString("pt-BR")}. Livre para todas as outras atividades.`,
    };
  }
  return null;
}

function refugeStatus(mascot: MascotData) {
  if (!mascot.refugeRoutine) return null;
  const location = ({ GARDEN: "Horta", TRAINING: "Campo de Treino", REST: "Descanso", YARD: "Pátio" } as Record<string, string>)[mascot.refugeRoutine.locationType] ?? "área pública";
  return {
    locked: true,
    tone: "border-fuchsia-400/30 bg-fuchsia-400/10 text-fuchsia-200",
    label: "No Refúgio",
    detail: `Está na ${location}. Retire-o da área pública para liberar outras atividades.`,
  };
}

export interface ExpeditionRewardDisplay {
  emoji: string;
  title: string;
  description: string;
  orderClue?: {
    clueText: string;
    relatedStepKey?: string | null;
  };
}
const BUFF_ITEM_DISPLAY: Record<string, { emoji: string; label: string }> = {
  EXP_BOOST:       { emoji: "⚡",    label: "Boost de EXP" },
  LUCK_BOOST:      { emoji: "🍀",   label: "Boost de Sorte" },
  STAT_BOOST:      { emoji: "💊",   label: "Proteína Zika" },
  LUCKY_EGG:       { emoji: "🥚✨", label: "Ovo da Sorte" },
  WEAKNESS_POLICY: { emoji: "🛡️",  label: "Política de Fraqueza" },
  PICNIC_BASKET:   { emoji: "🧺",   label: "Cesta de Piquenique" },
  XP_SHARE:        { emoji: "📡",   label: "Compartilhador de XP" },
  XP_SHARE_TEAM:   { emoji: "📡",   label: "Compartilhador Geral" },
};

const ORDER_CLUE_STEP_LABELS: Record<string, string> = {
  ZIKALOOT_FAKE_NUMBER: "Travessura: ZikaLoot roubada",
  BAZAR_SLOT_SIX_CLICKS: "Travessura: Bazar sabotado",
  LAB_SMOKE_TO_MACHINE: "Travessura: Laboratorio travado",
  MASCOT_LEAGUE_LAST_PLACE_THREE_CLICKS: "Travessura: Liga Semanal adulterada",
  MASCOTS_EQUIPPED_WHISPER: "Travessura: Mascotes atacados",
};

export function getOrderClueStepLabel(stepKey?: string | null) {
  if (!stepKey) return "Pista geral da investigacao";
  return ORDER_CLUE_STEP_LABELS[stepKey] ?? "Pista da investigacao";
}

export function rewardToDisplay(reward: { type: string; eggType?: string | null; foodType?: string; quantity?: number; amount?: number; exp?: number; expBonus?: number; gotEgg?: boolean; durationLabel?: string; shopItemType?: string; luckyEggPct?: number }): ExpeditionRewardDisplay {
  if (reward.type === "TRAINING") {
    const exp = reward.exp ?? 0;
    const dur = reward.durationLabel ?? "";
    // Ovo da Sorte: o bônus já está dentro de `exp` (multiplicativo); mostra quanto ele rendeu.
    const lucky = reward.luckyEggPct ?? 0;
    const luckyExtra = lucky > 0 ? exp - Math.round(exp / (1 + lucky / 100)) : 0;
    return {
      emoji: "🏋️",
      title: `Treinamento de ${dur} concluído!`,
      description: `+${exp.toLocaleString("pt-BR")} EXP recebido.${lucky > 0 ? ` 🍀 Ovo da Sorte: +${lucky}% de EXP (+${luckyExtra.toLocaleString("pt-BR")} EXP a mais).` : ""} Nenhum item — isso é esperado no modo Treinamento.`,
    };
  }
  if (reward.type === "VACATION") {
    const exp = reward.expBonus ?? 0;
    const eggLabel = reward.eggType === "RARE" ? "um Ovo Raro" : reward.eggType === "COMMON" ? "um Ovo Comum" : reward.gotEgg ? "um Ovo Comum" : null;
    return {
      emoji: "🏖️",
      title: "Férias concluídas!",
      description: `Seu mascote voltou revigorado com felicidade máxima e +${exp.toLocaleString("pt-BR")} EXP.${eggLabel ? ` Também trouxe ${eggLabel}.` : ""}`,
    };
  }
  if (reward.type === "EGG") {
    const label = reward.eggType === "RARE" ? "Raro" : reward.eggType === "SPECIAL" ? "Especial" : reward.eggType === "EVENT" ? "de Evento" : "Comum";
    return { emoji: "🥚", title: `Ovo ${label} encontrado!`, description: "Seu mascote voltou com um ovo misterioso." };
  }
  if (reward.type === "FOOD") {
    if (reward.foodType === "SWEET") return { emoji: "🍬", title: "Doce encontrado!", description: `${reward.quantity ?? 1}x Doce de Mascote` };
    return { emoji: "🍖", title: "Comida encontrada!", description: `${reward.quantity ?? 1}x Comida de Mascote` };
  }
  if (reward.type === "COINS") {
    return { emoji: "🪙", title: `${reward.amount} ZikaCoins encontrados!`, description: "Adicionados à sua carteira." };
  }
  if (reward.type === "BUFF_ITEM") {
    const info = (reward.shopItemType ? BUFF_ITEM_DISPLAY[reward.shopItemType] : null) ?? { emoji: "✨", label: "Item especial" };
    return { emoji: info.emoji, title: `${info.label} encontrado!`, description: "O item foi adicionado à sua caixa de presentes." };
  }
  if (reward.type === "MEGA_STONE") {
    const stone = reward.shopItemType ? getMegaStoneByType(reward.shopItemType) : null;
    const label = stone?.stoneName ?? "Pedra de Mega Evolução";
    const target = stone?.compatiblePokemonName ? ` para ${stone.compatiblePokemonName}` : "";
    return {
      emoji: "💎",
      title: `${label} encontrada!`,
      description: `Uma pedra de mega evolução raríssima${target} foi enviada para sua caixa de presentes.`,
    };
  }
  return { emoji: "😔", title: "Voltou de mãos vazias...", description: "Desta vez não encontrou nada." };
}

export const BUFF_DISPLAY: Record<string, { emoji: string; label: string; color: string; permanent?: boolean; areas?: string }> = {
  EXP_BOOST:       { emoji: "⚡",   label: "EXP +25%",       color: "border-yellow-500/40 bg-yellow-500/10 text-yellow-300", areas: "Expedição ✓ · Arena ✓ · Interações ✓ · Férias ✗" },
  LUCK_BOOST:      { emoji: "🍀",   label: "Sorte",           color: "border-green-500/40 bg-green-500/10 text-green-300" },
  STAT_BOOST:      { emoji: "💊",   label: "Proteína Zika",   color: "border-purple-500/40 bg-purple-500/10 text-purple-300", permanent: true },
  LUCKY_EGG:       { emoji: "🥚✨", label: "Ovo da Sorte",    color: "border-yellow-400/40 bg-yellow-400/10 text-yellow-200", areas: "Expedição ✓ · Arena ✗ · Interações ✗" },
  WEAKNESS_POLICY: { emoji: "🛡️",  label: "Escudo (proteção)", color: "border-blue-500/40 bg-blue-500/10 text-blue-300", permanent: true },
  PICNIC_BASKET:   { emoji: "🧺",   label: "Piquenique 3h", color: "border-orange-500/40 bg-orange-500/10 text-orange-300", areas: "Treino +25% EXP · Padrão +12% EXP/+1,5 ponto percentual de loot · Itens +3 pontos percentuais de loot" },
  PICNIC_SPEED:    { emoji: "⚡",   label: "Próxima exp. -30%", color: "border-orange-500/40 bg-orange-500/10 text-orange-300", permanent: true },
  XP_SHARE:        { emoji: "📡",   label: "Comp. XP",        color: "border-cyan-500/40 bg-cyan-500/10 text-cyan-300", permanent: true },
  XP_SHARE_TEAM:   { emoji: "📡",   label: "Comp. Geral",     color: "border-cyan-500/40 bg-cyan-500/10 text-cyan-300", permanent: true },
};

function getRelationTier(relation: MascotRelation) {
  const legacyScore = relation.type === "FRIEND"
    ? Math.min(94, 15 + Math.max(1, relation.interactionCount) * 5)
    : Math.max(-79, -15 - Math.max(1, relation.interactionCount) * 8);
  const score = typeof relation.relationshipScore === "number" && relation.relationshipScore !== 0
    ? relation.relationshipScore
    : legacyScore;
  if (score <= -80) return { score, label: "Nêmesis", emoji: "☠️" };
  if (score <= -60) return { score, label: "Rival Direto", emoji: "🔥" };
  if (score <= -35) return { score, label: "Rival Forte", emoji: "⚔️" };
  if (score <= -15) return { score, label: "Rival", emoji: "😤" };
  if (score <= 14) return { score, label: "Conhecido", emoji: "👀" };
  if (score <= 34) return { score, label: "Colega", emoji: "🤝" };
  if (score <= 59) return { score, label: "Amigo", emoji: "💚" };
  if (score <= 79) return { score, label: "Grande Amigo", emoji: "💛" };
  if (score <= 94) return { score, label: "Melhor Amigo", emoji: "🌟" };
  return { score, label: "Quase Irmãos", emoji: "✨" };
}

function getRelationGroup(relation: MascotRelation): "FRIEND" | "KNOWN" | "RIVAL" {
  const { score } = getRelationTier(relation);
  if (score >= 15) return "FRIEND";
  if (score <= -15) return "RIVAL";
  return "KNOWN";
}

function ActiveBuffBadge({ type, expiresAt }: { type: string; expiresAt: Date }) {
  const { remaining, expired } = useTimerExpiry(expiresAt);
  if (expired) return null;
  const info = BUFF_DISPLAY[type] ?? { emoji: "✨", label: type, color: "border-blue-500/40 bg-blue-500/10 text-blue-300" };
  const isPermanent = info.permanent || new Date(expiresAt).getFullYear() >= 2090;
  const h = Math.floor(remaining / 3_600_000);
  const m = Math.floor((remaining % 3_600_000) / 60_000);
  const s = Math.floor((remaining % 60_000) / 1_000);
  const timeStr = isPermanent
    ? "Permanente"
    : h > 0 ? `${h}h ${String(m).padStart(2,"0")}m` : m > 0 ? `${String(m).padStart(2,"0")}m ${String(s).padStart(2,"0")}s` : `${s}s`;
  return (
    <div className={`flex flex-col gap-0.5 rounded-xl border px-2 py-1 text-[10px] font-semibold ${info.color}`}>
      <span className="flex items-center gap-1">
        {info.emoji} {info.label} <span className="opacity-70">{timeStr}</span>
      </span>
      {info.areas && (
        <span className="text-[9px] opacity-60 font-normal">{info.areas}</span>
      )}
    </div>
  );
}

function XpShareBadge({ mascotId }: { mascotId: string }) {
  const [pending, startTransition] = useTransition();
  const handleRemove = () => {
    if (!confirm("Desequipar Compartilhador de XP? O item voltará ao seu inventário.")) return;
    startTransition(async () => {
      const res = await removeXpShareAction(mascotId);
      if (res.error) toast.error(res.error);
      else toast.success("Compartilhador de XP removido e devolvido ao inventário. 📡");
    });
  };
  return (
    <span className="flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
      📡 Comp. XP
      <button
        type="button"
        disabled={pending}
        onClick={handleRemove}
        title="Desequipar e devolver ao inventário"
        className="ml-0.5 rounded-full hover:text-red-300 disabled:opacity-40 transition-colors"
      >
        ✕
      </button>
    </span>
  );
}

export function MascotCard({ mascot, isAdmin = false, compactView = false, onRefresh, spritePreferences = null, eventExpBonusPct, trainingMilestoneItems = [] }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editingName, setEditingName] = useState(false);
  const currentDisplayName = mascot.nickname ?? mascot.speciesNameOverride ?? getPokemonName(mascot.pokemonId);
  const [nameInput, setNameInput] = useState(currentDisplayName);
  const [imgFailed, setImgFailed] = useState(false);
  const [hasFood, setHasFood] = useState(mascot.hasFood);
  const [hasSweet, setHasSweet] = useState(mascot.hasSweet);
  const [hasRareSweet, setHasRareSweet] = useState(Boolean(mascot.hasRareSweet));
  const [expeditionReward, setExpeditionReward] = useState<ExpeditionRewardDisplay | null>(null);
  const [expeditionRewardPendingRefresh, setExpeditionRewardPendingRefresh] = useState(false);
  const closeExpeditionReward = () => {
    setExpeditionReward(null);
    if (expeditionRewardPendingRefresh) {
      setExpeditionRewardPendingRefresh(false);
      onRefresh?.();
      router.refresh();
    }
  };
  const [expeditionDuration, setExpeditionDuration] = useState<ExpeditionDuration>("1h");
  const [expeditionMode, setExpeditionMode] = useState<ExpeditionMode>("STANDARD");
  const [showLootPreview, setShowLootPreview] = useState(false);
  const [expeditionStartError, setExpeditionStartError] = useState<string | null>(null);
  const [lootPreviewDuration, setLootPreviewDuration] = useState<ExpeditionDuration>("1h");
  const [showRelations, setShowRelations] = useState(false);
  const [evoPreview, setEvoPreview] = useState<number | null>(null);
  const [showPermanentItems, setShowPermanentItems] = useState(false);
  const [selectedTrainingMilestoneId, setSelectedTrainingMilestoneId] = useState("");
  const [cardTab, setCardTab] = useState<"ABILITIES" | "STANCES">("ABILITIES");
  const [trainingMilestonePage, setTrainingMilestonePage] = useState(0);

  const activateTrainingJourney = () => {
    if (!selectedTrainingMilestoneId) return;
    startTransition(async () => {
      let result = await activateMascotTrainingJourneyAction(mascot.id, selectedTrainingMilestoneId);
      if (result.needsReplacementConfirmation) {
        const replace = window.confirm("Este mascote já possui uma jornada ativa. O novo Marco será consumido e o progresso atual será apagado. Deseja continuar?");
        if (!replace) return;
        result = await activateMascotTrainingJourneyAction(mascot.id, selectedTrainingMilestoneId, true);
      }
      if (!result.ok) { toast.error(result.error ?? "Não foi possível ativar a jornada."); return; }
      setSelectedTrainingMilestoneId("");
      toast.success("Jornada de Postura ativada. O Marco foi consumido.");
      onRefresh?.();
      router.refresh();
    });
  };

  const cancelTrainingJourney = () => {
    if (!window.confirm("Cancelar esta jornada? O progresso será apagado e o Marco não será devolvido.")) return;
    startTransition(async () => {
      const result = await cancelMascotTrainingJourneyAction(mascot.id);
      if (!result.ok) { toast.error("Não foi possível cancelar a jornada."); return; }
      toast.success("Jornada cancelada. O Marco não é devolvido.");
      onRefresh?.();
      router.refresh();
    });
  };

  // Estado otimista — reflete mudanças localmente antes do re-render do servidor
  const [localHappiness, setLocalHappiness] = useState(mascot.happiness);
  const [localMood, setLocalMood]           = useState(mascot.mood);
  const [localExp, setLocalExp]             = useState(mascot.exp);
  const [localLevel, setLocalLevel]         = useState(mascot.level);
  const [localLastFed, setLocalLastFed]     = useState(mascot.lastFedAt);
  const [reaction, setReaction]             = useState<{ emoji: string; key: number } | null>(null);
  const confirmedFeedRef = useRef<number | null>(null);
  const [localIsFavorite, setLocalIsFavorite] = useState(mascot.isFavorite);

  // Sincroniza com novas props quando servidor atualiza
  useEffect(() => { setLocalHappiness(mascot.happiness); }, [mascot.happiness]);
  useEffect(() => { setLocalMood(mascot.mood); },           [mascot.mood]);
  useEffect(() => { setLocalExp(mascot.exp); },             [mascot.exp]);
  useEffect(() => { setLocalLevel(mascot.level); },         [mascot.level]);
  useEffect(() => {
    const serverTime = mascot.lastFedAt ? new Date(mascot.lastFedAt).getTime() : 0;
    if (confirmedFeedRef.current !== null && serverTime < confirmedFeedRef.current) return;
    confirmedFeedRef.current = null;
    setLocalLastFed(mascot.lastFedAt);
  }, [mascot.lastFedAt]);
  useEffect(() => {
    const reflectBulkFeed = (event: Event) => {
      const detail = (event as CustomEvent<{ mascotIds?: unknown; fedAt?: unknown; mascots?: { id: string; happiness: number }[] }>).detail;
      if (!Array.isArray(detail?.mascotIds) || !detail.mascotIds.includes(mascot.id)) return;
      const fedAt = typeof detail.fedAt === "number" ? detail.fedAt : Date.now();
      const serverTime = mascot.lastFedAt ? new Date(mascot.lastFedAt).getTime() : 0;
      confirmedFeedRef.current = serverTime < fedAt ? fedAt : null;
      setLocalLastFed(new Date(fedAt));
      setLocalMood("HAPPY");
      const updated = detail.mascots?.find(m => m.id === mascot.id);
      if (updated) setLocalHappiness(updated.happiness);
    };
    window.addEventListener("mascots-fed", reflectBulkFeed);
    return () => window.removeEventListener("mascots-fed", reflectBulkFeed);
  }, [mascot.id, mascot.lastFedAt]);
  useEffect(() => { setLocalIsFavorite(mascot.isFavorite); }, [mascot.isFavorite]);
  useEffect(() => { setHasFood(mascot.hasFood); },           [mascot.hasFood]);
  useEffect(() => { setHasSweet(mascot.hasSweet); },         [mascot.hasSweet]);
  useEffect(() => { setHasRareSweet(Boolean(mascot.hasRareSweet)); }, [mascot.hasRareSweet]);
  useEffect(() => {
    const syncInventory = (event: Event) => {
      const detail = (event as CustomEvent<{ type: "FEED_FOOD" | "FEED_SWEET" | "FEED_RARE_SWEET"; remaining: number }>).detail;
      if (detail.type === "FEED_FOOD") setHasFood(detail.remaining > 0);
      if (detail.type === "FEED_SWEET") setHasSweet(detail.remaining > 0);
      if (detail.type === "FEED_RARE_SWEET") setHasRareSweet(detail.remaining > 0);
    };
    window.addEventListener("mascot-food-inventory", syncInventory);
    return () => window.removeEventListener("mascot-food-inventory", syncInventory);
  }, []);
  // (seed do Map movido para depois do useState de nowMs — veja abaixo)

  const events = Array.isArray(mascot.events) ? mascot.events : [];
  const expeditions = Array.isArray(mascot.expeditions) ? mascot.expeditions : [];
  const otherMascots = Array.isArray(mascot.otherMascots) ? mascot.otherMascots : [];
  const name = mascot.nickname ?? mascot.speciesNameOverride ?? getPokemonName(mascot.pokemonId);
  const permanentItemCounts = mascot.activeBuffs.reduce<Record<string, number>>((counts, buff) => {
    if (new Date(buff.expiresAt).getFullYear() >= 2090 || BUFF_DISPLAY[buff.type]?.permanent) {
      counts[buff.type] = (counts[buff.type] ?? 0) + 1;
    }
    return counts;
  }, {});
  const permanentItems = Object.entries(permanentItemCounts).map(([type, quantity]) => ({
    key: type,
    emoji: BUFF_DISPLAY[type]?.emoji ?? "✨",
    label: BUFF_DISPLAY[type]?.label ?? type.replaceAll("_", " "),
    quantity,
  }));
  if (mascot.megaStoneName) {
    permanentItems.push({ key: "MEGA_STONE", emoji: "💎", label: mascot.megaStoneName, quantity: 1 });
  }
  const hatchedEggLabel = getHatchedEggLabel(mascot.hatchedFromEggType, mascot.hatchedFromEggOrigin);
  const originIcon = mascotOriginIcon(mascot.hatchedFromEggType, mascot.hatchedFromEggOrigin);
  const expedition = expeditions.find(e => e.status === "ACTIVE");
  // useTimerExpiry: atualiza automaticamente quando a expedição termina
  const expeditionExpiry = useTimerExpiry(expedition?.finishAt ?? null);
  const claimable = !!expedition && expeditionExpiry.expired;
  const expNeeded  = Math.max(1, expToNext(localLevel));
  const expPct     = Math.min(100, Math.max(0, Math.round((localExp / expNeeded) * 100)));

  // Derived status — usa estado local otimista
  const hungerStatus    = getHungerStatus(localLastFed, mascot.isEquipped);
  const happinessStatus = getHappinessStatus(localHappiness);
  const challengeStatus = getChallengeStatus(localMood);
  const arena = arenaStatus(mascot);
  const refuge = refugeStatus(mascot);
  const arenaLocked = !!arena?.locked || !!refuge?.locked;

  // Relógio local dos cooldowns. O intervalo de 1 s só roda enquanto há cooldown ativo
  // (antes ele re-renderizava este card gigante a cada segundo, para sempre, em todos os cards).
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Semeia o Map de cooldown a partir do servidor (sobrevive a refresh de pagina).
  // Brincar e carinho possuem cooldowns independentes.
  useEffect(() => {
    const serverTs = mascot.lastPlayedAt ? new Date(mascot.lastPlayedAt).getTime() : 0;
    const ts = Math.max(serverTs, lsPlayGet(mascot.id));
    if (ts > 0 && ts > (_playedAt.get(mascot.id) ?? 0)) {
      _playedAt.set(mascot.id, ts);
      setNowMs(Date.now());
    }
  }, [mascot.id, mascot.lastPlayedAt]);
  // Semeia carinho a partir do servidor e do localStorage.
  useEffect(() => {
    const serverTs = mascot.lastPettedAt ? new Date(mascot.lastPettedAt).getTime() : 0;
    const ts = Math.max(serverTs, lsPetGet(mascot.id));
    if (ts > 0 && ts > (_pettedAt.get(mascot.id) ?? 0)) {
      _pettedAt.set(mascot.id, ts);
      setNowMs(Date.now());
    }
  }, [mascot.id, mascot.lastPettedAt]);

  // Cooldowns independentes — lidos do Map de módulo (sobrevive a remounts)
  const playEndMs = (_playedAt.get(mascot.id) ?? 0) + PLAY_CD_MS;
  const petEndMs  = (_pettedAt.get(mascot.id) ?? 0) + PET_CD_MS;
  const playOnCooldown = (_playedAt.get(mascot.id) ?? 0) > 0 && playEndMs > nowMs;
  const petOnCooldown  = (_pettedAt.get(mascot.id) ?? 0) > 0 && petEndMs  > nowMs;
  const playCooldownRemaining = Math.max(0, playEndMs - nowMs);
  const petCooldownRemaining  = Math.max(0, petEndMs  - nowMs);
  const cooldownActive = playOnCooldown || petOnCooldown;
  useEffect(() => {
    if (!cooldownActive) return;
    const iv = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [cooldownActive]);

  // Button availability — usa estado otimista local (localMood, localHappiness)
  const inExpedition = !!expedition && !claimable;
  const canPlay      = !arenaLocked && !inExpedition && !playOnCooldown && localMood !== "TIRED" && localMood !== "ANGRY";
  const canPet       = !arenaLocked && !inExpedition && !petOnCooldown && localMood !== "ANGRY" && !(mascot.personality === "TIMID" && localHappiness < 40);
  const canFeedFood  = !arenaLocked && hasFood  && hungerStatus !== "STUFFED"; // comida permitida em expedição
  const canFeedSweet = !arenaLocked && !inExpedition && hasSweet && hungerStatus !== "STUFFED";
  const canFeedRareSweet = !arenaLocked && !inExpedition && hasRareSweet && hungerStatus !== "STUFFED";

  const act = (fn: () => Promise<{ error?: string; result?: unknown }>, successMsg?: string) => {
    startTransition(async () => {
      const r = await fn();
      if (r.error) toast.error(r.error);
      else {
        if (successMsg) toast.success(successMsg);
        router.refresh(); // atualiza contadores de inventário e status no servidor
      }
    });
  };

  const handleRename = () => {
    if (!nameInput.trim()) return;
    act(() => renameMascotAction(mascot.id, nameInput), "Nome salvo!");
    setEditingName(false);
  };

  const handleFavorite = () => {
    // Otimista: a estrela troca na hora; se o servidor recusar (ex.: limite de favoritos), volta ao valor anterior.
    const previousFavorite = localIsFavorite;
    setLocalIsFavorite(!previousFavorite);
    startTransition(async () => {
      const r = await toggleFavoriteMascotAction(mascot.id);
      if (r.error) { setLocalIsFavorite(previousFavorite); toast.error(r.error); }
      else {
        const nextFavorite = r.isFavorite === true;
        setLocalIsFavorite(nextFavorite);
        toast.success(nextFavorite ? "Mascote adicionado aos favoritos!" : "Mascote removido dos favoritos.");
        onRefresh?.();
        router.refresh();
      }
    });
  };

  const handleEquip = () => {
    startTransition(async () => {
      const r = await equipMascotAction(mascot.id);
      if (r.error) {
        toast.error(r.error);
        return;
      }
      setLocalIsFavorite(true);
      toast.success(r.addedToFavorites
        ? "Mascote equipado e adicionado aos favoritos!"
        : "Mascote equipado!");
      onRefresh?.();
      router.refresh();
    });
  };

  const REACTION_EMOJI: Record<string, string> = { PLAY: "⭐", PET: "💖", FEED_FOOD: "🍖", FEED_SWEET: "🍬", FEED_RARE_SWEET: "🍬✨" };
  const handleInteract = (type: "PLAY" | "PET" | "FEED_FOOD" | "FEED_SWEET" | "FEED_RARE_SWEET") => {
    startTransition(async () => {
      const r = await interactAction(mascot.id, type);
      if (r.error) { toast.error(r.error); return; }
      if (r.result) {
        // Ação recusada por personalidade/humor (ex: tímido, raiva)
        if (r.result.refused) {
          toast.info(r.result.message);
          return;
        }
        // Ação bloqueada por cooldown ou expedição — não aplica estado, não marca timer
        if (!r.result.success) {
          toast.info(r.result.message);
          // Refresh para ressincronizar lastInteractedAt e mostrar cooldown correto
          router.refresh();
          return;
        }
        toast.success(r.result.message);
        // Confirmação visual no card: emoji sobe sobre o sprite (toda interação,
        // inclusive comida/doce — antes parecia "clique sem efeito").
        setReaction({ emoji: REACTION_EMOJI[type] ?? "✨", key: Date.now() });
        // Atualização otimista imediata — não espera re-render do servidor
        const happChange = r.result.happinessChange ?? 0;
        const expChange  = r.result.expGained ?? 0;
        setLocalHappiness(h => Math.min(100, Math.max(0, h + happChange)));
        if (r.result.newMood) setLocalMood(r.result.newMood as string);
        // EXP otimista — avança barra imediatamente; pode subir de nível (simplificado)
        if (expChange > 0) {
          setLocalExp(prev => {
            let exp = prev + expChange;
            let lvl = localLevel;
            while (exp >= expToNext(lvl)) { exp -= expToNext(lvl); lvl++; }
            setLocalLevel(lvl);
            return exp;
          });
        }
        if (type.startsWith("FEED")) setLocalLastFed(new Date());
        if (type.startsWith("FEED") && typeof r.result.inventoryRemaining === "number") {
          window.dispatchEvent(new CustomEvent("mascot-food-inventory", {
            detail: { type, remaining: r.result.inventoryRemaining },
          }));
        }
        // Grava no Map de módulo — persiste mesmo que o componente remonte
        if (type === "PLAY") { markPlayed(mascot.id); setNowMs(Date.now()); }
        if (type === "PET")  { markPetted(mascot.id); setNowMs(Date.now()); }
        // Evolução troca espécie/sprite e exige os dados completos do servidor.
        // Nas demais interações o estado otimista já contém tudo que mudou.
        if (r.result.evolved) {
          router.refresh();
          onRefresh?.();
        }
      }
    });
  };

  const spriteUrl = mascot.animatedSpriteUrlOverride || mascot.staticSpriteUrlOverride || (imgFailed
    ? (mascot.isShiny ? getShinySprite(mascot.pokemonId) : getStaticSpriteUrl(mascot.pokemonId))
    : getPreferredSpriteUrl(mascot.pokemonId, spritePreferences, { shiny: mascot.isShiny }));
  const hasIllustratedSprite = getMascotImageRendering(mascot.pokemonId) === "auto";

  const STATS: Array<{ key: MascotStatKey; label: string; emoji: string; value: number; tip: string }> = [
    { key: "statForce",    label: "Força",      emoji: "💪", value: mascot.statForce,    tip: "Poder em brigas com rivais e expedições pesadas" },
    { key: "statAgility",  label: "Agilidade",  emoji: "⚡", value: mascot.statAgility,  tip: "Pode acelerar em até 13% a segunda metade da expedição (até 6,5% do tempo total); também influencia iniciativa em brigas" },
    { key: "statCharisma", label: "Carisma",    emoji: "💛", value: mascot.statCharisma, tip: "Chance de fazer amigos e receber mais presentes" },
    { key: "statInstinct", label: "Instinto",   emoji: "🔍", value: mascot.statInstinct, tip: "Encontra itens mais raros em expedições" },
    { key: "statVitality", label: "Vitalidade", emoji: "🛡",  value: mascot.statVitality, tip: "Resiste melhor a humor ruim e efeitos negativos" },
  ];

  return (
    <>
    {/* Expedition reward modal */}
    {expeditionStartError && (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4" onClick={() => setExpeditionStartError(null)}>
        <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-slate-950 p-5 shadow-2xl" onClick={event => event.stopPropagation()}>
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-red-500/15 p-2 text-red-300"><X size={20} /></div>
            <div>
              <p className="font-black text-white">Não foi possível iniciar a expedição</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">{expeditionStartError}</p>
              {expeditionStartError.toLowerCase().includes("em andamento") && (
                <p className="mt-2 text-xs text-slate-500">Cada jogador pode manter somente uma expedição de cada tipo em andamento. Colete ou encerre a atual antes de iniciar outra do mesmo tipo.</p>
              )}
            </div>
          </div>
          <button type="button" onClick={() => setExpeditionStartError(null)} className="mt-4 w-full rounded-xl bg-red-500 py-2.5 text-sm font-black text-white">Entendi</button>
        </div>
      </div>
    )}
    {expeditionReward && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={closeExpeditionReward}>
        <div className="w-full max-w-xs rounded-2xl border border-[#FFCB05]/40 bg-slate-950 p-6 text-center shadow-2xl space-y-4" onClick={e => e.stopPropagation()}>
          <div className="text-6xl">{expeditionReward.emoji}</div>
          <div className="space-y-1">
            <p className="text-lg font-bold text-white">{expeditionReward.title}</p>
            <p className="text-sm text-slate-400">{expeditionReward.description}</p>
          </div>
          {expeditionReward.orderClue && (
            <div className="rounded-xl border border-purple-400/35 bg-purple-500/10 p-3 text-left">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-purple-200">
                Pista da Ordem encontrada
              </p>
              <p className="mt-1 text-sm font-semibold text-[#FFCB05]">
                {getOrderClueStepLabel(expeditionReward.orderClue.relatedStepKey)}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-200">
                {expeditionReward.orderClue.clueText}
              </p>
              <p className="mt-2 text-[10px] text-slate-500">
                A pista entrou no painel público da investigação.
              </p>
            </div>
          )}
          <button
            onClick={closeExpeditionReward}
            className="w-full rounded-xl bg-[#FFCB05] py-2.5 text-sm font-bold text-slate-900 hover:bg-[#FFD700] transition-colors">
            Fechar
          </button>
        </div>
      </div>
    )}
    {/* Loot preview modal */}
    {showLootPreview && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setShowLootPreview(false)}>
        <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-blue-500/30 bg-slate-950 p-5 shadow-2xl space-y-4" onClick={e => e.stopPropagation()}>
          <div className="flex items-center justify-between">
            <p className="font-semibold text-white">🎁 Possível Loot em Expedições</p>
            <button onClick={() => setShowLootPreview(false)} className="text-slate-500 hover:text-slate-300"><X size={14}/></button>
          </div>
          {(() => {
            const allyCount = (mascot.relations ?? []).filter(relation => relation.type === "FRIEND").length;
            const rivalRelations = (mascot.relations ?? []).filter(relation => relation.type === "RIVAL");
            const luckBuff = mascot.activeBuffs.some(buff => buff.type === "LUCK_BOOST" && new Date(buff.expiresAt) > new Date());
            const agility = getExpeditionAgilityReduction(mascot.statAgility);
            const pct = (value: number) => value.toFixed(1).replace(".0", "");
            return (
              <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-blue-300">Influência deste mascote</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg bg-slate-900/70 p-2"><p className="text-[9px] text-slate-500">🔍 Instinto + nível</p><p className="text-xs font-bold text-white">{mascot.statInstinct} + {Math.floor(mascot.level / 5)} = {mascot.statInstinct + Math.floor(mascot.level / 5)} sorte</p><p className="text-[9px] text-slate-500">Aumenta ovos e define sua raridade.</p></div>
                  <div className="rounded-lg bg-slate-900/70 p-2"><p className="text-[9px] text-slate-500">🤝 Amizades</p><p className="text-xs font-bold text-white">{allyCount} aliado{allyCount !== 1 ? "s" : ""} · +{Math.min(20, allyCount * 4)} peso de ovo</p><p className="text-[9px] text-slate-500">Também concede +{allyCount * 10}% EXP em treino.</p></div>
                  <div className="rounded-lg bg-slate-900/70 p-2"><p className="text-[9px] text-slate-500">🍀 Bônus ativos</p><p className={`text-xs font-bold ${luckBuff ? "text-green-300" : "text-slate-300"}`}>{luckBuff ? "Amuleto: sorte dobrada" : "Sem Amuleto da Sorte"}</p><p className="text-[9px] text-slate-500">{rivalRelations.length} {rivalRelations.length === 1 ? "rival influencia" : "rivais influenciam"} apenas EXP.</p></div>
                  <div className="rounded-lg bg-slate-900/70 p-2"><p className="text-[9px] text-slate-500">⚡ Agilidade</p><p className="text-xs font-bold text-white">{mascot.statAgility}/250 · {pct(agility.min)}%–{pct(agility.max)}%</p><p className="text-[9px] text-slate-500">Acelera somente a segunda metade; até {pct(agility.max / 2)}% do tempo total. Reiniciar não rerrola o bônus.</p></div>
                </div>
                <p className="mt-2 text-[9px] text-slate-600">Agilidade reduz a duração, mas não muda o loot. Força, Vitalidade, Carisma e personalidade não alteram este sorteio.</p>
              </div>
            );
          })()}
          <div className="flex gap-1">
            {(["STANDARD", "TRAINING", "ITEMS"] as const).map(m => (
              <button key={m} type="button" onClick={() => setExpeditionMode(m)}
                className={`flex-1 rounded-lg border py-1 text-[10px] font-semibold ${expeditionMode === m ? "border-blue-500/40 bg-blue-500/10 text-blue-300" : "border-border text-slate-500"}`}>
                {m === "TRAINING" ? "Treino" : m === "ITEMS" ? "Itens" : "Padrão"}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => { const keys: ExpeditionDuration[] = ["30min", "1h", "3h", "6h"]; const index = keys.indexOf(lootPreviewDuration); setLootPreviewDuration(keys[(index + keys.length - 1) % keys.length]); }} className="rounded-lg border border-border bg-slate-900 p-2 text-slate-300"><ChevronLeft size={13}/></button>
            <div className="flex flex-wrap justify-center gap-1">
              {(["30min", "1h", "3h", "6h"] as ExpeditionDuration[]).map(duration => <button key={duration} type="button" onClick={() => setLootPreviewDuration(duration)} className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold ${lootPreviewDuration === duration ? "border-blue-400/60 bg-blue-500/15 text-blue-200" : "border-border text-slate-500"}`}>{EXPEDITION_DURATIONS[duration].label}</button>)}
            </div>
            <button type="button" onClick={() => { const keys: ExpeditionDuration[] = ["30min", "1h", "3h", "6h"]; const index = keys.indexOf(lootPreviewDuration); setLootPreviewDuration(keys[(index + 1) % keys.length]); }} className="rounded-lg border border-border bg-slate-900 p-2 text-slate-300"><ChevronRight size={13}/></button>
          </div>
          <div className="space-y-3">
            {(Object.entries(EXPEDITION_DURATIONS) as [ExpeditionDuration, typeof EXPEDITION_DURATIONS[ExpeditionDuration]][]).map(([key, dur]) => {
              if (key === "7d" || key !== lootPreviewDuration) return null;
              const allyCount = (mascot.relations ?? []).filter(relation => relation.type === "FRIEND").length;
              const rivalRelations = (mascot.relations ?? []).filter(relation => relation.type === "RIVAL");
              const luckBuff = mascot.activeBuffs.some(buff => buff.type === "LUCK_BOOST" && new Date(buff.expiresAt) > new Date());
              const rb          = dur.rewardBonus;
              const standard = getExpeditionOdds({ duration: key, mode: "STANDARD", level: mascot.level, instinct: mascot.statInstinct, allyCount, luckBuff });
              const items = getExpeditionOdds({ duration: key, mode: "ITEMS", level: mascot.level, instinct: mascot.statInstinct, allyCount, luckBuff });
              const pct = (value: number) => value.toFixed(1).replace(".0", "");
              const eggChances = getExpeditionEggRarityChances(key, standard.luck);
              const agility = getExpeditionAgilityReduction(mascot.statAgility);
              const baseMinutes = dur.ms / 60_000;
              const fastestMinutes = Math.round(baseMinutes * (1 - agility.max / 200));
              const slowestMinutes = Math.round(baseMinutes * (1 - agility.min / 200));
              const formatMinutes = (minutes: number) => minutes >= 60
                ? `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}min` : ""}`
                : `${minutes}min`;
              const modeLabel = expeditionMode === "TRAINING" ? "Treinamento" : expeditionMode === "ITEMS" ? "Itens" : "Padrão";

              const levelMult = 1 + Math.floor(mascot.level / 20) * 0.25;
              const expMult   = TRAINING_EXP_MULT[key as ExpeditionDuration] ?? 0;
              const allyExpBonus = 1 + allyCount * 0.1;
              const rivalCount = rivalRelations.length;
              const directRival = rivalRelations.some(relation => relation.interactionCount >= 3);
              const rivalBonus = 1 + Math.min((directRival ? 0.10 : rivalCount > 0 ? 0.05 : 0) * rivalCount, 0.15);
              const luckyEgg = mascot.activeBuffs.some(buff => buff.type === "LUCKY_EGG" && new Date(buff.expiresAt) > new Date()) ? 1.2 : 1;
              const expBoost = mascot.activeBuffs.some(buff => buff.type === "EXP_BOOST" && new Date(buff.expiresAt) > new Date()) ? 1.25 : 1;
              const picnicActive = mascot.activeBuffs.some(buff => buff.type === "PICNIC_BASKET" && new Date(buff.expiresAt) > new Date());
              // Buffs de personalidade e de evento — incluídos para a prévia bater com o EXP recebido.
              const superFriendCount = (mascot.relations ?? []).filter(r => r.type === "FRIEND" && r.interactionCount >= 5).length;
              const persMult = (m: "TRAINING" | "STANDARD") => expeditionPersonalityExpMult({ personality: mascot.personality, mode: m, durationKey: key as ExpeditionDuration, happiness: localHappiness, mood: localMood, superFriendCount });
              const eventMult = (m: "TRAINING" | "STANDARD") => 1 + (eventExpBonusPct?.[m] ?? 0) / 100;
              const trainingExp = Math.round(EXP_REWARDS.EXPEDITION * expMult * levelMult * allyExpBonus * rivalBonus * luckyEgg * expBoost * (picnicActive ? 1.25 : 1) * persMult("TRAINING") * eventMult("TRAINING"));
              const standardExp = Math.round(EXP_REWARDS.EXPEDITION * dur.expMultiplier * levelMult * allyExpBonus * rivalBonus * expBoost * (picnicActive ? 1.12 : 1) * persMult("STANDARD") * eventMult("STANDARD"));

              // Linha do ovo: o percentual do "Ovo" é a chance de CAIR UM OVO. Se cair,
              // a raridade é sorteada — mostramos a % de cada raridade (somam 100%).
              const renderEggLine = (eggPct: number) => (
                <span className="col-span-2 flex flex-col gap-0.5">
                  <span>
                    🥚 Ovo <strong className="text-slate-200">{pct(eggPct)}%</strong>
                    <span className="text-slate-500"> de chance de cair um ovo</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-slate-400">
                    <span className="text-slate-600">Se cair, a raridade:</span>
                    {eggChances.map(chance => (
                      <span key={chance.rarity}>
                        {chance.label}: <strong className={chance.pct > 0 ? "text-slate-200" : "text-slate-600"}>{pct(chance.pct)}%</strong>
                      </span>
                    ))}
                    <span className="text-slate-600">· sua sorte: {standard.luck}</span>
                  </span>
                  {luckBuff && (
                    <span className="text-[9px] text-amber-400/80">⚠ Buff de Sorte ativo (×2 na sorte). Se expirar antes do fim, as chances de raridade caem.</span>
                  )}
                </span>
              );

              return (
                <div key={key} className="rounded-xl border border-border/50 bg-slate-900/60 p-3 space-y-2">
                  <div>
                    <p className="text-xs font-semibold text-blue-400">{dur.label} · {modeLabel}</p>
                    <p className="mt-1 text-[10px] text-cyan-300">
                      ⚡ Duração sorteada: {formatMinutes(fastestMinutes)}–{formatMinutes(slowestMinutes)}
                      <span className="text-slate-500"> (Agilidade acelera a segunda metade em {pct(agility.min)}%–{pct(agility.max)}%; redução total de {pct(agility.min / 2)}%–{pct(agility.max / 2)}%)</span>
                    </p>
                  </div>

                  {/* Treinamento */}
                  {expeditionMode === "TRAINING" && <div className="rounded-lg border border-green-500/20 bg-green-500/5 px-2 py-1 text-[10px]">
                    <span className="text-green-400">⚔️ Treinamento: </span>
                    <strong className="text-green-200">{trainingExp.toLocaleString("pt-BR")} EXP</strong>
                    <span className="ml-1 text-slate-500">(valor atual com relações e bônus ativos)</span>
                  </div>}

                  {/* Padrão */}
                  {expeditionMode === "STANDARD" && <div>
                    <p className="text-[9px] uppercase tracking-wider text-slate-600 mb-1">🗺 Padrão</p>
                    <div className="mb-2 rounded-lg border border-blue-500/20 bg-blue-500/5 px-2 py-1 text-[10px]">
                      <span className="text-blue-400">✨ EXP garantida: </span>
                      <strong className="text-blue-200">{standardExp.toLocaleString("pt-BR")} EXP</strong>
                      <span className="ml-1 text-slate-500">(valor atual com relações e bônus ativos)</span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px] text-slate-400">
                      {renderEggLine(standard.egg)}
                      <span>🍬 Doce <strong className="text-slate-200">{pct(standard.sweet)}%</strong></span>
                      <span>🍖 Comida <strong className="text-slate-200">{pct(standard.food)}%</strong></span>
                      <span>🪙 Moedas <strong className="text-slate-200">{pct(standard.coins)}% · {standard.coinMin}–{standard.coinMax} ZC</strong></span>
                      {standard.specialItem > 0 && (
                        <span className="col-span-2 text-purple-400">🧪 Item especial <strong className="text-purple-200">{pct(standard.specialItem)}%</strong> <span className="text-slate-600">(Vitamina, Amuleto…)</span></span>
                      )}
                      {standard.nothing > 0 && <span className="col-span-2 text-slate-500">🌫 Sem recompensa <strong>{pct(standard.nothing)}%</strong></span>}
                    </div>
                  </div>}

                  {/* Itens */}
                  {expeditionMode === "ITEMS" && <div>
                    <p className="text-[9px] uppercase tracking-wider text-slate-600 mb-1">📦 Itens</p>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px] text-slate-400">
                      {renderEggLine(items.egg)}
                      {items.labEgg > 0 && <span className="col-span-2 text-fuchsia-300">🧪 Ovo de Laboratório <strong>{pct(items.labEgg)}%</strong> <span className="text-slate-500">(Itens 6h · Instinto 220+, 8 amigos e Amuleto da Sorte)</span></span>}
                      <span>🍬 Doce <strong className="text-slate-200">{pct(items.sweet)}%</strong></span>
                      <span>🍖 Comida <strong className="text-slate-200">{pct(items.food)}%</strong></span>
                      <span className="col-span-2 text-purple-400">🧪 Item especial <strong className="text-purple-200">{pct(items.specialItem)}%</strong> <span className="text-slate-600">(Vitamina, Amuleto, Piquenique…)</span></span>
                      {items.megaStone > 0 && <span className="col-span-2 text-fuchsia-300">💎 Pedra de Mega Evolução <strong>{pct(items.megaStone)}%</strong> <span className="text-slate-500">(somente Itens 6h; Instinto 80+ garante a chance máxima de 0,5%)</span></span>}
                    </div>
                  </div>}
                </div>
              );
            })}
          </div>
          <p className="text-[10px] text-slate-600">Percentuais exatos do sorteio atual. Arredondamento visual de até 0,1 ponto percentual.</p>
        </div>
      </div>
    )}

    <div className={`h-fit min-w-0 max-w-full self-start rounded-2xl border bg-slate-950/60 transition-all ${mascot.isEquipped ? "border-[#FFCB05]/50 ring-1 ring-[#FFCB05]/20" : "border-border"}`}>
      {mascot.isEquipped && (
        <div className="bg-[#FFCB05]/10 border-b border-[#FFCB05]/20 px-3 py-1 text-center text-[10px] font-semibold text-[#FFCB05] uppercase tracking-wider flex items-center justify-center gap-2">
          ★ Mascote equipado
          {mascot.isShiny && <span className="text-purple-300">✨ Shiny</span>}
        </div>
      )}
      {mascot.isFavorite && !mascot.isEquipped && (
        <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-slate-900/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#FFCB05]/70">
          <span>★ Favorito</span>
          <FavoriteReorderButtons mascotId={mascot.id} />
        </div>
      )}
      {!mascot.isEquipped && mascot.isShiny && (
        <div className="bg-purple-500/10 border-b border-purple-500/20 px-3 py-1 text-center text-[10px] font-semibold text-purple-300 uppercase tracking-wider">
          ✨ Shiny
        </div>
      )}

      {/* Rarity tag */}
      {(() => {
        const rarity = getMascotRarity(mascot.pokemonId);
        if (rarity === "COMMON") return null;
        return (
          <div className={`border-b px-3 py-1 text-center text-[10px] font-semibold uppercase tracking-wider ${RARITY_COLOR[rarity]}`}>
            {rarity === "LEGENDARY" && "⭐ "}{rarity === "MYTHICAL" && "🌟 "}{rarity === "ULTRA_BEAST" && "🌀 "}{rarity === "PSEUDO_LEGENDARY" && "💎 "}
            {rarity === "MEGA" && "✦ "}
            {RARITY_LABEL[rarity]}
          </div>
        );
      })()}

      {/* Status badges */}
      {(mascot.bazarListed || mascot.arenaState !== "FREE" || (mascot.socialCooldownUntil && new Date(mascot.socialCooldownUntil) > new Date())) && (
        <div className="flex flex-wrap gap-1.5 border-b border-border/40 px-4 py-2 bg-slate-900/30">
          {mascot.bazarListed && (
            <span className="flex items-center gap-1 rounded-full border border-[#FFCB05]/30 bg-[#FFCB05]/10 px-2 py-0.5 text-[9px] font-semibold text-[#FFCB05]">
              🛒 No Bazar
            </span>
          )}
          {mascot.arenaState === "ARENA" && (
            <span className="flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[9px] font-semibold text-red-300">
              ⚔️ Na Arena Z
            </span>
          )}
          {mascot.arenaState === "INJURED" && (
            <span className="flex items-center gap-1 rounded-full border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-[9px] font-semibold text-orange-300">
              🤕 Ferido
            </span>
          )}
          {mascot.arenaState === "RESTING" && (
            <span className="flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[9px] font-semibold text-blue-300">
              💤 Em Repouso
            </span>
          )}
          {mascot.socialCooldownUntil && new Date(mascot.socialCooldownUntil) > new Date() && (
            <span className="flex items-center gap-1 rounded-full border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[9px] font-semibold text-purple-300">
              😵 Atordoado por rival
            </span>
          )}
        </div>
      )}

      <div className="p-4 space-y-4">
        {/* Sprite + Nome */}
        <div className="flex items-center gap-4">
          <div className={`group relative flex shrink-0 cursor-help items-center justify-center ${hasIllustratedSprite ? "h-24 w-24" : "h-[72px] w-[72px]"}`}>
            {/* Confirmação visual de interação: emoji sobe e some sobre o sprite */}
            {reaction && (
              <span
                key={reaction.key}
                onAnimationEnd={() => setReaction(null)}
                className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 text-2xl drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]"
                style={{ animation: "mascotReact 900ms ease-out forwards" }}
              >
                {reaction.emoji}
              </span>
            )}
            <style>{`@keyframes mascotReact{0%{opacity:0;transform:translate(-50%,-20%) scale(.6)}20%{opacity:1;transform:translate(-50%,-70%) scale(1.15)}100%{opacity:0;transform:translate(-50%,-160%) scale(1)}}`}</style>
            {/* Speech bubble on hover */}
            <MascotSpeechBubble
              id={mascot.id}
              mood={mascot.mood}
              happiness={mascot.happiness}
              personality={mascot.personality}
              isEquipped={mascot.isEquipped}
              lastFedAt={mascot.lastFedAt}
              lastInteractedAt={mascot.lastInteractedAt}
              lastPlayedAt={mascot.lastPlayedAt}
              lastPettedAt={mascot.lastPettedAt}
              battleWins={mascot.battleWins}
              battleLosses={mascot.battleLosses}
              arenaState={mascot.arenaState}
              restingUntil={mascot.restingUntil}
              level={mascot.level}
              exp={mascot.exp}
              isShiny={mascot.isShiny}
              statForce={mascot.statForce}
              statAgility={mascot.statAgility}
              statVitality={mascot.statVitality}
              statCharisma={mascot.statCharisma}
              statInstinct={mascot.statInstinct}
              relations={mascot.relations}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={spriteUrl}
              alt={name}
              width={hasIllustratedSprite ? 96 : 72} height={hasIllustratedSprite ? 96 : 72}
              className={`${hasIllustratedSprite ? "h-24 w-24" : "h-[72px] w-[72px]"} object-contain drop-shadow-[0_0_8px_rgba(255,203,5,0.3)]`}
              style={{ imageRendering: hasIllustratedSprite ? "auto" : "pixelated" }}
              onError={() => setImgFailed(true)}
            />
            <span className="absolute -top-1 -right-1 text-base leading-none select-none">
              {MOOD_EMOJI[mascot.mood] ?? "😐"}
            </span>
            <span
              className="absolute -bottom-1 -left-1 rounded-md border border-sky-400/40 bg-slate-950/90 px-1 py-px font-mono text-[9px] font-bold leading-none text-sky-300 select-none"
              title={`Temporada ${mascot.season ?? 1}`}
            >
              T{mascot.season ?? 1}
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            {editingName ? (
              <div className="flex items-center gap-1.5">
                <input value={nameInput} onChange={e => setNameInput(e.target.value)} maxLength={20}
                  className="flex-1 rounded-lg border border-[#FFCB05]/40 bg-slate-900 px-2 py-1 text-sm text-white outline-none"
                  autoFocus onKeyDown={e => { if (e.key === "Enter") handleRename(); if (e.key === "Escape") setEditingName(false); }} />
                <button onClick={handleRename} className="text-[#FFCB05]"><Check size={14}/></button>
                <button onClick={() => setEditingName(false)} className="text-slate-500"><X size={14}/></button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-white truncate">{name}</span>
                <span
                  className="shrink-0 font-mono text-[9px] text-slate-600"
                  title={`Código único deste mascote: #${shortMascotCode(mascot.id)} (id ${mascot.id})`}
                >
                  #{shortMascotCode(mascot.id)}
                </span>
                {mascot.ivRating && (
                  <span
                    className={`shrink-0 inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${IV_RATING_STYLE[mascot.ivRating] ?? IV_RATING_STYLE.C}`}
                    title={`Análise do Laboratório: ranking ${mascot.ivRating} · potencial ${mascot.ivScore ?? "?"}%. Reanalise no Laboratório para atualizar.`}
                  >
                    IV {mascot.ivRating}{typeof mascot.ivScore === "number" ? ` · ${mascot.ivScore}%` : ""}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleFavorite}
                  disabled={pending}
                  className={`shrink-0 transition-colors ${localIsFavorite ? "text-[#FFCB05]" : "text-slate-600 hover:text-[#FFCB05]"}`}
                  title={localIsFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                >
                  <Star size={12} fill={localIsFavorite ? "currentColor" : "none"} />
                </button>
                <button onClick={() => { setNameInput(currentDisplayName); setEditingName(true); }} className="text-slate-600 hover:text-slate-400"><Edit2 size={11}/></button>
              </div>
            )}
            <div className="text-[10px] text-slate-500 flex items-center gap-1 flex-wrap">
              #{mascot.pokemonId} ·{" "}
              <Tip wide text={PERSONALITY_DESCRIPTION[mascot.personality] ?? ""}>
                <span className="underline decoration-dotted cursor-help">
                  {PERSONALITY_LABEL[mascot.personality]}
                </span>
              </Tip>
              {" "}· Nv. {localLevel}
              <TypeBadges types={mascot.primaryTypeOverride ? [mascot.primaryTypeOverride, mascot.secondaryTypeOverride].filter(Boolean) as string[] : getPokemonTypes(mascot.pokemonId)} />
              <PerformanceTagPicker mascotId={mascot.id} initial={mascot.performanceTag ?? "NEUTRO"} size="md" />
            </div>
            <div className="mt-2 overflow-hidden rounded-lg border border-slate-700/70 bg-slate-950/35">
              <div className="grid grid-cols-2 border-b border-slate-700/70">
                <button type="button" onClick={() => setCardTab("ABILITIES")} className={`px-2 py-1.5 text-[10px] font-bold ${cardTab === "ABILITIES" ? "bg-fuchsia-500/10 text-fuchsia-200" : "text-slate-500 hover:bg-slate-800/70 hover:text-slate-200"}`}>
                  ✨ Habilidades
                </button>
                <button type="button" onClick={() => setCardTab("STANCES")} className={`border-l border-slate-700/70 px-2 py-1.5 text-[10px] font-bold ${cardTab === "STANCES" ? "bg-amber-500/10 text-[#FFCB05]" : "text-slate-500 hover:bg-slate-800/70 hover:text-slate-200"}`}>
                  ⚔️ Posturas
                </button>
              </div>
              {cardTab === "ABILITIES" && mascot.hiddenAbilityUnlocked !== undefined && (
                <div className="p-2">
                  <MascotAbilityPanel
                    mascotId={mascot.id}
                    pokemonId={mascot.pokemonId}
                    hiddenAbilityUnlocked={mascot.hiddenAbilityUnlocked}
                    abilityChoice={mascot.abilityChoice ?? null}
                    abilityTypeChoice={mascot.abilityTypeChoice ?? null}
                    stats={{ force: mascot.statForce, agility: mascot.statAgility, charisma: mascot.statCharisma, instinct: mascot.statInstinct, vitality: mascot.statVitality }}
                    pokedex={mascot.pokedexLink ?? null}
                  />
                </div>
              )}
              {cardTab === "STANCES" && (
                <div className="space-y-2 p-2">
                  <div>
                    <p className="text-[9px] font-bold uppercase tracking-wide text-slate-500">Postura de combate</p>
                    <PreferredRolePicker
                      mascotId={mascot.id}
                      initial={mascot.preferredCombatRole}
                      unlockedStances={mascot.unlockedStances ?? []}
                      stats={{
                        statForce: mascot.statForce, statAgility: mascot.statAgility, statVitality: mascot.statVitality,
                        statInstinct: mascot.statInstinct, statCharisma: mascot.statCharisma,
                      }}
                    />
                  </div>
                  {getUnlockedTrainingStances(mascot.unlockedStances ?? []).length > 0 && (
                    <div>
                      <p className="text-[9px] font-bold uppercase tracking-wide text-emerald-300">Posturas conquistadas</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {getUnlockedTrainingStances(mascot.unlockedStances ?? []).map((stance) => <span key={stance} className="rounded border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-100">✓ {stance}</span>)}
                      </div>
                    </div>
                  )}
                  {mascot.trainingJourney && (() => {
                    const pageSize = 3;
                    const pageCount = Math.ceil(mascot.trainingJourney.milestones.length / pageSize);
                    const currentPage = Math.min(trainingMilestonePage, Math.max(0, pageCount - 1));
                    const visibleMilestones = mascot.trainingJourney.milestones.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
                    return (
              <div className="rounded-lg border border-amber-400/25 bg-amber-500/5 px-2 py-1.5 text-[10px] text-amber-100">
                <p className="font-bold">📜 Jornada ativa — {mascot.trainingJourney.stanceKey}</p>
                <p className="mt-0.5 text-amber-100/75">{mascot.trainingJourney.milestones.filter((m) => m.value >= m.target).length}/{mascot.trainingJourney.milestones.length} marcos concluídos.</p>
                <ol className="mt-2 space-y-1.5">
                  {visibleMilestones.map((milestone, index) => {
                    const display = getTrainingMilestoneDisplay(milestone);
                    return (
                      <li key={milestone.milestoneKey} className={`rounded border px-1.5 py-1 ${display.complete ? "border-emerald-400/30 bg-emerald-500/10" : "border-slate-600/60 bg-slate-950/35"}`}>
                        <div className="flex items-start gap-1.5">
                          <span className={`mt-px font-bold ${display.complete ? "text-emerald-300" : "text-amber-300"}`}>{display.complete ? "✓" : `${currentPage * pageSize + index + 1}.`}</span>
                          <div className="min-w-0 flex-1">
                            <p className={display.complete ? "text-emerald-100 line-through decoration-emerald-400/60" : "text-slate-100"}>{display.label}</p>
                            <div className="mt-0.5 flex items-center justify-between gap-2 text-[9px]">
                              <span className={display.complete ? "font-bold text-emerald-300" : "font-bold text-[#FFCB05]"}>{display.progressLabel}</span>
                              {display.perBattleCapLabel && <span className="text-slate-400">{display.perBattleCapLabel}</span>}
                            </div>
                            {display.breakdown && (
                              <div className="mt-1 flex flex-wrap gap-1 text-[9px]">
                                {display.breakdown.map((part) => (
                                  <span key={part.label} className={`rounded border px-1.5 py-0.5 font-semibold ${part.done ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-300" : "border-amber-400/30 bg-amber-500/10 text-amber-200"}`}>
                                    {part.done ? "✓ " : ""}{part.label} {part.count}/{part.target}
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="mt-1 h-1 overflow-hidden rounded bg-slate-800" aria-label={`Progresso ${display.progressLabel}`}>
                              <div className={`h-full rounded ${display.complete ? "bg-emerald-400" : "bg-[#FFCB05]"}`} style={{ width: `${Math.min(100, (milestone.value / milestone.target) * 100)}%` }} />
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {pageCount > 1 && <div className="mt-2 flex items-center justify-between gap-2 border-t border-amber-400/15 pt-1.5"><button type="button" disabled={currentPage === 0} onClick={() => setTrainingMilestonePage(currentPage - 1)} className="rounded border border-slate-600 px-1.5 py-0.5 text-[9px] text-slate-200 disabled:opacity-30">← Anterior</button><span className="text-[9px] text-amber-100/70">Objetivos {currentPage + 1}/{pageCount}</span><button type="button" disabled={currentPage >= pageCount - 1} onClick={() => setTrainingMilestonePage(currentPage + 1)} className="rounded border border-slate-600 px-1.5 py-0.5 text-[9px] text-slate-200 disabled:opacity-30">Próximo →</button></div>}
                <button type="button" disabled={pending} onClick={cancelTrainingJourney} className="mt-1.5 rounded border border-red-400/35 px-1.5 py-0.5 text-[9px] font-semibold text-red-200 hover:bg-red-500/10 disabled:opacity-40">
                  Cancelar jornada
                </button>
              </div>
                    );
                  })()}
                  {trainingMilestoneItems.length > 0 && (
              <div className="rounded-lg border border-sky-400/25 bg-sky-500/5 px-2 py-1.5 text-[10px] text-sky-100">
                <p className="font-bold">🎯 Marcos de Postura no inventário</p>
                <p className="mt-0.5 text-sky-100/70">Escolha um Marco para iniciar uma jornada neste mascote. O item é consumido ao ativar.</p>
                <div className="mt-1.5 flex gap-1.5">
                  <select value={selectedTrainingMilestoneId} onChange={(event) => setSelectedTrainingMilestoneId(event.target.value)} disabled={pending} className="min-w-0 flex-1 rounded border border-slate-600 bg-slate-950 px-1.5 py-1 text-[10px] text-slate-100">
                    <option value="">Selecionar Marco…</option>
                    {trainingMilestoneItems.map((item) => <option key={item.id} value={item.id}>{item.name} ×{item.quantity}</option>)}
                  </select>
                  <button type="button" disabled={pending || !selectedTrainingMilestoneId} onClick={activateTrainingJourney} className="rounded bg-[#FFCB05] px-2 py-1 text-[10px] font-bold text-[#1A1A2E] disabled:opacity-40">
                    Ativar
                  </button>
                </div>
              </div>
                  )}
                  {!mascot.trainingJourney && trainingMilestoneItems.length === 0 && getUnlockedTrainingStances(mascot.unlockedStances ?? []).length === 0 && (
                    <p className="text-[10px] text-slate-500">Nenhuma postura especial conquistada ou Marco disponível.</p>
                  )}
                </div>
              )}
            </div>
            {/* Battle record */}
            {(mascot.battleWins > 0 || mascot.battleLosses > 0) && (
              <div className="text-[9px] text-slate-600">
                ⚔️ {mascot.battleWins}V {mascot.battleLosses}D em batalhas
              </div>
            )}
            {hatchedEggLabel && (
              <div className="flex items-center gap-1 text-[9px] text-slate-600" title={`Nasceu de ${hatchedEggLabel}`}>
                {originIcon
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={originIcon.url} alt={originIcon.label} className="h-3.5 w-3.5 shrink-0 object-contain" />
                  : <span>🥚</span>}
                Nasceu de {hatchedEggLabel}
              </div>
            )}
            {mascot.hatchedFromEggType === "LAB" && (mascot.labStars ?? 0) > 0 && (
              <div className="flex items-center gap-1.5 rounded-md border border-fuchsia-400/40 bg-fuchsia-500/10 px-1.5 py-0.5" title={`Mascote de Laboratório com ${mascot.labStars} de 5 estrelas`}>
                <span className="text-[11px] leading-none tracking-tight">
                  {[1, 2, 3, 4, 5].map((n) => <span key={n} className={n <= (mascot.labStars ?? 0) ? "text-amber-300 drop-shadow-[0_0_4px_rgba(252,211,77,0.8)]" : "text-slate-700"}>★</span>)}
                </span>
                <span className="text-[10px] font-bold text-fuchsia-200">{mascot.labStars}/5 estrelas</span>
              </div>
            )}

            {(arena ?? refuge) && (
              <div className={`mt-1 rounded-lg border px-2 py-1 text-[10px] ${(arena ?? refuge)!.tone}`}>
                <p className="font-semibold">{(arena ?? refuge)!.label}</p>
                <p className="text-[9px] opacity-80">{(arena ?? refuge)!.detail}</p>
              </div>
            )}

            {/* EXP bar */}
            <div className="space-y-0.5 pt-0.5">
              <div className="flex justify-between text-[9px] text-slate-600">
                <span>EXP</span><span>{localExp}/{expNeeded}</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-[#FFCB05] to-[#FFD700] transition-all" style={{ width: `${expPct}%` }} />
              </div>
            </div>
          </div>
        </div>

        {/* ── Barras de status ── */}
        <div className="rounded-xl border border-border/50 bg-slate-900/40 p-3 space-y-2.5">
          {/* Felicidade */}
          <div className="space-y-1">
            <div className="flex justify-between items-center text-[10px]">
              <span className="text-slate-500 flex items-center gap-1"><Heart size={9}/> Felicidade</span>
              <StatusPill label={HAPPINESS_LABEL[happinessStatus]} color={HAPPINESS_COLOR[happinessStatus]} size="sm" />
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full rounded-full transition-all"
                style={{
                  width: `${mascot.happiness}%`,
                  background: mascot.happiness >= 60 ? "#4ade80" : mascot.happiness >= 30 ? "#fb923c" : "#ef4444"
                }} />
            </div>
          </div>

          {/* Status em linha */}
          <div className="grid grid-cols-3 gap-1 text-center">
            <div className="rounded-lg bg-slate-800/60 py-1.5 px-1">
              <p className="text-[8px] text-slate-600 uppercase tracking-wide">Fome</p>
              <StatusPill label={HUNGER_LABEL[hungerStatus]} color={HUNGER_COLOR[hungerStatus]} size="sm" />
            </div>
            <div className="rounded-lg bg-slate-800/60 py-1.5 px-1">
              <p className="text-[8px] text-slate-600 uppercase tracking-wide">Humor</p>
              <span className={`text-[11px] font-semibold ${mascot.mood === "CONFIDENT" ? "text-[#FFCB05]" : "text-slate-300"}`}>
                {MOOD_LABEL[mascot.mood] ?? mascot.mood}
              </span>
            </div>
            <div className="rounded-lg bg-slate-800/60 py-1.5 px-1">
              <p className="text-[8px] text-slate-600 uppercase tracking-wide">Desafio</p>
              <StatusPill label={CHALLENGE_LABEL[challengeStatus]} color={CHALLENGE_COLOR[challengeStatus]} size="sm" />
            </div>
          </div>
        </div>

        {/* ── Buffs ativos ── */}
        {mascot.diseasedAt && <div className="rounded-xl border border-lime-400/30 bg-lime-400/[.08] px-3 py-2 text-xs text-lime-200"><strong>🤢 Doente · −40% em todos os atributos</strong><p className="mt-1 text-[10px] text-lime-100/70">Use um Antídoto para curar. A doença pode contagiar outros mascotes da sua conta.</p></div>}
        {mascot.activeBuffs.some(buff => buff.type !== "STAT_BOOST") && (
          <div className="flex flex-wrap gap-1.5">
            {mascot.activeBuffs.filter(buff => buff.type !== "STAT_BOOST").map((buff, i) => (
              buff.type === "XP_SHARE" || buff.type === "XP_SHARE_TEAM" ? (
                <XpShareBadge key={i} mascotId={mascot.id} />
              ) : (
                <ActiveBuffBadge key={i} type={buff.type} expiresAt={buff.expiresAt} />
              )
            ))}
          </div>
        )}

        {/* ── Stats ── */}
        {!compactView && <div className="space-y-1.5">
          {STATS.map(s => {
            const eventEggBonus = eventEggBonusForStat(s.key, mascot.eventBonusStat, mascot.eventBonusValue);
            const statTip = eventEggBonus
              ? `${s.tip} • Bônus de Ovo de Evento: +${eventEggBonus}. Este bônus já está incluído no valor final mostrado no card; ele não é somado novamente.`
              : s.tip;
            return (
            <Tip key={s.key} text={statTip} wide={Boolean(eventEggBonus)}>
              <div className="flex items-center gap-2">
                <span className="w-4 text-center text-xs shrink-0">{s.emoji}</span>
                <span className="w-16 text-[10px] text-slate-500 shrink-0">{s.label}</span>
                <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div className="h-full rounded-full bg-slate-500 transition-all" style={{ width: `${Math.min(100, Math.round((s.value / 250) * 100))}%` }} />
                </div>
                <span className={`min-w-[5.5rem] text-right text-[11px] font-bold tabular-nums shrink-0 ${mascot.diseasedAt ? "text-lime-300" : "text-slate-100"}`}>
                  {mascot.diseasedAt ? (
                    <><s className="mr-1 text-slate-600">{s.value}</s>{Math.max(1, Math.floor(s.value * 0.6))} <small className="text-rose-300">(−{s.value - Math.max(1, Math.floor(s.value * 0.6))})</small></>
                  ) : (
                    <>{s.value}{eventEggBonus && <small className="ml-1 inline-flex rounded border border-emerald-300/35 bg-emerald-400/10 px-1 py-px text-[10px] font-bold leading-none text-emerald-100">+{eventEggBonus}</small>}</>
                  )}
                </span>
                <Info size={9} className="text-slate-700 shrink-0" />
              </div>
            </Tip>
            );
          })}
          {(() => {
            const chance = criticalChance(mascot.statInstinct, mascot.statCharisma);
            const pctText = (Math.round(chance * 1000) / 10).toString().replace(".", ",");
            return (
              <Tip text={`Chance base de acerto crítico em combate: (Instinto ${mascot.statInstinct} + Carisma ${mascot.statCharisma}) ÷ 40 %, +30%, teto natural de 15,6%. Um crítico causa +15% de dano. Habilidades podem somar por cima (teto total 20%).`} wide>
                <div className="flex items-center gap-2">
                  <span className="w-4 text-center text-xs shrink-0">💥</span>
                  <span className="w-16 text-[10px] text-slate-500 shrink-0">Crítico</span>
                  <div className="flex-1" />
                  <span className="min-w-[5.5rem] text-right text-[11px] font-bold tabular-nums shrink-0 text-amber-200">{pctText}%</span>
                  <Info size={9} className="text-slate-700 shrink-0" />
                </div>
              </Tip>
            );
          })()}
        </div>}

        {/* ── Expedição ativa ── */}
        {expedition && (
          <div className="space-y-1.5">
            {shouldShowExpeditionStatus(claimable) && (
              <div className="flex items-center gap-2 rounded-xl border border-blue-500/20 bg-blue-500/5 px-3 py-2 text-xs text-blue-400">
                <MapPin size={12} className="shrink-0" />
                <span>
                  {(() => {
                    const mode = expedition.mode;
                    const modeLabel = mode === "TRAINING" ? "🏋️ Treinamento" : mode === "ITEMS" ? "📦 Itens" : mode === "VACATION" ? "🏖️ Férias" : "🗺 Padrão";
                    return <><strong className="text-blue-300">{modeLabel}</strong> — falta </>;
                  })()}
                  <ExpeditionCountdown finishAt={new Date(expedition.finishAt)} />
                </span>
              </div>
            )}
            {shouldShowExpeditionStatus(claimable) && <button type="button"
              onClick={() => { if (expedition.mode === "STANDARD" || expedition.mode === "TRAINING" || expedition.mode === "ITEMS") setExpeditionMode(expedition.mode); setShowLootPreview(true); }}
              className="w-full rounded-xl border border-border bg-slate-900/60 py-1.5 text-[11px] text-slate-400 hover:text-slate-200">
              🎁 Loot? Consultar chances de expedição
            </button>}
            {shouldShowExpeditionCancellation(claimable) && <button
              type="button"
              disabled={pending}
              onClick={() => {
                const vacation = expedition.mode === "VACATION";
                if (!confirm(vacation
                  ? "Cancelar as férias? O mascote volta sem recompensa e o Ticket de Férias não será devolvido."
                  : "Cancelar a expedição? O mascote volta sem recompensa.")) return;
                act(() => cancelExpeditionAction(expedition.id), vacation ? "Férias canceladas. O ticket não foi devolvido." : "Expedição cancelada.");
              }}
              className="w-full rounded-xl border border-red-500/20 bg-red-500/5 py-1.5 text-[11px] text-red-400 hover:bg-red-500/10 disabled:opacity-40"
            >
              ✕ {expedition.mode === "VACATION" ? "Cancelar férias (ticket não retorna)" : "Cancelar expedição (sem recompensa)"}
            </button>}
          </div>
        )}
        {claimable && expedition && (
          <button type="button" disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const r = await claimExpeditionAction(expedition.id);
                if (r.error) { toast.error(r.error); return; }
                // Atualiza os dados do próprio card (essencial no banco, cujo
                // detalhe é carregado sob demanda e não se refaz com router.refresh).
                onRefresh?.();
                if (r.result?.reward) {
                  const display = rewardToDisplay(r.result.reward as { type: string; eggType?: string; foodType?: string; quantity?: number; amount?: number; shopItemType?: string });
                  if (r.result.mode === "STANDARD" && r.result.expGained > 0) {
                    display.description += ` +${r.result.expGained.toLocaleString("pt-BR")} EXP aplicados ao mascote.`;
                  }
                  if (r.result.orderClue) display.orderClue = r.result.orderClue;
                  setExpeditionReward(display);
                  setExpeditionRewardPendingRefresh(true);
                } else {
                  router.refresh();
                }
              });
            }}
            className="w-full rounded-xl border border-[#FFCB05]/40 bg-[#FFCB05]/10 py-2 text-xs font-semibold text-[#FFCB05] hover:bg-[#FFCB05]/20 animate-pulse">
            🎁 Coletar presente da expedição!
          </button>
        )}

        {mascot.arenaState === "INJURED" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (!confirm("Usar Atendimento SUS por 10 ZC e colocar este mascote em repouso?")) return;
              act(() => healMascotSusAction(mascot.id), "Atendimento SUS concluido.");
            }}
            className="w-full rounded-xl border border-red-400/40 bg-red-500/10 py-2 text-xs font-bold text-red-200 hover:bg-red-500/20 disabled:opacity-40"
          >
            Atendimento SUS - 10 ZC
          </button>
        )}

        {/* ── Ações ── */}
        <div className="grid grid-cols-2 gap-1.5">
          <Tip text={!canPlay ? (localMood === "TIRED" ? "Está cansado demais" : localMood === "ANGRY" ? "Está bravo" : playOnCooldown ? "Brincar ainda está em cooldown" : "Indisponível agora") : mascot.isEquipped ? "Brincar aumenta felicidade e dá EXP. +50% EXP bônus de mascote ativo. Cooldown: 45 min." : localIsFavorite ? "Brincar aumenta felicidade e dá EXP. +25% EXP bônus de favorito. Cooldown: 45 min." : "Brincar aumenta felicidade e dá EXP base. Cooldown: 45 min."}>
            <button type="button" disabled={pending || !canPlay} onClick={() => handleInteract("PLAY")}
              className="flex w-full flex-col items-center justify-center rounded-xl border border-border py-2 text-xs font-medium text-slate-300 hover:border-slate-500 disabled:opacity-30 disabled:cursor-not-allowed">
              <span>⭐ Brincar</span>
              {playOnCooldown && <span className="text-[9px] text-slate-500 mt-0.5">{formatRemaining(playCooldownRemaining)}</span>}
            </button>
          </Tip>
          <Tip text={!canPet ? (localMood === "ANGRY" ? "Está bravo, não quer carinho" : petOnCooldown ? "Carinho ainda está em cooldown" : "Pode recusar o carinho agora") : `Carinho fortalece o vínculo gradualmente. Cooldown: 25 min. Menos intenso que brincar, mas cresce com o nível. Leal ganha bônus. Pode ser recusado por tímidos e bravos.`}>
            <button type="button" disabled={pending || !canPet} onClick={() => handleInteract("PET")}
              className="flex w-full flex-col items-center justify-center rounded-xl border border-border py-2 text-xs font-medium text-slate-300 hover:border-slate-500 disabled:opacity-30 disabled:cursor-not-allowed">
              <span className="flex items-center gap-1"><Heart size={12}/> Carinho</span>
              {petOnCooldown && <span className="text-[9px] text-slate-500 mt-0.5">{formatRemaining(petCooldownRemaining)}</span>}
            </button>
          </Tip>
          <Tip text={!canFeedFood ? (hungerStatus === "STUFFED" ? "Já está empanturrado" : "Sem comida no estoque") : "Comida sacia por mais tempo — funciona mesmo em expedição"}>
            <button type="button" disabled={pending || !canFeedFood} onClick={() => handleInteract("FEED_FOOD")}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border py-2 text-xs font-medium text-slate-300 hover:border-slate-500 disabled:opacity-30 disabled:cursor-not-allowed">
              <Utensils size={12}/> Comida
            </button>
          </Tip>
          <div className="flex items-stretch">
            <div className="min-w-0 flex-1">
              <Tip text={!canFeedSweet ? (hungerStatus === "STUFFED" ? "Já está empanturrado" : !hasSweet ? "Sem doces no estoque" : "Em expedição") : "Doce: bônus de EXP e anima o mascote. Use a seta para escolher o Doce Raro."}>
                <button type="button" disabled={pending || !canFeedSweet} onClick={() => handleInteract("FEED_SWEET")}
                  className="flex w-full items-center justify-center gap-1.5 rounded-l-xl border border-r-0 border-border py-2 text-xs font-medium text-slate-300 hover:border-slate-500 disabled:opacity-30 disabled:cursor-not-allowed">
                  <Candy size={12}/> Doce
                </button>
              </Tip>
            </div>
            <SweetKindMenu
              hasSweet={canFeedSweet}
              hasRareSweet={canFeedRareSweet}
              disabled={pending || (!canFeedSweet && !canFeedRareSweet)}
              onPick={(kind) => handleInteract(kind)}
            />
          </div>
        </div>

        {/* ── Expedição + Equipar/Desequipar ── */}
        <div className="flex gap-2">
          {!arenaLocked && !expedition && (
            <div className="flex-1 space-y-1.5">
              <div className="flex gap-1">
                {(["STANDARD", "TRAINING", "ITEMS"] as const).map(m => (
                  <button key={m} type="button" onClick={() => setExpeditionMode(m)}
                    className={`flex-1 rounded-lg border py-1 text-[10px] font-semibold transition-colors ${
                      expeditionMode === m
                        ? m === "TRAINING" ? "border-purple-500/40 bg-purple-500/10 text-purple-400" : m === "ITEMS" ? "border-green-500/40 bg-green-500/10 text-green-400" : "border-blue-500/40 bg-blue-500/10 text-blue-400"
                        : "border-border text-slate-500"
                    }`}>
                    {m === "TRAINING" ? "Treino" : m === "ITEMS" ? "Itens" : "Padrao"}
                  </button>
                ))}
              </div>
              {expeditionMode === "TRAINING" && (
                <p className="text-[9px] text-purple-400/80 leading-tight">
                  So EXP; sem itens/coins. EXP muito maior que o padrao.
                </p>
              )}
              {expeditionMode === "ITEMS" && (
                <p className="text-[9px] text-green-400/80 leading-tight">
                  So itens; comida, doces ou ovos. Nao gera EXP nem moedas.
                </p>
              )}
              <select
                value={expeditionDuration}
                onChange={e => setExpeditionDuration(e.target.value as ExpeditionDuration)}
                className="w-full rounded-lg border border-border bg-slate-900 px-2 py-1 text-[11px] text-slate-300 outline-none focus:border-blue-500/60"
              >
                {(Object.entries(EXPEDITION_DURATIONS) as [ExpeditionDuration, typeof EXPEDITION_DURATIONS[ExpeditionDuration]][])
                  .filter(([key]) => key !== "7d") // férias usa Ticket de Férias no painel de itens
                  .map(([key, v]) => (
                    <option key={key} value={key}>
                      {expeditionMode === "TRAINING"
                        ? `Treino ${v.label}`
                        : expeditionMode === "ITEMS"
                          ? `Itens ${v.label} - recompensas melhores${v.rewardBonus > 0 ? ` +${v.rewardBonus}%` : ""}`
                          : `Padrao ${v.label} - x${v.expMultiplier} EXP${v.rewardBonus > 0 ? ` +${v.rewardBonus}% loot` : ""}`}
                    </option>
                  ))}
              </select>
              <div className="flex gap-1.5">
                <button type="button" disabled={pending}
                  onClick={() => startTransition(async () => {
                    const response = await startExpeditionAction(mascot.id, expeditionDuration, expeditionMode);
                    if (response.error) {
                      setExpeditionStartError(response.error);
                      return;
                    }
                    const reduction = response.result?.agilityTimeReductionPct ?? 0;
                    toast.success(
                      `Expedição de ${EXPEDITION_DURATIONS[expeditionDuration].label} iniciada! Agilidade acelerará a segunda metade em ${reduction.toFixed(1).replace(".0", "")}% (${(reduction / 2).toFixed(1).replace(".0", "")}% do tempo total).`
                    );
                    router.refresh();
                  })}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl border py-1.5 text-[11px] font-medium disabled:opacity-40 ${
                    expeditionMode === "TRAINING"
                      ? "border-purple-500/30 bg-purple-500/10 text-purple-400 hover:bg-purple-500/20"
                      : expeditionMode === "ITEMS"
                        ? "border-green-500/30 bg-green-500/10 text-green-400 hover:bg-green-500/20"
                        : "border-blue-500/30 bg-blue-500/10 text-blue-400 hover:bg-blue-500/20"
                  }`}>
                  <MapPin size={12}/> {expeditionMode === "TRAINING" ? "Treinar" : expeditionMode === "ITEMS" ? "Buscar" : "Partir"}
                </button>
                <button type="button" onClick={() => { setLootPreviewDuration(expeditionDuration); setShowLootPreview(true); }}
                  className="rounded-xl border border-border bg-slate-900/60 px-2 py-1.5 text-[11px] text-slate-400 hover:text-slate-200">
                  Loot?
                </button>
              </div>
            </div>
          )}
          {!mascot.isEquipped && (
            <button type="button" disabled={pending || arenaLocked} onClick={handleEquip}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-[#FFCB05]/30 bg-[#FFCB05]/10 py-2 text-xs font-medium text-[#FFCB05] hover:bg-[#FFCB05]/20 disabled:opacity-40">
              <Swords size={12}/> Equipar
            </button>
          )}
          {mascot.isEquipped && (
            <button type="button" disabled={pending} onClick={() => act(() => unequipMascotAction(mascot.id), "Desequipado.")}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-600/40 bg-slate-800/40 py-2 text-xs font-medium text-slate-400 hover:bg-slate-700/40 disabled:opacity-40">
              Desequipar
            </button>
          )}
        </div>

        {/* ── Cadeia de evolução ── */}
        {(() => {
          const chain: { names: string[]; ids: number[]; level: number; primary: number }[] = [];
          let cur = mascot.pokemonId;
          while (true) {
            const evo = EVOLUTION_MAP.get(cur);
            if (!evo) break;
            const targets = evo.toOptions ?? [evo.to];
            chain.push({ names: targets.map(id => getEvoName(id)), ids: targets, level: evo.level, primary: evo.to });
            cur = evo.to;
          }
          if (chain.length === 0) return null;
          const nextEvo = chain[0];
          const canEvolveNow = !mascot.evolutionLocked && mascot.level >= nextEvo.level;
          return (
            <div className="rounded-xl border border-border/40 bg-slate-900/30 px-3 py-2 space-y-1.5">
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Evoluções</p>
              <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                <span className="text-slate-400">{name}</span>
                {chain.map((evo, i) => (
                  <span key={i} className="flex items-center gap-1.5">
                    <span className="text-slate-600">→</span>
                    <button type="button" onClick={() => setEvoPreview(evoPreview === i ? null : i)}
                      title="Ver sprite"
                      className={`font-semibold underline decoration-dotted underline-offset-2 hover:brightness-125 ${
                      evoPreview === i ? "text-sky-300" :
                      i === 0 && canEvolveNow ? "text-[#FFCB05]" :
                      i === 0 ? "text-slate-300" : "text-slate-500"
                    }`}>
                      {evo.names.length > 1
                        ? evo.names.join(" / ")
                        : evo.names[0]}
                      {evo.names.length > 1 && (
                        <span className="ml-1 text-[9px] font-normal opacity-70">(sorteio)</span>
                      )}
                    </button>
                    <span className={`text-[9px] rounded-full px-1.5 py-0.5 ${
                      i === 0 && canEvolveNow
                        ? "bg-[#FFCB05]/20 text-[#FFCB05] font-bold"
                        : "bg-slate-800 text-slate-600"
                    }`}>
                      Nv.{evo.level}
                    </span>
                  </span>
                ))}
              </div>
              {evoPreview !== null && chain[evoPreview] && (
                <div className="rounded-lg border border-sky-400/20 bg-gradient-to-b from-sky-500/10 to-transparent p-2">
                  <p className="mb-1.5 text-center text-[9px] text-slate-400">
                    {chain[evoPreview].ids.length > 1 ? "Pode evoluir para (sorteio):" : "Evolui para:"}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {chain[evoPreview].ids.map((id) => {
                      const card = (
                        <>
                          {/* Tamanho nativo do PNG (96px): 1:1 fica nítido; reduzir deixava borrado. */}
                          <img src={getStaticSpriteUrl(id)} alt={getEvoName(id)} loading="lazy"
                            className="h-24 w-24 object-contain drop-shadow-[0_0_10px_rgba(125,211,252,0.25)]" style={{ imageRendering: getMascotImageRendering(id) }} />
                          <span className="mt-1 w-full truncate text-center text-[11px] font-semibold text-slate-200">{getEvoName(id)}</span>
                          {id <= 1025 && <span className="text-[9px] text-sky-300/80">Ver na Pokédex →</span>}
                        </>
                      );
                      const cls = "flex w-28 flex-col items-center rounded-xl border border-white/5 bg-slate-800/60 px-1 py-2";
                      return id <= 1025 ? (
                        <Link key={id} href={`/pokedex?q=${id}`} className={`${cls} transition hover:border-sky-400/40 hover:bg-slate-800`}>{card}</Link>
                      ) : (
                        <div key={id} className={cls}>{card}</div>
                      );
                    })}
                  </div>
                </div>
              )}
              {mascot.evolutionLocked && (
                <p className="text-[9px] text-red-400">🔒 Evolução travada</p>
              )}
            </div>
          );
        })()}

        {/* ── Travar evolução ── */}
        <div className="flex items-center justify-between rounded-xl border border-border/40 bg-slate-900/30 px-3 py-2">
          <Tip text={mascot.evolutionLocked
            ? "Evolução bloqueada permanentemente. Não pode ser desfeito pelo jogador."
            : "Marque para impedir que este mascote evolua. Atenção: esta ação não pode ser desfeita."}>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mascot.evolutionLocked}
                disabled={pending || mascot.evolutionLocked}
                onChange={() => {
                  if (mascot.evolutionLocked) return;
                  if (!confirm(`Travar evolução de ${name}? Esta ação NÃO pode ser desfeita.`)) return;
                  act(() => toggleEvolutionLockAction(mascot.id, true), "Evolução travada permanentemente.");
                }}
                className="h-3.5 w-3.5 accent-red-500"
              />
              <span className={`text-[11px] font-semibold ${mascot.evolutionLocked ? "text-red-400" : "text-slate-400"}`}>
                {mascot.evolutionLocked ? "🔒 Evolução bloqueada" : "Travar evolução"}
              </span>
            </label>
          </Tip>
          {!mascot.evolutionLocked && (
            <span className="text-[9px] text-slate-600">⚠️ irreversível</span>
          )}
        </div>

        {/* ── Travar EXP ── */}
        <div className="flex items-center justify-between rounded-xl border border-border/40 bg-slate-900/30 px-3 py-2">
          <Tip text={mascot.expLocked
            ? "EXP bloqueada. Este mascote não ganha experiência de nenhuma fonte."
            : "Marque para impedir que este mascote ganhe EXP. Pode ser desativado a qualquer momento."}>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mascot.expLocked}
                disabled={pending}
                onChange={() => {
                  act(() => toggleExpLockAction(mascot.id, !mascot.expLocked),
                    mascot.expLocked ? "EXP desbloqueada." : "EXP travada.");
                }}
                className="h-3.5 w-3.5 accent-yellow-500"
              />
              <span className={`text-[11px] font-semibold ${mascot.expLocked ? "text-yellow-400" : "text-slate-400"}`}>
                {mascot.expLocked ? "🔒 EXP bloqueada" : "Travar EXP"}
              </span>
            </label>
          </Tip>
        </div>

        {/* ── Proteção contra transferência ── */}
        {!compactView && (
          <div className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 ${
            mascot.operationsLocked
              ? "border-emerald-500/30 bg-emerald-500/10"
              : "border-border/40 bg-slate-900/30"
          }`}>
            <div className="min-w-0">
              <p className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                mascot.operationsLocked ? "text-emerald-300" : "text-slate-300"
              }`}>
                {mascot.operationsLocked ? <Lock size={12} /> : <Unlock size={12} />}
                {mascot.primordialBoundPlayerId
                  ? "Vínculo primordial"
                  : mascot.operationsLocked ? "Mascote protegido" : "Proteção desativada"}
              </p>
              <p className="mt-0.5 text-[9px] leading-relaxed text-slate-500">
                {mascot.primordialBoundPlayerId
                  ? "Vinculado permanentemente à conta que utilizou a Pena Primordial. Não pode ser negociado nem reciclado."
                  : mascot.operationsLocked
                  ? "Não pode ser enviado ao Bazar nem utilizado no Laboratório."
                  : "Pode ser negociado no Bazar e utilizado no Laboratório."}
              </p>
            </div>
            <button
              type="button"
              disabled={pending || Boolean(mascot.primordialBoundPlayerId)}
              onClick={() => act(
                () => toggleMascotOperationsLockAction(mascot.id, !mascot.operationsLocked),
                mascot.operationsLocked ? "Proteção removida." : "Mascote protegido."
              )}
              className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[10px] font-bold transition disabled:opacity-40 ${
                mascot.operationsLocked
                  ? "border-slate-600 bg-slate-900 text-slate-300 hover:border-slate-500"
                  : "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              }`}
            >
              {mascot.primordialBoundPlayerId ? "Permanente" : mascot.operationsLocked ? "Desbloquear" : "Bloquear"}
            </button>
          </div>
        )}

        {/* ── Itens permanentes aplicados ── */}
        {!compactView && permanentItems.length > 0 && (
          <div className="space-y-1.5">
            <button type="button" onClick={() => setShowPermanentItems(value => !value)}
              className="w-full flex items-center justify-between text-[10px] font-semibold text-slate-500 uppercase tracking-wide hover:text-slate-300 transition-colors">
              <span>✨ Itens permanentes ({permanentItems.reduce((total, item) => total + item.quantity, 0)})</span>
              <span>{showPermanentItems ? "▲" : "▼"}</span>
            </button>
            {showPermanentItems && (
              <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-2 space-y-1.5">
                {permanentItems.map(item => (
                  <div key={item.key} className="flex items-center gap-2 rounded-lg border border-purple-500/15 bg-slate-900/35 px-2 py-1.5 text-[10px]">
                    <span className="text-base" aria-hidden>{item.emoji}</span>
                    <span className="min-w-0 flex-1 font-semibold text-slate-200">{item.label}</span>
                    <span className="shrink-0 rounded-full border border-purple-400/30 bg-purple-500/10 px-2 py-0.5 font-bold text-purple-300">
                      x{item.quantity}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Amigos e Rivais ── */}
        {!compactView && mascot.relations && mascot.relations.length > 0 && (
          <div className="space-y-1.5">
            <button type="button" onClick={() => setShowRelations(r => !r)}
              className="w-full flex items-center justify-between text-[10px] font-semibold text-slate-500 uppercase tracking-wide hover:text-slate-300 transition-colors">
              <span>
                💚 Amigos ({mascot.relations.filter(r => getRelationGroup(r) === "FRIEND").length})
                {" & "}
                👀 Conhecidos ({mascot.relations.filter(r => getRelationGroup(r) === "KNOWN").length})
                {" & "}
                😤 Rivais ({mascot.relations.filter(r => getRelationGroup(r) === "RIVAL").length})
              </span>
              <span>{showRelations ? "▲" : "▼"}</span>
            </button>
            {showRelations && (
              <div className="rounded-xl border border-border/40 bg-slate-900/30 p-2 space-y-1.5 max-h-48 overflow-y-auto">
                {mascot.relations.map(rel => {
                  const tier = getRelationTier(rel);
                  const group = getRelationGroup(rel);
                  const name_ = rel.mascotB.nickname ?? getPokemonName(rel.mascotB.pokemonId);
                  return (
                    <div key={rel.mascotB.id} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 border text-[10px] ${
                      group === "FRIEND" ? "border-green-500/20 bg-green-500/5" : group === "RIVAL" ? "border-red-500/20 bg-red-500/5" : "border-slate-500/20 bg-slate-500/5"
                    }`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={getSpriteUrl(rel.mascotB.pokemonId)} alt="" className="h-7 w-7 object-contain shrink-0" style={{ imageRendering: getMascotImageRendering(rel.mascotB.pokemonId) }} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-200 truncate">
                          {name_}
                          <span className="ml-1 font-mono text-[8px] text-[#FFCB05]">#{shortMascotCode(rel.mascotB.id)}</span>
                        </p>
                        <p className="text-slate-500 truncate">de {rel.mascotB.ownerName}</p>
                      </div>
                      <span className={`shrink-0 text-right text-[9px] font-semibold ${group === "FRIEND" ? "text-green-300" : group === "RIVAL" ? "text-red-300" : "text-slate-300"}`}>
                        <span className="block">{tier.emoji} {tier.label}</span>
                        <span className="block opacity-60">{tier.score > 0 ? "+" : ""}{tier.score} · {rel.interactionCount} interações</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Histórico de eventos ── */}
        {!compactView && events.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Histórico</p>
            <div className="space-y-1 max-h-28 overflow-y-auto">
              {events.slice(0, 8).map(ev => (
                <div key={ev.id} className="flex items-start gap-1.5 text-[10px] text-slate-500">
                  <span className="shrink-0">{ev.emoji}</span>
                  <span className="leading-snug">{ev.description}</span>
                  <span className="ml-auto shrink-0 text-slate-700">
                    {new Date(ev.createdAt).toLocaleDateString("pt-BR", { day:"2-digit", month:"2-digit" })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Admin tools ── */}
        {isAdmin && !compactView && (
          <div className="border-t border-border/40 pt-3 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#FFCB05]/60">⚡ Admin</p>
            {/* Trigger global de eventos sociais */}
            <button type="button" disabled={pending}
              onClick={() => startTransition(async () => {
                const r = await adminTriggerSocialEventsAction();
                if (r.error) toast.error(r.error);
                else {
                  const s = r.summary!;
                  toast.success(`Eventos sociais: ${s.battles} batalhas, ${s.friendships} amizades`);
                  router.refresh();
                }
              })}
              className="w-full rounded-lg border border-purple-500/30 bg-purple-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-purple-400 hover:bg-purple-500/20 disabled:opacity-50">
              🌐 Disparar Eventos Sociais (todos os mascotes)
            </button>
            <div className="flex flex-wrap gap-1.5">
              {expedition && (
                <button type="button" disabled={pending}
                  onClick={() => act(() => skipExpeditionAction(expedition.id), "Expedição pulada!")}
                  className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-[11px] font-semibold text-blue-400 hover:bg-blue-500/20">
                  ⏩ Pular expedição
                </button>
              )}
              <button type="button" disabled={pending}
                onClick={() => act(() => addExpAdminAction(mascot.id, Math.max(1, expToNext(mascot.level) - mascot.exp)), "EXP para próximo nível adicionada!")}
                className="rounded-lg border border-[#FFCB05]/30 bg-[#FFCB05]/10 px-2.5 py-1 text-[11px] font-semibold text-[#FFCB05] hover:bg-[#FFCB05]/20">
                ⬆ EXP p/ upar
              </button>
              <button type="button" disabled={pending}
                onClick={() => act(() => addExpAdminAction(mascot.id, 9999), "+9999 EXP adicionada!")}
                className="rounded-lg border border-slate-600/30 bg-slate-800/40 px-2.5 py-1 text-[11px] text-slate-400 hover:bg-slate-700/40">
                +9999 EXP
              </button>
            </div>

            {/* Admin: batalha/amizade com outro mascote */}
            {otherMascots.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] text-slate-600">Trigger vs outro mascote:</p>
                <div className="flex flex-wrap gap-1">
                  {otherMascots.map(other => (
                    <div key={other.id} className="flex gap-1">
                      <button type="button" disabled={pending}
                        onClick={() => act(() => adminBattleMascotsAction(mascot.id, other.id), `Batalha vs ${other.name}!`)}
                        className="rounded border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[10px] text-red-400 hover:bg-red-500/20">
                        ⚔️ {other.name}
                      </button>
                      <button type="button" disabled={pending}
                        onClick={() => act(() => adminFormFriendshipAction(mascot.id, other.id), `Amizade com ${other.name}!`)}
                        className="rounded border border-green-500/30 bg-green-500/10 px-2 py-0.5 text-[10px] text-green-400 hover:bg-green-500/20">
                        💚
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
    </>
  );
}
