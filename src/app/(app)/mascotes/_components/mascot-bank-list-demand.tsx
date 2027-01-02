"use client";
import { currentSeason } from "@/lib/season-mode";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Candy, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ChevronUp, Loader2, Search, Utensils } from "lucide-react";
import { toast } from "sonner";
import { SweetKindMenu, type SweetKind } from "./sweet-kind-menu";
import { getHungerStatus, getMascotRarity, getPokemonName, getPokemonTypes, MOOD_EMOJI, PERSONALITY_LABEL, RARITY_LABEL, shortMascotCode } from "@/lib/mascot-data";
import { TypeBadges } from "@/components/mascot/type-badges";
import { mascotOriginIcon, HUNGER_ICON_URL } from "@/lib/mascot-origin-icons";
import { getHatchedEggLabel } from "@/lib/egg-origin";
import { getMascotImageRendering, getPreferredSpriteUrl, type PlayerSpritePreferences } from "@/lib/sprite-preferences";
import { getBankMascotsPageAction, getMascotDetailAction } from "../actions";
import {
  MascotCard,
  clearPetted,
  clearPlayed,
  hydrateInteractionCooldown,
  isPetOnCooldown,
  isPlayOnCooldown,
  markPetted,
  markPlayed,
  petRemainingMs,
  playRemainingMs,
} from "./mascot-card";
import { queueMascotInteraction } from "./interaction-request-queue";
import { PerformanceTagPicker } from "./performance-tag-picker";
import type { BankMascot } from "./mascot-bank-list";
import { TYPE_LABELS_PT } from "@/lib/mascot-data";
import { buildFocusedMascotBankRequest } from "@/lib/mascot-bank-focus";
import type { TrainingMilestoneInventoryItem } from "@/lib/training-milestone-inventory";

type FullMascotData = NonNullable<Awaited<ReturnType<typeof getMascotDetailAction>>["data"]>;
type OcupFilter = "all" | "free" | "busy" | "expedition" | "refuge" | "bazar" | "arena" | "resting" | "injured" | "diseased" | "buff";
type BankMascotWithRoutine = BankMascot & { routine?: { status: string; locationType: string } | null };

const PAGE_SIZE = 9;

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

const TYPE_LABELS: Record<string, string> = TYPE_LABELS_PT;


const BANK_TYPE_OPTIONS = [
  "normal", "fire", "water", "grass", "electric", "psychic", "fighting",
  "dark", "steel", "dragon", "fairy", "ghost", "poison", "ground", "rock", "flying", "bug", "ice",
];

const OCUP_OPTIONS: { value: OcupFilter; label: string }[] = [
  { value: "all", label: "Todas situacoes" },
  { value: "free", label: "Livre" },
  { value: "busy", label: "Ocupado" },
  { value: "expedition", label: "Expedicao" },
  { value: "refuge", label: "No Refugio" },
  { value: "bazar", label: "No Bazar" },
  { value: "arena", label: "Na Arena" },
  { value: "resting", label: "Repouso" },
  { value: "injured", label: "Ferido" },
  { value: "diseased", label: "Doente" },
  { value: "buff", label: "Com bonus" },
];

function statNameColor(m: Pick<BankMascot, "statForce" | "statAgility" | "statCharisma" | "statInstinct" | "statVitality">) {
  const total = m.statForce + m.statAgility + m.statCharisma + m.statInstinct + m.statVitality;
  const gain = total - 50;
  if (gain >= 750) return "text-yellow-300";
  if (gain >= 350) return "text-purple-300";
  if (gain >= 100) return "text-blue-300";
  if (gain >= 1) return "text-green-300";
  return "text-slate-200";
}

function isBusy(mascot: BankMascot) {
  const routine = (mascot as BankMascotWithRoutine).routine;
  return (
    mascot.expeditions.length > 0 ||
    routine?.status === "ACTIVE" ||
    Boolean(mascot.diseasedAt) ||
    mascot.bazarListed ||
    mascot.arenaState !== "FREE" ||
    Boolean(mascot.restingUntil && new Date(mascot.restingUntil) > new Date()) ||
    mascot.buffs.length > 0
  );
}

function getOccupationChips(mascot: BankMascot) {
  const chips: { label: string; cls: string }[] = [];
  const routine = (mascot as BankMascotWithRoutine).routine;
  if (mascot.diseasedAt) chips.push({ label: "Doente", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/20" });
  if (mascot.expeditions.length > 0) chips.push({ label: "Expedicao", cls: "bg-blue-500/15 text-blue-300 border-blue-500/20" });
  if (routine?.status === "ACTIVE") chips.push({ label: `Refugio · ${({ GARDEN: "Horta", TRAINING: "Treino", REST: "Descanso", YARD: "Patio" } as Record<string, string>)[routine.locationType] ?? "Area publica"}`, cls: "bg-fuchsia-500/15 text-fuchsia-200 border-fuchsia-500/20" });
  if (mascot.bazarListed) chips.push({ label: "Bazar", cls: "bg-yellow-500/15 text-yellow-300 border-yellow-500/20" });
  if (mascot.arenaState === "ARENA") chips.push({ label: "Arena", cls: "bg-red-500/15 text-red-300 border-red-500/20" });
  if (mascot.arenaState === "RESTING") chips.push({ label: "Repouso", cls: "bg-sky-500/15 text-sky-300 border-sky-500/20" });
  if (mascot.arenaState === "INJURED") chips.push({ label: "Ferido", cls: "bg-orange-500/15 text-orange-300 border-orange-500/20" });
  if (mascot.arenaState === "FREE" && mascot.restingUntil && new Date(mascot.restingUntil) > new Date()) {
    const remMin = Math.ceil((new Date(mascot.restingUntil).getTime() - Date.now()) / 60_000);
    chips.push({ label: `Cooldown ${remMin}min`, cls: "bg-amber-500/15 text-amber-300 border-amber-500/20" });
  }
  return chips;
}

const PLAY_COOLDOWN_MS = 45 * 60 * 1000;
const PET_COOLDOWN_MS = 25 * 60 * 1000;

function QuickInteractButton({
  mascotId,
  type,
  label,
  lastInteractedAt,
  lastPlayedAt,
  lastPettedAt,
  socialCooldownUntil,
  inExpedition,
  onSuccess,
}: {
  mascotId: string;
  type: "PET" | "PLAY";
  label: string;
  lastInteractedAt: Date | null;
  lastPlayedAt?: Date | null;
  lastPettedAt?: Date | null;
  socialCooldownUntil: Date | null;
  inExpedition: boolean;
  onSuccess?: (type: "PET" | "PLAY", result: { happinessChange?: number; expGained?: number; newMood?: string }) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [playCooldownUntil, setPlayCooldownUntil] = useState<number | null>(null);
  const [petCooldownUntil, setPetCooldownUntil] = useState<number | null>(null);

  const serverPlayBase = lastPlayedAt;
  const serverPlayCooldownUntil = serverPlayBase ? new Date(serverPlayBase).getTime() + PLAY_COOLDOWN_MS : 0;
  const serverPetCooldownUntil = lastPettedAt ? new Date(lastPettedAt).getTime() + PET_COOLDOWN_MS : 0;
  const now = nowMs;
  const persistedPlayCooldownUntil = isPlayOnCooldown(mascotId, now) ? now + playRemainingMs(mascotId, now) : 0;
  const persistedPetCooldownUntil = isPetOnCooldown(mascotId, now) ? now + petRemainingMs(mascotId, now) : 0;
  const effectivePlayCooldownUntil = Math.max(serverPlayCooldownUntil, persistedPlayCooldownUntil, playCooldownUntil ?? 0);
  const effectivePetCooldownUntil = Math.max(serverPetCooldownUntil, persistedPetCooldownUntil, petCooldownUntil ?? 0);
  const socialBlocked = socialCooldownUntil ? new Date(socialCooldownUntil).getTime() > now : false;
  const playBlocked = type === "PLAY" && effectivePlayCooldownUntil > now;
  const petBlocked = type === "PET" && effectivePetCooldownUntil > now;
  const isDisabled = pending || inExpedition || socialBlocked || playBlocked || petBlocked;
  const hasActiveCooldown = playBlocked || petBlocked;

  useEffect(() => {
    hydrateInteractionCooldown(mascotId);
    setNowMs(Date.now());
  }, [mascotId]);

  useEffect(() => {
    if (!hasActiveCooldown) return;
    const iv = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(iv);
  }, [hasActiveCooldown]);

  const getTitle = () => {
    if (inExpedition) return "Em expedição";
    if (socialBlocked) return "Em cooldown social";
    if (playBlocked) {
      const rem = Math.ceil((effectivePlayCooldownUntil - now) / 60_000);
      return `Disponível em ${rem} min`;
    }
    if (petBlocked) {
      const rem = Math.ceil((effectivePetCooldownUntil - now) / 60_000);
      return `Disponível em ${rem} min`;
    }
    return undefined;
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const optimisticUntil = Date.now() + (type === "PLAY" ? PLAY_COOLDOWN_MS : PET_COOLDOWN_MS);
    if (type === "PLAY") {
      markPlayed(mascotId);
      setPlayCooldownUntil(optimisticUntil);
    } else {
      markPetted(mascotId);
      setPetCooldownUntil(optimisticUntil);
    }
    startTransition(async () => {
      try {
        await queueMascotInteraction(mascotId, type);
        onSuccess?.(type, { happinessChange: 0, expGained: 0 });
      } catch (error) {
        if (type === "PLAY") {
          clearPlayed(mascotId);
          setPlayCooldownUntil(null);
        } else {
          clearPetted(mascotId);
          setPetCooldownUntil(null);
        }
        toast.error(error instanceof Error ? error.message : "Falha ao registrar a interacao.");
      }
    });
  };

  return (
    <button
      type="button"
      disabled={isDisabled}
      onClick={handleClick}
      title={pending ? "Enviando para a fila segura do servidor..." : getTitle()}
      aria-label={pending ? `${label}: enviando para a fila do servidor` : label}
      className="rounded-lg border border-slate-700/60 bg-slate-800/60 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:border-[#FFCB05]/40 hover:text-[#FFCB05] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
    >
      {pending ? <Loader2 size={10} className="animate-spin inline" /> : label}
    </button>
  );
}

function QuickFeedButton({
  mascotId,
  type,
  label,
  icon,
  disabled,
  disabledReason,
  className = "",
}: {
  mascotId: string;
  type: "FEED_FOOD" | "FEED_SWEET" | "FEED_RARE_SWEET";
  label: string;
  icon: React.ReactNode;
  disabled: boolean;
  disabledReason?: string;
  className?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [accepted, setAccepted] = useState(false);
  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Mesma fila persistente do Carinho/Brincar: grava no dispositivo e envia em
    // lote. O clique não se perde mesmo fechando a aba, sem egress extra por clique.
    startTransition(async () => {
      try {
        await queueMascotInteraction(mascotId, type);
        setAccepted(true);
      } catch (error) {
        setAccepted(false);
        toast.error(error instanceof Error ? error.message : "Falha ao registrar a interacao.");
      }
    });
  };
  return (
    <button
      type="button"
      disabled={pending || disabled}
      onClick={handleClick}
      title={disabled ? disabledReason : accepted ? `${label}: enviado` : label}
      aria-label={label}
      className={`inline-flex items-center gap-1 rounded-lg border border-slate-700/60 bg-slate-800/60 px-2 py-1 text-[10px] font-semibold text-slate-300 transition-colors hover:border-[#FFCB05]/40 hover:text-[#FFCB05] disabled:cursor-not-allowed disabled:opacity-40 shrink-0 ${className}`}
    >
      {pending ? <Loader2 size={10} className="animate-spin" /> : icon} {label}
    </button>
  );
}

/** Enfileira a escolha da setinha na mesma fila durável do botão principal. */
async function queueSweet(mascotId: string, kind: SweetKind) {
  try {
    await queueMascotInteraction(mascotId, kind);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Falha ao registrar a interacao.");
  }
}

function BankRow({
  mascot,
  hasFood,
  hasSweet,
  hasRareSweet,
  isAdmin,
  spritePreferences,
  trainingMilestoneItems,
}: {
  mascot: BankMascot;
  hasFood: boolean;
  hasSweet: boolean;
  hasRareSweet: boolean;
  isAdmin: boolean;
  spritePreferences?: PlayerSpritePreferences | null;
  trainingMilestoneItems: TrainingMilestoneInventoryItem[];
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"basic" | "full">("basic");
  const [loading, startLoading] = useTransition();
  const [fullData, setFullData] = useState<FullMascotData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [localMood, setLocalMood] = useState(mascot.mood);
  useEffect(() => {
    setLocalMood(mascot.mood);
    setFullData(current => current ? { ...current, mood: mascot.mood, lastFedAt: mascot.lastFedAt } : current);
  }, [mascot.mood, mascot.lastFedAt]);
  const [localLastPlayedAt, setLocalLastPlayedAt] = useState<Date | null>(mascot.lastPlayedAt ?? null);
  const [localLastPettedAt, setLocalLastPettedAt] = useState<Date | null>(mascot.lastPettedAt ?? null);

  const fetchFull = useCallback(() => {
    startLoading(async () => {
      try {
        const res = await getMascotDetailAction(mascot.id);
        if (res.error || !res.data) {
          setLoadError(res.error ?? "Erro ao carregar.");
          return;
        }
        setFullData(res.data);
      } catch {
        setLoadError("Não foi possível carregar o mascote. Tente novamente.");
      }
    });
  }, [mascot.id]);

  const handleExpand = useCallback(() => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    // Recarrega a cada abertura: postura/tag salvas no card não podem voltar ao valor antigo do cache local.
    fetchFull();
  }, [fetchFull, open]);

  const name = mascot.nickname ?? mascot.speciesNameOverride ?? getPokemonName(mascot.pokemonId);
  const types = mascot.primaryTypeOverride ? [mascot.primaryTypeOverride, mascot.secondaryTypeOverride].filter(Boolean) as string[] : getPokemonTypes(mascot.pokemonId);
  const originIcon = mascotOriginIcon(mascot.hatchedFromEggType, mascot.hatchedFromEggOrigin);
  const hungry = ["HUNGRY", "STARVING"].includes(getHungerStatus(mascot.lastFedAt, false));
  const rarity = getMascotRarity(mascot.pokemonId);
  const chips = getOccupationChips(mascot);

  const inExpedition = mascot.expeditions.length > 0;
  const arenaLocked = mascot.arenaState === "ARENA" || mascot.arenaState === "INJURED";
  const chevron = loading
    ? <Loader2 size={15} className="shrink-0 animate-spin text-slate-500" />
    : open ? <ChevronUp size={15} className="shrink-0 text-slate-500" /> : <ChevronDown size={15} className="shrink-0 text-slate-500" />;
  const statusTag = chips.length === 0
    ? <span className="rounded border border-green-500/20 bg-green-500/10 px-1.5 py-px text-[9px] font-semibold text-green-400">Livre</span>
    : chips.map((chip) => (
        <span key={chip.label} className={`rounded border px-1.5 py-px text-[9px] font-semibold ${chip.cls}`}>{chip.label}</span>
      ));

  return (
    <div className="relative overflow-visible rounded-xl border border-border/50 bg-slate-950/40">
      <div className="flex flex-col gap-2 px-3 py-2.5 transition-colors hover:bg-slate-800/40 sm:flex-row sm:items-center sm:gap-3">
        {/* Nome / sprite / status (clicável para expandir) */}
        <div className="flex min-w-0 items-center gap-2 sm:flex-1">
          <button type="button" onClick={handleExpand} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={mascot.animatedSpriteUrlOverride || mascot.staticSpriteUrlOverride || getPreferredSpriteUrl(mascot.pokemonId, spritePreferences, { shiny: mascot.isShiny })}
              alt=""
              className={`${mascot.pokemonId >= 210001 && mascot.pokemonId <= 210008 ? "h-12 w-12" : "h-9 w-9"} shrink-0 object-contain ${mascot.isShiny ? "drop-shadow-[0_0_4px_rgba(250,204,21,0.6)]" : "opacity-80"}`}
              style={{ imageRendering: getMascotImageRendering(mascot.pokemonId) }}
              loading="lazy"
            />
            <span className="min-w-0 flex-1 space-y-0.5">
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className={`truncate text-sm font-semibold ${statNameColor(mascot)}`}>{name}</span>
                {originIcon && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img loading="lazy" decoding="async" src={originIcon.url} alt={originIcon.label} title={`Origem: ${originIcon.label}`} className="h-4 w-4 shrink-0 object-contain" />
                )}
                {mascot.hatchedFromEggType === "LAB" && mascot.labStars > 0 && (
                  <span className="shrink-0 rounded border border-fuchsia-400/40 bg-fuchsia-500/10 px-1 py-px text-[9px] font-black text-amber-300" title={`Laboratório: ${mascot.labStars} de 5 estrelas`}>★{mascot.labStars}</span>
                )}
                {hungry && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img loading="lazy" decoding="async" src={HUNGER_ICON_URL} alt="Com fome" title="Este mascote está com fome" className="h-4 w-4 shrink-0 object-contain" />
                )}
                <span className="shrink-0 font-mono text-[9px] text-slate-500" title={`Código único: #${shortMascotCode(mascot.id)}`}>#{shortMascotCode(mascot.id)}</span>
                {mascot.isShiny && <span className="text-[10px] text-yellow-300" title="Shiny">*</span>}
                {mascot.ivRating && (
                  <span
                    className={`shrink-0 inline-flex items-center rounded border px-1 py-px text-[8px] font-bold ${IV_RATING_STYLE[mascot.ivRating] ?? IV_RATING_STYLE.C}`}
                    title={`Análise: ranking ${mascot.ivRating}${typeof mascot.ivScore === "number" ? ` · ${mascot.ivScore}%` : ""}`}
                  >
                    {mascot.ivRating}{typeof mascot.ivScore === "number" ? ` ${mascot.ivScore}%` : ""}
                  </span>
                )}
                {rarity === "MEGA" && (
                  <span className="shrink-0 inline-flex items-center rounded border border-fuchsia-400/50 bg-fuchsia-500/15 px-1.5 py-px text-[8px] font-bold uppercase tracking-wide text-fuchsia-200">
                    Mega
                  </span>
                )}
                {/* Status (Livre, Repouso, Expedição...) ao lado do nome */}
                {statusTag}
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-slate-500">Nv.{mascot.level}</span>
                <TypeBadges types={types} />
                <span className="text-[10px] text-slate-600">{MOOD_EMOJI[localMood] ?? "-"} {localMood}</span>
              </span>
            </span>
          </button>
          {/* Chevron no mobile (ao lado do nome) */}
          <button type="button" onClick={handleExpand} className="shrink-0 self-start pt-0.5 sm:hidden" aria-label={open ? "Recolher" : "Expandir"}>
            {chevron}
          </button>
        </div>

        {/* Ações rápidas — à direita no PC, abaixo no celular */}
        <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:justify-end">
          <PerformanceTagPicker mascotId={mascot.id} initial={mascot.performanceTag ?? "NEUTRO"} size="sm" align="right" />
          <QuickInteractButton
            mascotId={mascot.id}
            type="PET"
            label="🤗 Carinho"
            lastInteractedAt={mascot.lastInteractedAt}
            lastPlayedAt={localLastPlayedAt}
            lastPettedAt={localLastPettedAt}
            socialCooldownUntil={mascot.socialCooldownUntil}
            inExpedition={inExpedition}
            onSuccess={(_, result) => {
              const now = new Date();
              setLocalLastPettedAt(now);
              if (result.newMood) setLocalMood(result.newMood);
              setFullData((current) => current ? {
                ...current,
                happiness: Math.min(100, current.happiness + (result.happinessChange ?? 0)),
                exp: current.exp + (result.expGained ?? 0),
                mood: result.newMood ?? current.mood,
                lastPettedAt: now,
                lastInteractedAt: now,
              } : current);
            }}
          />
          <QuickInteractButton
            mascotId={mascot.id}
            type="PLAY"
            label="🎮 Brincar"
            lastInteractedAt={mascot.lastInteractedAt}
            lastPlayedAt={localLastPlayedAt}
            lastPettedAt={localLastPettedAt}
            socialCooldownUntil={mascot.socialCooldownUntil}
            inExpedition={inExpedition}
            onSuccess={(_, result) => {
              const now = new Date();
              setLocalLastPlayedAt(now);
              if (result.newMood) setLocalMood(result.newMood);
              setFullData((current) => current ? {
                ...current,
                happiness: Math.min(100, current.happiness + (result.happinessChange ?? 0)),
                exp: current.exp + (result.expGained ?? 0),
                mood: result.newMood ?? current.mood,
                lastPlayedAt: now,
                lastInteractedAt: now,
              } : current);
            }}
          />
          <QuickFeedButton
            mascotId={mascot.id}
            type="FEED_FOOD"
            label="Comida"
            icon={<Utensils size={11} />}
            disabled={!hasFood || arenaLocked}
            disabledReason={!hasFood ? "Sem comida no estoque" : "Indisponível (arena/ferido)"}
          />
          <div className="flex shrink-0 items-stretch">
            <QuickFeedButton
              mascotId={mascot.id}
              type="FEED_SWEET"
              label="Doce"
              icon={<Candy size={11} />}
              disabled={!hasSweet || arenaLocked || inExpedition}
              disabledReason={!hasSweet ? "Sem doces no estoque" : inExpedition ? "Em expedição" : "Indisponível (arena/ferido)"}
              className="rounded-r-none"
            />
            <SweetKindMenu
              size="sm"
              hasSweet={hasSweet}
              hasRareSweet={hasRareSweet}
              disabled={arenaLocked || inExpedition || (!hasSweet && !hasRareSweet)}
              onPick={(kind) => void queueSweet(mascot.id, kind)}
            />
          </div>
          {/* Chevron no PC (final da fila de ações) */}
          <button type="button" onClick={handleExpand} className="hidden shrink-0 self-center sm:block" aria-label={open ? "Recolher" : "Expandir"}>
            {chevron}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-border/40 bg-slate-900/30">
          {loadError && <p className="px-4 py-3 text-xs text-red-400">{loadError}</p>}
          {!fullData && !loadError && (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
              <Loader2 size={14} className="animate-spin" /> Carregando dados do mascote...
            </div>
          )}
          {fullData && (
            <>
              <div className="flex items-center gap-2 px-3 pb-1 pt-3">
                <button
                  type="button"
                  onClick={() => setView("basic")}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${view === "basic" ? "border border-[#FFCB05]/30 bg-[#FFCB05]/15 text-[#FFCB05]" : "border border-transparent text-slate-500 hover:text-slate-300"}`}
                >
                  Basico
                </button>
                <button
                  type="button"
                  onClick={() => setView("full")}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${view === "full" ? "border border-slate-600 bg-slate-700 text-slate-200" : "border border-transparent text-slate-500 hover:text-slate-300"}`}
                >
                  Completo
                </button>
              </div>
              <div className="px-2 pb-2">
                <MascotCard
                  mascot={{ ...fullData, hasFood, hasSweet, hasRareSweet, lastPlayedAt: localLastPlayedAt, lastPettedAt: localLastPettedAt }}
                  isAdmin={isAdmin}
                  compactView={view === "basic"}
                  onRefresh={fetchFull}
                  spritePreferences={spritePreferences}
                  trainingMilestoneItems={trainingMilestoneItems}
                />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function MascotBankList({
  mascots,
  totalCount,
  hasFood,
  hasSweet,
  hasRareSweet = false,
  isAdmin,
  spritePreferences,
  trainingMilestoneItems = [],
  xpShareHolder = null,
}: {
  mascots: BankMascot[];
  totalCount?: number;
  hasFood: boolean;
  hasSweet: boolean;
  hasRareSweet?: boolean;
  isAdmin: boolean;
  spritePreferences?: PlayerSpritePreferences | null;
  trainingMilestoneItems?: TrainingMilestoneInventoryItem[];
  xpShareHolder?: { id: string; pokemonId: number; name: string; isFeatured: boolean; shareType: string } | null;
}) {
  const [rows, setRows] = useState<BankMascot[]>(mascots);
  const confirmedFeeds = useRef(new Map<string, number>());
  useEffect(() => {
    const onFed = (event: Event) => {
      const detail = (event as CustomEvent<{ mascotIds: string[]; fedAt: number; happinessGain: number }>).detail;
      if (!detail?.mascotIds) return;
      const ids = new Set(detail.mascotIds);
      for (const id of ids) confirmedFeeds.current.set(id, detail.fedAt);
      setRows(current => current.map(m => ids.has(m.id) ? {
        ...m, lastFedAt: new Date(detail.fedAt), mood: "HAPPY",
      } : m));
    };
    window.addEventListener("mascots-fed", onFed);
    return () => window.removeEventListener("mascots-fed", onFed);
  }, []);
  const [knownTotal, setKnownTotal] = useState(totalCount ?? mascots.length);
  // Estoque de comida/doce reativo: desabilita os botões quando a última unidade acaba.
  const [foodAvailable, setFoodAvailable] = useState(hasFood);
  const [sweetAvailable, setSweetAvailable] = useState(hasSweet);
  const [rareSweetAvailable, setRareSweetAvailable] = useState(hasRareSweet);
  useEffect(() => { setFoodAvailable(hasFood); }, [hasFood]);
  useEffect(() => { setSweetAvailable(hasSweet); }, [hasSweet]);
  useEffect(() => { setRareSweetAvailable(hasRareSweet); }, [hasRareSweet]);
  useEffect(() => {
    const onInventory = (event: Event) => {
      const detail = (event as CustomEvent<{ type: "FEED_FOOD" | "FEED_SWEET" | "FEED_RARE_SWEET"; remaining: number }>).detail;
      if (!detail) return;
      if (detail.type === "FEED_FOOD") setFoodAvailable(detail.remaining > 0);
      if (detail.type === "FEED_SWEET") setSweetAvailable(detail.remaining > 0);
      if (detail.type === "FEED_RARE_SWEET") setRareSweetAvailable(detail.remaining > 0);
    };
    window.addEventListener("mascot-food-inventory", onInventory);
    return () => window.removeEventListener("mascot-food-inventory", onInventory);
  }, []);
  const [search, setSearch] = useState("");
  const [ocup, setOcup] = useState<OcupFilter>("all");
  const [typeFilter, setTypeFilter] = useState("");
  const [rankFilter, setRankFilter] = useState("");
  const [perfFilter, setPerfFilter] = useState("");
  const [rarityFilter, setRarityFilter] = useState("");
  const [personalityFilter, setPersonalityFilter] = useState("");
  const [originFilter, setOriginFilter] = useState("");
  const [seasonFilter, setSeasonFilter] = useState("");
  const [sortMode, setSortMode] = useState<"default" | "duplicates" | "total" | "force" | "agility" | "charisma" | "instinct" | "vitality">("default");
  const [originTypes, setOriginTypes] = useState<string[]>([]);
  const [hasUnknownOrigin, setHasUnknownOrigin] = useState(false);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingPage, startPageLoad] = useTransition();
  const requestSequence = useRef(0);

  const loadPage = useCallback((nextPage: number, focusMascotId?: string) => {
    const safeNextPage = Math.max(1, nextPage);
    const requestId = ++requestSequence.current;
    setLoadError(null);
    startPageLoad(async () => {
      try {
        const res = await getBankMascotsPageAction(focusMascotId ? buildFocusedMascotBankRequest(focusMascotId) : {
          page: safeNextPage,
          search,
          type: typeFilter,
          ocup,
          rank: rankFilter,
          perf: perfFilter,
          rarity: rarityFilter,
          personality: personalityFilter,
          origin: originFilter,
          season: seasonFilter,
          sort: sortMode,
        });
        // Uma resposta antiga nao pode sobrescrever uma busca digitada depois.
        if (requestId !== requestSequence.current) return;
        if (res.error || !res.data) {
          setLoadError(res.error ?? "Erro ao carregar banco de mascotes.");
          return;
        }
        setRows(res.data.mascots.map(mascot => {
          const confirmed = confirmedFeeds.current.get(mascot.id);
          if (confirmed && (!mascot.lastFedAt || new Date(mascot.lastFedAt).getTime() < confirmed)) {
            return { ...mascot, lastFedAt: new Date(confirmed), mood: "HAPPY" };
          }
          confirmedFeeds.current.delete(mascot.id);
          return mascot;
        }));
        setKnownTotal(res.data.total);
        setPage(res.data.page);
        setPageInput("");
        if (res.data.originTypes) setOriginTypes(res.data.originTypes);
        setHasUnknownOrigin(Boolean(res.data.hasUnknownOrigin));
      } catch {
        if (requestId === requestSequence.current) setLoadError("Não foi possível carregar o banco. Tente novamente.");
      }
    });
  }, [ocup, search, typeFilter, rankFilter, perfFilter, rarityFilter, personalityFilter, originFilter, seasonFilter, sortMode]);


  // Pesquisa enquanto o nome e digitado. O pequeno atraso evita uma chamada
  // por tecla e elimina a necessidade de lembrar de pressionar Enter.
  useEffect(() => {
    const timer = window.setTimeout(() => loadPage(1), 350);
    return () => window.clearTimeout(timer);
  }, [search, loadPage]);

  // Mascote recém-nascido aparece no banco sem recarregar a página.
  useEffect(() => {
    const onHatched = () => loadPage(page);
    window.addEventListener("mascot-hatched", onHatched);
    return () => window.removeEventListener("mascot-hatched", onHatched);
  }, [loadPage, page]);

  const totalPages = Math.max(1, Math.ceil(knownTotal / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const busyCount = rows.filter((mascot) => isBusy(mascot)).length;
  const freeCount = rows.length - busyCount;
  const isInitialLoading = loadingPage && rows.length === 0;
  const locateXpShareHolder = () => {
    if (!xpShareHolder || xpShareHolder.isFeatured) return;
    setSearch(""); setOcup("all"); setTypeFilter(""); setRankFilter(""); setPerfFilter("");
    setRarityFilter(""); setPersonalityFilter(""); setOriginFilter(""); setSeasonFilter(""); setSortMode("default");
    loadPage(1, xpShareHolder.id);
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-300">
          Banco de mascotes
          <span className="ml-2 text-[10px] font-normal text-slate-500">
            ({rows.length > 0 ? `${rows.length} de ${knownTotal}` : knownTotal})
          </span>
          {freeCount > 0 && <span className="ml-1.5 text-[10px] font-normal text-green-500/70">{freeCount} livres nesta pagina</span>}
          {busyCount > 0 && <span className="ml-1 text-[10px] font-normal text-slate-600">- {busyCount} ocupados nesta pagina</span>}
        </h2>
        {loadingPage && (
          <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
            <Loader2 size={11} className="animate-spin" /> carregando
          </span>
        )}
      </div>

      <p className="rounded-xl border border-slate-700/50 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-500">
        Para economizar dados, o banco carrega sob demanda em paginas pequenas. Favoritos e companheiro continuam completos.
      </p>

      {xpShareHolder && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-[11px] text-cyan-100">
          <span>📡 {xpShareHolder.shareType === "XP_SHARE_TEAM" ? "Compartilhador Geral" : "Compartilhador de XP"} equipado em <b>{xpShareHolder.name}</b>.</span>
          {xpShareHolder.isFeatured ? <span className="text-cyan-300">Visível nos Destaques acima.</span> : (
            <button type="button" onClick={locateXpShareHolder} disabled={loadingPage} className="rounded-lg border border-cyan-300/40 bg-cyan-400/10 px-2 py-1 font-bold text-cyan-100 hover:bg-cyan-400/20 disabled:opacity-40">Localizar no banco</button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 pb-1">
        <div className="relative shrink-0">
          <Search size={10} className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") loadPage(1); }}
            placeholder="Buscar"
            className="w-20 rounded-lg border border-border bg-slate-900 py-1 pl-5 pr-1.5 text-[10px] text-slate-100 outline-none placeholder:text-slate-600 focus:border-[#FFCB05]"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.target.value)}
          className="shrink-0 rounded-lg border border-border bg-slate-900 px-1.5 py-1 text-[10px] text-slate-300 outline-none focus:border-[#FFCB05]"
        >
          <option value="">Todos os tipos</option>
          {BANK_TYPE_OPTIONS.map((type) => <option key={type} value={type}>{TYPE_LABELS[type] ?? type}</option>)}
        </select>
        <select
          value={ocup}
          onChange={(event) => setOcup(event.target.value as OcupFilter)}
          className="shrink-0 rounded-lg border border-border bg-slate-900 px-1.5 py-1 text-[10px] text-slate-300 outline-none focus:border-[#FFCB05]"
        >
          {OCUP_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <select
          value={rankFilter}
          onChange={(event) => setRankFilter(event.target.value)}
          className="shrink-0 rounded-lg border border-border bg-slate-900 px-1.5 py-1 text-[10px] text-slate-300 outline-none focus:border-[#FFCB05]"
        >
          <option value="">Análise</option>
          <option value="analyzed">Analisados</option>
          <option value="unanalyzed">Não analisados</option>
          {["SSS", "SS", "S", "A", "B", "C", "D", "E"].map((r) => (
            <option key={r} value={r}>Rank {r}</option>
          ))}
        </select>
        <select
          value={perfFilter}
          onChange={(event) => setPerfFilter(event.target.value)}
          className="shrink-0 rounded-lg border border-border bg-slate-900 px-1.5 py-1 text-[10px] text-slate-300 outline-none focus:border-[#FFCB05]"
        >
          <option value="">Desempenho: todos</option>
          <option value="FORTE">💪 Forte</option>
          <option value="NEUTRO">⚖️ Neutro</option>
          <option value="RUIM">👎 Ruim</option>
          <option value="PESSIMO">🗑️ Péssimo</option>
        </select>
        <select
          value={rarityFilter}
          onChange={(event) => setRarityFilter(event.target.value)}
          className="shrink-0 rounded-lg border border-border bg-slate-900 px-1.5 py-1 text-[10px] text-slate-300 outline-none focus:border-[#FFCB05]"
        >
          <option value="">Raridade: todas</option>
          {(["MEGA", "LEGENDARY", "MYTHICAL", "ULTRA_BEAST", "PSEUDO_LEGENDARY", "PARADOX"] as const).map((r) => (
            <option key={r} value={r}>{RARITY_LABEL[r]}</option>
          ))}
          <option disabled>──────────</option>
          <option value="SHINY">✦ Shiny</option>
        </select>
        <select
          value={personalityFilter}
          onChange={(event) => setPersonalityFilter(event.target.value)}
          className="shrink-0 rounded-lg border border-border bg-slate-900 px-1.5 py-1 text-[10px] text-slate-300 outline-none focus:border-[#FFCB05]"
        >
          <option value="">Personalidade: todas</option>
          {Object.entries(PERSONALITY_LABEL).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
        {(originTypes.length > 0 || hasUnknownOrigin) && (
          <select
            value={originFilter}
            onChange={(event) => setOriginFilter(event.target.value)}
            className="shrink-0 rounded-lg border border-border bg-slate-900 px-1.5 py-1 text-[10px] text-slate-300 outline-none focus:border-[#FFCB05]"
          >
            <option value="">Toda origem de ovo</option>
            {originTypes.map((t) => (
              <option key={t} value={t}>{getHatchedEggLabel(t, null) ?? t}</option>
            ))}
            {hasUnknownOrigin && <option value="__none__">Sem origem registrada</option>}
          </select>
        )}
        <select
          aria-label="Filtrar por temporada"
          value={seasonFilter}
          onChange={(event) => setSeasonFilter(event.target.value)}
          className="shrink-0 rounded-lg border border-border bg-slate-900 px-1.5 py-1 text-[10px] text-slate-300 outline-none focus:border-[#FFCB05]"
        >
          <option value="">Temporada: todas</option>
          {Array.from({ length: currentSeason() }, (_, i) => <option key={i} value={i + 1}>Temporada {i + 1}</option>)}
        </select>
        <select
          value={sortMode}
          onChange={(event) => setSortMode(event.target.value as typeof sortMode)}
          className="shrink-0 rounded-lg border border-border bg-slate-900 px-1.5 py-1 text-[10px] text-slate-300 outline-none focus:border-[#FFCB05]"
        >
          <option value="default">Nível (status geral desempata)</option>
          <option value="total">Status geral</option>
          <option value="force">Força</option>
          <option value="agility">Agilidade</option>
          <option value="charisma">Carisma</option>
          <option value="instinct">Instinto</option>
          <option value="vitality">Vitalidade</option>
          <option value="duplicates">Agrupar repetidos</option>
        </select>
        <button
          type="button"
          onClick={() => loadPage(1)}
          disabled={loadingPage}
          className="shrink-0 rounded-lg border border-[#FFCB05]/40 bg-[#FFCB05]/10 px-2 py-1.5 text-[11px] font-semibold text-[#FFCB05] transition-colors hover:bg-[#FFCB05]/15 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Aplicar
        </button>
      </div>

      {loadError && (
        <p className="rounded-xl border border-red-500/30 bg-red-950/20 px-3 py-2 text-xs text-red-300">{loadError}</p>
      )}

      {isInitialLoading ? (
        <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
          <Loader2 size={14} className="animate-spin" /> Carregando banco de mascotes...
        </div>
      ) : rows.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-600">Nenhum mascote encontrado.</p>
      ) : (
        <div className="space-y-1">
          {rows.map((mascot) => (
            <BankRow
              key={mascot.id}
              mascot={mascot}
              hasFood={foodAvailable}
              hasSweet={sweetAvailable}
              hasRareSweet={rareSweetAvailable}
              isAdmin={isAdmin}
              spritePreferences={spritePreferences}
              trainingMilestoneItems={trainingMilestoneItems}
            />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
          <button
            type="button" title="Primeira página"
            disabled={safePage <= 1 || loadingPage}
            onClick={() => loadPage(1)}
            className="flex items-center rounded-xl border border-border bg-slate-900 px-2 py-1.5 text-xs text-slate-400 transition-colors hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronsLeft size={13} />
          </button>
          <button
            type="button"
            disabled={safePage <= 1 || loadingPage}
            onClick={() => loadPage(safePage - 1)}
            className="flex items-center gap-1 rounded-xl border border-border bg-slate-900 px-3 py-1.5 text-xs text-slate-400 transition-colors hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft size={12} /> Anterior
          </button>
          <span className="text-xs text-slate-500">
            Pág. <span className="font-semibold text-slate-300">{safePage}</span> de{" "}
            <span className="font-semibold text-slate-300">{totalPages}</span>
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages || loadingPage}
            onClick={() => loadPage(safePage + 1)}
            className="flex items-center gap-1 rounded-xl border border-border bg-slate-900 px-3 py-1.5 text-xs text-slate-400 transition-colors hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Próxima <ChevronRight size={12} />
          </button>
          <button
            type="button" title="Última página"
            disabled={safePage >= totalPages || loadingPage}
            onClick={() => loadPage(totalPages)}
            className="flex items-center rounded-xl border border-border bg-slate-900 px-2 py-1.5 text-xs text-slate-400 transition-colors hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronsRight size={13} />
          </button>
          {/* Ir para página específica */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const n = parseInt(pageInput, 10);
              if (!Number.isNaN(n)) loadPage(Math.max(1, Math.min(totalPages, n)));
            }}
            className="flex items-center gap-1"
          >
            <input
              type="number" min={1} max={totalPages} inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
              placeholder="Ir p/…"
              className="w-16 rounded-xl border border-border bg-slate-900 px-2 py-1.5 text-center text-xs text-slate-100 outline-none placeholder:text-slate-600 focus:border-[#FFCB05]"
            />
            <button
              type="submit"
              disabled={loadingPage || !pageInput}
              className="rounded-xl border border-[#FFCB05]/40 bg-[#FFCB05]/10 px-2.5 py-1.5 text-xs font-semibold text-[#FFCB05] transition-colors hover:bg-[#FFCB05]/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Ir
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
