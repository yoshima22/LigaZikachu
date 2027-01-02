"use client";

import { useSeasonFilter } from "@/components/season-filter";
import { useState, useTransition, useEffect, useCallback, useMemo } from "react";
import { LabStarsBadge } from "@/components/mascot/lab-stars-badge";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search, X, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { COMBAT_ROLE_OPTIONS, selectableCombatRoleOptions, getCombatRoleLabel, recommendCombatRole, defaultCombatRoleFor, normalizeCombatRole, type CombatRole } from "@/lib/combat-roles";
import { getSpriteUrl, getPokemonName, mascotPrimaryType, mascotTypes, TYPE_ADVANTAGE } from "@/lib/mascot-data";
import { addMascotToArenaTeamAction, createArenaTeamAction } from "../actions";
import { listWeeklyPresetsAction, saveWeeklyPresetAction, deleteWeeklyPresetAction } from "@/app/(app)/combates/liga-semanal/actions";
import { CombatRoleHelpButton } from "@/components/combat-role-help";
import { TRAINING_ABILITY_ROOM } from "@/lib/arena-z-training";
import { availableAbilities, resolveAbilitySlug, sortByAbilityOrder } from "@/lib/abilities";
import { AbilityAllocator } from "@/components/ability-lineup";
import { TeamCombatAnalysisButton } from "@/components/team-combat-analysis";

export interface ValidMascot {
  id: string;
  season?: number;
  pokemonId: number;
  hatchedFromEggType?: string | null;
  labStars?: number;
  primaryTypeOverride?: string | null;
  secondaryTypeOverride?: string | null;
  nickname: string | null;
  level: number;
  statForce: number;
  statAgility: number;
  statVitality: number;
  statInstinct: number;
  statCharisma: number;
  preferredCombatRole?: string | null;
  unlockedStances?: string[];
  abilityChoice?: string | null;
  hiddenAbilityUnlocked?: boolean;
  arenaState: string;
  restingUntil: string | null;
  arenaEntryCooldownUntil: string | null;
}

const MAX_MASCOTS = 6;

const ARENA_ROOM_OPTIONS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
type ArenaRoomLevel = typeof ARENA_ROOM_OPTIONS[number];

type SortKey = "level_desc" | "level_asc" | "stats_desc" | "name_asc";
type FilterKey = "available" | "cooldown" | "all";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "level_desc", label: "Nível ↓" },
  { value: "level_asc",  label: "Nível ↑" },
  { value: "stats_desc", label: "Stats ↓" },
  { value: "name_asc",   label: "Nome A→Z" },
];

// Cores por tipo
const TYPE_COLORS: Record<string, string> = {
  fire:     "bg-orange-500/20 text-orange-300 border-orange-500/40",
  water:    "bg-blue-500/20 text-blue-300 border-blue-500/40",
  grass:    "bg-green-500/20 text-green-300 border-green-500/40",
  electric: "bg-yellow-400/20 text-yellow-300 border-yellow-400/40",
  psychic:  "bg-pink-500/20 text-pink-300 border-pink-500/40",
  ghost:    "bg-purple-600/20 text-purple-300 border-purple-600/40",
  dragon:   "bg-indigo-500/20 text-indigo-300 border-indigo-500/40",
  fighting: "bg-red-600/20 text-red-300 border-red-600/40",
  ground:   "bg-amber-600/20 text-amber-300 border-amber-600/40",
  rock:     "bg-stone-500/20 text-stone-300 border-stone-500/40",
  ice:      "bg-cyan-400/20 text-cyan-300 border-cyan-400/40",
  poison:   "bg-violet-500/20 text-violet-300 border-violet-500/40",
  bug:      "bg-lime-500/20 text-lime-300 border-lime-500/40",
  flying:   "bg-sky-400/20 text-sky-300 border-sky-400/40",
  dark:     "bg-slate-600/30 text-slate-300 border-slate-600/50",
  steel:    "bg-slate-400/20 text-slate-200 border-slate-400/40",
  fairy:    "bg-rose-400/20 text-rose-300 border-rose-400/40",
  normal:   "bg-slate-700/30 text-slate-400 border-slate-700/40",
};

const TYPE_LABELS: Record<string, string> = {
  fire: "Fogo", water: "Água", grass: "Planta", electric: "Elétrico",
  psychic: "Psíquico", ghost: "Fantasma", dragon: "Dragão", fighting: "Lutador",
  ground: "Terra", rock: "Pedra", ice: "Gelo", poison: "Veneno",
  bug: "Inseto", flying: "Voador", dark: "Sombrio", steel: "Metal",
  fairy: "Fada", normal: "Normal",
};

function TypeBadge({ type, small = false }: { type: string; small?: boolean }) {
  const cls = TYPE_COLORS[type] ?? TYPE_COLORS.normal;
  return (
    <span className={`inline-block rounded border px-1 font-bold uppercase tracking-widest ${small ? "text-[8px] py-0" : "text-[9px] py-0.5"} ${cls}`}>
      {TYPE_LABELS[type] ?? type}
    </span>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────

function fmtCountdown(ms: number): string {
  if (ms <= 0) return "0s";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}h${m % 60 > 0 ? ` ${m % 60}m` : ""}`;
}

function totalStats(m: ValidMascot) {
  return m.statForce + m.statAgility + m.statVitality + m.statInstinct + m.statCharisma;
}

function displayName(m: ValidMascot) {
  return m.nickname ?? getPokemonName(m.pokemonId);
}

// Recomendação PURA pelos stats (mostrada no texto "Recomendada:").
function pureRecommendedRole(m: ValidMascot): CombatRole {
  return recommendCombatRole({
    statForce: m.statForce,
    statAgility: m.statAgility,
    statVitality: m.statVitality,
    statInstinct: m.statInstinct,
    statCharisma: m.statCharisma,
  });
}

// Postura padrão do seletor: usa a preferida salva; se não houver, a recomendada.
function defaultRoleForMascot(m: ValidMascot): CombatRole {
  return defaultCombatRoleFor({
    preferredCombatRole: m.preferredCombatRole,
    statForce: m.statForce,
    statAgility: m.statAgility,
    statVitality: m.statVitality,
    statInstinct: m.statInstinct,
    statCharisma: m.statCharisma,
  }, m.unlockedStances);
}

type BlockInfo = { type: "arena" | "injured" | "resting" | "cooldown"; until?: number };

function getBlock(m: ValidMascot, now: number): BlockInfo | null {
  if (m.arenaState === "ARENA")   return { type: "arena" };
  if (m.arenaState === "INJURED") return { type: "injured" };
  const t = m.restingUntil ? new Date(m.restingUntil).getTime() : 0;
  if (m.arenaState === "RESTING" && t > now) return { type: "resting", until: t };
  if (m.arenaState === "FREE"    && t > now) return { type: "cooldown", until: t };
  return null;
}

const BLOCK_STYLE: Record<string, { icon: string; label: string; cls: string }> = {
  arena:    { icon: "⚔️", label: "Na arena",        cls: "bg-yellow-500/10 text-yellow-300 border-yellow-500/20" },
  injured:  { icon: "🩹", label: "Ferido",           cls: "bg-red-500/10 text-red-300 border-red-500/20" },
  resting:  { icon: "💤", label: "Recuperando",      cls: "bg-blue-500/10 text-blue-300 border-blue-500/20" },
  cooldown: { icon: "⏳", label: "Cooldown Arena",   cls: "bg-orange-500/10 text-orange-300 border-orange-500/20" },
};

// ── LiveCountdown ────────────────────────────────────────────────────────

function LiveCountdown({ until, className = "" }: { until: number; className?: string }) {
  const [rem, setRem] = useState(() => until - Date.now());
  useEffect(() => {
    const id = setInterval(() => setRem(until - Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  if (rem <= 0) return <span className={`text-green-400 ${className}`}>Pronto!</span>;
  return <span className={className}>{fmtCountdown(rem)}</span>;
}

// ── MascotCard ─────────────────────────────────────────────────────────────

function MascotPick({
  m, selected, maxReached, onToggle, now, compact, roomLevel,
}: {
  m: ValidMascot; selected: boolean; maxReached: boolean; onToggle: () => void;
  now: number; compact: boolean; roomLevel: ArenaRoomLevel;
}) {
  const block = getBlock(m, now);
  const blocked = block !== null;
  const overLevel = m.level > roomLevel;
  const clickable = !blocked && (!maxReached || selected);
  const bs = block ? BLOCK_STYLE[block.type] : null;
  const pokemonType = mascotPrimaryType(m);
  const pokemonTypes = mascotTypes(m);
  const beats = (TYPE_ADVANTAGE[pokemonType] ?? []).slice(0, 2);

  let borderCls: string;
  if (selected && overLevel) {
    borderCls = "border-red-500/70 bg-red-500/10 ring-1 ring-red-500/40 shadow-[0_0_12px_rgba(239,68,68,0.2)]";
  } else if (selected) {
    borderCls = "border-[#FFCB05]/60 bg-[#FFCB05]/8 ring-1 ring-[#FFCB05]/30 shadow-[0_0_14px_rgba(255,203,5,0.18)]";
  } else if (blocked) {
    borderCls = "border-slate-700/40 bg-slate-900/30 opacity-55 cursor-not-allowed";
  } else if (maxReached) {
    borderCls = "border-slate-700/40 bg-slate-900/30 opacity-40 cursor-not-allowed";
  } else if (overLevel) {
    borderCls = "border-red-900/40 bg-slate-900/50 opacity-70 hover:border-red-700/50 cursor-pointer";
  } else {
    borderCls = "border-slate-700/60 bg-slate-900/50 hover:border-[#FFCB05]/30 hover:bg-slate-900/80 cursor-pointer";
  }

  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={clickable ? onToggle : undefined}
      title={blocked ? (bs?.label ?? "") : displayName(m)}
      className={`relative flex flex-col rounded-xl border transition-all duration-150 text-left overflow-hidden ${borderCls}`}
    >
      {/* Check / over-level indicator */}
      {selected && !overLevel && (
        <span className="absolute right-1.5 top-1.5 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-[#FFCB05] text-[8px] font-black text-[#1A1A2E]">✓</span>
      )}
      {selected && overLevel && (
        <span className="absolute right-1.5 top-1.5 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[8px] font-black text-white">!</span>
      )}
      {/* Over-level ribbon (not selected) */}
      {!selected && overLevel && (
        <div className="absolute top-0 left-0 right-0 bg-red-900/60 text-center text-[8px] font-bold text-red-300 py-0.5 z-10">
          Nv.{m.level} &gt; sala
        </div>
      )}

      <div className={`flex flex-col items-center ${compact ? "p-1.5 gap-0.5" : "p-2 gap-1"}`}>
        <div className={`flex justify-center ${compact ? "pb-0" : "pb-1"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getSpriteUrl(m.pokemonId, true)}
            alt=""
            className={`object-contain ${compact ? "h-10 w-10" : "h-14 w-14"} ${blocked ? "grayscale" : ""}`}
            style={{ imageRendering: "pixelated" }}
            onError={e => { (e.target as HTMLImageElement).src = getSpriteUrl(m.pokemonId); }}
          />
        </div>
        <div className="text-center leading-tight">
          <p className="truncate text-[10px] font-semibold text-slate-100">{displayName(m)} <LabStarsBadge origin={m.hatchedFromEggType} stars={m.labStars} /></p>
          <p className="text-[9px] text-slate-500">
            Nv.{m.level}{!compact && <span className="ml-1 text-slate-600">Σ{totalStats(m)}</span>}
          </p>
          {!compact && (
            <div className="mt-0.5 flex flex-wrap justify-center gap-0.5">
              {pokemonTypes.map(t => <TypeBadge key={t} type={t} small />)}
              {beats.map(b => (
                <span key={b} className="text-[8px] text-slate-600">▶{TYPE_LABELS[b] ?? b}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {!compact && (
        <div className="px-2 pb-2 grid grid-cols-5 gap-0.5 text-center text-[10px] sm:text-[9px]">
          {[
            { k: "For", v: m.statForce,    c: "text-red-400" },
            { k: "Vel", v: m.statAgility,  c: "text-yellow-400" },
            { k: "Ins", v: m.statInstinct, c: "text-blue-400" },
            { k: "Vit", v: m.statVitality, c: "text-green-400" },
            { k: "Car", v: m.statCharisma, c: "text-pink-400" },
          ].map(s => (
            <div key={s.k} className="rounded bg-slate-800/60 py-0.5">
              <div className="text-slate-600">{s.k}</div>
              <div className={`font-bold ${s.c}`}>{s.v}</div>
            </div>
          ))}
        </div>
      )}

      {block && bs && (
        <div className={`flex items-center justify-between gap-1 border-t px-2 py-1 text-[9px] font-medium ${bs.cls}`}>
          <span>{bs.icon} {bs.label}</span>
          {block.until && <LiveCountdown until={block.until} className="font-mono tabular-nums" />}
        </div>
      )}
    </button>
  );
}

// ── SelectedBar ────────────────────────────────────────────────────────────

function SelectedBar({
  mascots, selected, roles, onRoleChange, onRemove, roomLevel,
}: {
  mascots: ValidMascot[];
  selected: Set<string>;
  roles: Record<string, CombatRole>;
  onRoleChange: (id: string, role: CombatRole) => void;
  onRemove: (id: string) => void;
  roomLevel: ArenaRoomLevel;
}) {
  const selList = mascots.filter(m => selected.has(m.id));

  return (
    <div className="rounded-xl border border-[#FFCB05]/20 bg-[#FFCB05]/5 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[9px] font-bold uppercase tracking-widest text-[#FFCB05]/70">Time e posturas</span>
        <div className="flex items-center gap-2">
          <TeamCombatAnalysisButton mascots={selList} roles={roles} mode="ARENA" />
          <span className={`text-[10px] font-bold ${selected.size >= MAX_MASCOTS ? "text-[#FFCB05]" : "text-slate-500"}`}>
            {selected.size}/{MAX_MASCOTS}
          </span>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {selList.map((m) => {
          const overLevel = m.level > roomLevel;
          const role = roles[m.id] ?? defaultRoleForMascot(m);
          const recommended = pureRecommendedRole(m);
          return (
            <div key={m.id} className={`flex items-center gap-2 rounded-lg border bg-slate-950/60 p-2 ${overLevel ? "border-red-500/50" : "border-slate-700/60"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" decoding="async"
                src={getSpriteUrl(m.pokemonId, true)}
                alt={displayName(m)}
                className="h-10 w-10 shrink-0 rounded-lg bg-slate-800/60 object-contain"
                style={{ imageRendering: "pixelated" }}
                onError={e => { (e.target as HTMLImageElement).src = getSpriteUrl(m.pokemonId); }}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-[13px] sm:text-[11px] font-semibold text-slate-100">{displayName(m)}</p>
                  <button type="button" onClick={() => onRemove(m.id)} className="rounded px-1 text-[10px] font-black text-slate-500 hover:bg-red-500/10 hover:text-red-300">x</button>
                </div>
                <p className="text-[9px] text-slate-500">
                  Nv.{m.level} - Recomendada: <span className="text-[#FFCB05]">{getCombatRoleLabel(recommended)}</span>
                </p>
                <div className="mt-1 flex items-center gap-1">
                  <select
                    value={role}
                    onChange={(event) => onRoleChange(m.id, event.target.value as CombatRole)}
                    className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 sm:py-1 text-[12px] sm:text-[10px] font-semibold text-slate-200 outline-none hover:border-[#FFCB05]/40"
                    title="Postura deste mascote na equipe"
                  >
                    {selectableCombatRoleOptions(m.unlockedStances).map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                  <CombatRoleHelpButton role={role} stats={m} teamStats={selList} mode="ARENA" />
                </div>
              </div>
            </div>
          );
        })}
        {Array.from({ length: Math.max(0, MAX_MASCOTS - selList.length) }).map((_, index) => (
          <div key={`empty-${index}`} className="min-h-[58px] rounded-lg border border-dashed border-slate-700/50 bg-slate-900/30" />
        ))}
      </div>
    </div>
  );
}

// ── CreateTeamForm ─────────────────────────────────────────────────────────

export function CreateTeamForm({ mascots, abilitiesLive = false, admin = false }: { mascots: ValidMascot[]; abilitiesLive?: boolean; admin?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [roles, setRoles] = useState<Record<string, CombatRole>>({});
  const [name, setName] = useState("");
  const [roomLevel, setRoomLevel] = useState<ArenaRoomLevel>(100);
  const [isTraining, setIsTraining] = useState(false);
  const [abilityTraining, setAbilityTraining] = useState(false);
  const [abilityPicks, setAbilityPicks] = useState<Record<string, string>>({});
  const showAbilities = abilitiesLive || admin || (isTraining && abilityTraining);
  const [abilityOrder, setAbilityOrder] = useState<string[] | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("level_desc");
  const [filter, setFilter] = useState<FilterKey>("available");
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [compact, setCompact] = useState(false);
  const [mascotPage, setMascotPage] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [levelError, setLevelError] = useState<string | null>(null);

  // ── Presets (compartilhados com a Liga Semanal, carregados sob demanda) ──
  type ArenaPreset = { id: string; name: string; mascotIds: string[]; roles: Record<string, string>; members: Array<{ id: string; pokemonId: number; name: string; level: number; role: string; missing: boolean }> };
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presetList, setPresetList] = useState<ArenaPreset[]>([]);
  const [presetLoaded, setPresetLoaded] = useState(false);
  const [presetLoading, setPresetLoading] = useState(false);

  const loadPresets = useCallback(async () => {
    setPresetLoading(true);
    const res = await listWeeklyPresetsAction();
    if (!("error" in res) && res.presets) setPresetList(res.presets as ArenaPreset[]);
    setPresetLoaded(true);
    setPresetLoading(false);
  }, []);
  const togglePresets = () => { const n = !presetsOpen; setPresetsOpen(n); if (n && !presetLoaded) void loadPresets(); };

  const applyPreset = (preset: ArenaPreset) => {
    const ownedIds = preset.mascotIds.filter((id) => mascots.some((m) => m.id === id));
    if (ownedIds.length === 0) { toast.error("Nenhum mascote deste preset está disponível agora."); return; }
    const use = ownedIds.slice(0, MAX_MASCOTS);
    setSelected(new Set(use));
    const newRoles: Record<string, CombatRole> = {};
    for (const id of use) newRoles[id] = normalizeCombatRole(preset.roles[id]);
    setRoles(newRoles);
    const missing = preset.mascotIds.length - use.length;
    toast.success(`Preset "${preset.name}" aplicado${missing ? ` (${missing} indisponível${missing > 1 ? "is" : ""})` : ""}.`);
  };

  const savePreset = () => {
    if (selected.size < 1 || selected.size > MAX_MASCOTS) { toast.error("Selecione de 1 a 6 mascotes para salvar um preset."); return; }
    const nm = window.prompt("Nome do preset:", name.trim() || "Meu preset");
    if (!nm || !nm.trim()) return;
    const rolePayload = Object.fromEntries([...selected].map((id) => {
      const mascot = mascots.find((m) => m.id === id);
      return [id, roles[id] ?? (mascot ? defaultRoleForMascot(mascot) : "ATTACKER")];
    }));
    startTransition(async () => {
      const res = await saveWeeklyPresetAction({ name: nm.trim(), mascotIds: [...selected], roles: rolePayload });
      if (res && "error" in res && res.error) { toast.error(res.error); return; }
      toast.success("Preset salvo!");
      if (presetLoaded) void loadPresets();
    });
  };

  const deletePreset = (id: string, nm: string) => {
    if (!confirm(`Excluir o preset "${nm}"?`)) return;
    startTransition(async () => {
      const res = await deleteWeeklyPresetAction(id);
      if (res && "error" in res && res.error) { toast.error(res.error); return; }
      void loadPresets();
    });
  };

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 3000);
    return () => clearInterval(id);
  }, []);

  // Clear level error when room changes
  useEffect(() => { setLevelError(null); }, [roomLevel]);

  const toggle = useCallback((id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        setRoles(current => {
          const copy = { ...current };
          delete copy[id];
          return copy;
        });
        return next;
      }
      if (next.size >= MAX_MASCOTS) { toast.error(`Maximo ${MAX_MASCOTS} mascotes.`); return prev; }
      const mascot = mascots.find(m => m.id === id);
      if (mascot) setRoles(current => ({ ...current, [id]: current[id] ?? defaultRoleForMascot(mascot) }));
      next.add(id);
      return next;
    });
    setLevelError(null);
  }, [mascots]);

  const changeRole = useCallback((id: string, role: CombatRole) => {
    setRoles(current => ({ ...current, [id]: role }));
  }, []);

  // All unique types present in the mascot pool
  const availableTypes = useMemo(() => {
    const types = new Set(mascots.filter(m => getBlock(m, now) === null).flatMap(m => mascotTypes(m)));
    return [...types].sort();
  }, [mascots, now]);

  const counts = useMemo(() => ({
    available: mascots.filter(m => getBlock(m, now) === null).length,
    cooldown:  mascots.filter(m => { const b = getBlock(m, now); return b?.type === "cooldown" || b?.type === "resting"; }).length,
    all: mascots.length,
  }), [mascots, now]);

  const [seasonMascots, seasonSelect] = useSeasonFilter(mascots, { className: "rounded-lg border border-border bg-slate-900 px-2 py-1 text-[10px] text-slate-400 outline-none" });
  const displayed = useMemo(() => {
    let list = seasonMascots.filter(m => {
      if (filter === "available") return getBlock(m, now) === null;
      if (filter === "cooldown")  { const b = getBlock(m, now); return b?.type === "cooldown" || b?.type === "resting"; }
      return true;
    });
    if (typeFilter) {
      list = list.filter(m => mascotTypes(m).includes(typeFilter));
    }
    const q = search.trim().toLowerCase();
    if (q) list = list.filter(m => displayName(m).toLowerCase().includes(q));
    list = [...list].sort((a, b) => {
      if (sort === "level_desc") return b.level - a.level;
      if (sort === "level_asc")  return a.level - b.level;
      if (sort === "stats_desc") return totalStats(b) - totalStats(a);
      return displayName(a).localeCompare(displayName(b));
    });
    return list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonMascots, filter, search, sort, typeFilter, now]);

  const overLevelSelected = useMemo(
    () => isTraining ? [] : mascots.filter(m => selected.has(m.id) && m.level > roomLevel),
    [mascots, selected, roomLevel, isTraining]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selected.size === 0) { toast.error("Selecione ao menos 1 mascote."); return; }
    if (overLevelSelected.length > 0) {
      setLevelError(
        `Seu time tem ${overLevelSelected.length === 1 ? "um integrante que não atende" : `${overLevelSelected.length} integrantes que não atendem`} ao nível máximo da sala (Nv.${roomLevel}).`
      );
      return;
    }
    setLevelError(null);
    startTransition(async () => {
      const rolePayload = Object.fromEntries([...selected].map(id => {
        const mascot = mascots.find(m => m.id === id);
        return [id, roles[id] ?? (mascot ? defaultRoleForMascot(mascot) : "ATTACKER")];
      }));
      const r = await createArenaTeamAction([...selected], name.trim(), isTraining && abilityTraining && !abilitiesLive ? TRAINING_ABILITY_ROOM : roomLevel, rolePayload, isTraining, showAbilities ? Object.fromEntries([...selected].flatMap(id => abilityPicks[id] ? [[id, abilityPicks[id]]] : [])) : undefined, showAbilities ? sortByAbilityOrder([...selected].map(id => ({ id })), abilityOrder).map(m => m.id) : undefined);
      if (r.error) toast.error(r.error);
      else { toast.success("Equipe criada!"); router.refresh(); setSelected(new Set()); setRoles({}); setName(""); }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="mt-3 space-y-3">

      {/* ── Presets (salvar / aplicar) — compartilhados com a Liga Semanal ── */}
      <div className="rounded-xl border border-purple-500/25 bg-purple-950/10">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <button type="button" onClick={togglePresets} className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-purple-200">
            🧩 Presets {presetLoaded && `(${presetList.length}/10)`}
            <span className={`text-xs transition-transform ${presetsOpen ? "rotate-180" : ""}`}>▼</span>
          </button>
          <button
            type="button"
            onClick={savePreset}
            disabled={selected.size < 1 || selected.size > MAX_MASCOTS || pending}
            title={selected.size < 1 ? "Selecione de 1 a 6 mascotes para salvar um preset" : "Salvar equipe atual como preset"}
            className="rounded-lg border border-purple-400/50 bg-purple-500/15 px-3 py-1.5 text-[11px] font-bold text-purple-100 hover:bg-purple-500/25 disabled:opacity-40"
          >
            💾 Salvar Preset
          </button>
        </div>
        {presetsOpen && (
          <div className="space-y-2 border-t border-purple-500/20 p-3">
            {presetLoading ? (
              <p className="text-xs text-slate-500">Carregando presets…</p>
            ) : presetList.length === 0 ? (
              <p className="text-xs text-slate-500">Nenhum preset salvo. Monte de 1 a 6 mascotes e clique em “Salvar Preset”.</p>
            ) : presetList.map((p) => (
              <div key={p.id} className="rounded-xl border border-border bg-slate-950/50 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-bold text-white">{p.name}</p>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => applyPreset(p)} className="rounded-lg bg-[#FFCB05] px-3 py-1 text-[10px] font-black text-[#1A1A2E] hover:bg-[#FFD700]">Aplicar</button>
                    <button type="button" onClick={() => deletePreset(p.id, p.name)} className="text-[10px] text-red-300 underline hover:text-red-200">Excluir</button>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {p.members.map((mem) => (
                    <div key={mem.id} className={`rounded-lg border p-1.5 text-center ${mem.missing ? "border-red-500/40 bg-red-500/5" : "border-[#FFCB05]/20 bg-[#FFCB05]/5"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img loading="lazy" decoding="async" src={getSpriteUrl(mem.pokemonId, true)} alt="" className="mx-auto h-9 w-9 object-contain" style={{ imageRendering: "pixelated" }} onError={(e) => { (e.target as HTMLImageElement).src = getSpriteUrl(mem.pokemonId); }} />
                      <p className="truncate text-[10px] font-semibold text-slate-200">{mem.name}</p>
                      <p className="text-[9px] text-slate-500">Nv.{mem.level}</p>
                      <p className="truncate text-[9px] font-semibold text-yellow-300">{getCombatRoleLabel(mem.role)}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Barra de seleção ── */}
      {selected.size > 0 && (
        <>
        <SelectedBar mascots={mascots} selected={selected} roles={roles} onRoleChange={changeRole} onRemove={toggle} roomLevel={isTraining ? 100 : roomLevel} />
        {showAbilities && (
          <AbilityAllocator
            debug={admin}
            onReorder={setAbilityOrder}
            onChangeAbility={(id, slug) => setAbilityPicks(prev => ({ ...prev, [id]: slug }))}
            mascots={sortByAbilityOrder([...selected].flatMap((id, slot) => {
              const m = mascots.find(x => x.id === id);
              if (!m) return [];
              return [{
                slot,
                id: m.id,
                name: displayName(m),
                pokemonId: m.pokemonId,
                ability: resolveAbilitySlug({ pokemonId: m.pokemonId, choice: abilityPicks[m.id] ?? m.abilityChoice, hiddenUnlocked: Boolean(m.hiddenAbilityUnlocked), mode: "REAL" }),
                options: availableAbilities(m.pokemonId, Boolean(m.hiddenAbilityUnlocked), "REAL"),
                preferred: resolveAbilitySlug({ pokemonId: m.pokemonId, choice: m.abilityChoice, hiddenUnlocked: Boolean(m.hiddenAbilityUnlocked), mode: "REAL" }),
                stats: { force: m.statForce, agility: m.statAgility, charisma: m.statCharisma, instinct: m.statInstinct, vitality: m.statVitality },
              }];
            }), abilityOrder)}
          />
        )}
        </>
      )}

      {/* ── Configurações fixas (nome + sala) ── */}
      <div className="rounded-xl border border-border bg-slate-900/40 px-3 py-3 space-y-2">
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Nome da equipe (vazio = automático)"
          className="w-full rounded-lg border border-border bg-slate-800 px-3 py-2 text-sm text-slate-200 outline-none focus:border-[#FFCB05]/60"
        />
        <div>
          <p className="mb-1.5 text-[10px] text-slate-500 font-semibold">Sala:</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => { setIsTraining(true); setAbilityTraining(false); }}
              className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-bold transition-colors ${
                isTraining && !abilityTraining
                  ? "border-sky-400/50 bg-sky-400/10 text-sky-300"
                  : "border-border text-slate-500 hover:border-slate-600 hover:text-slate-300"
              }`}>
              🥊 Treino
            </button>
            {!abilitiesLive && <button type="button" onClick={() => { setIsTraining(true); setAbilityTraining(true); }}
              className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-bold transition-colors ${
                isTraining && abilityTraining
                  ? "border-fuchsia-400/50 bg-fuchsia-400/10 text-fuchsia-300"
                  : "border-border text-slate-500 hover:border-slate-600 hover:text-slate-300"
              }`}>
              ✨ Treino c/ Habilidades
            </button>}
            {ARENA_ROOM_OPTIONS.map(lvl => (
              <button key={lvl} type="button" onClick={() => { setIsTraining(false); setAbilityTraining(false); setRoomLevel(lvl); }}
                className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-bold transition-colors ${
                  !isTraining && roomLevel === lvl
                    ? "border-[#FFCB05]/50 bg-[#FFCB05]/10 text-[#FFCB05]"
                    : "border-border text-slate-500 hover:border-slate-600 hover:text-slate-300"
                }`}>
                Nv.{lvl}
              </button>
            ))}
          </div>
          {isTraining && abilityTraining && !abilitiesLive
            ? <p className="mt-1.5 text-[9px] text-fuchsia-400">Treino c/ Habilidades: igual ao treino, mas as habilidades passivas dos mascotes valem aqui (só nesta sala). Mostra a habilidade preferida do mascote, que pode ser trocada por slot (a oculta só vale se o mascote usou o TM). Só enfrenta equipes da mesma sala ou o bot.</p>
            : isTraining
            ? <p className="mt-1.5 text-[9px] text-sky-500">Treino: sem limite de nível, sem loot, sem lesões, sem impacto no ranking.</p>
            : <p className="mt-1.5 text-[9px] text-slate-600">Apenas mascotes com nível ≤ {roomLevel} podem entrar nesta sala.</p>
          }
        </div>
      </div>

      {/* ── Erro de nível ── */}
      <div className="rounded-xl border border-slate-700/60 bg-slate-950/60 p-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-[#FFCB05]">Posturas de combate</p>
        <div className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-5">
          {COMBAT_ROLE_OPTIONS.map((role) => (
            <div key={role.value} className="rounded-lg border border-slate-800 bg-slate-900/50 p-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold text-slate-200">{role.label}</p>
                <CombatRoleHelpButton role={role.value} mode="ARENA" className="h-5 w-5" />
              </div>
              <p className="mt-0.5 text-[9px] leading-snug text-slate-500">{role.description}</p>
            </div>
          ))}
        </div>
      </div>

      {levelError && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300 font-semibold flex items-start gap-2">
          <span className="shrink-0">⚠️</span>
          <span>{levelError}</span>
        </div>
      )}

      {/* ── Controles de busca/filtro ── */}
      <div className="space-y-2">
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          <input
            value={search}
            onChange={e => { setSearch(e.target.value); setMascotPage(0); }}
            placeholder="Buscar por nome…"
            className="w-full rounded-lg border border-border bg-slate-900 pl-7 pr-8 py-2 text-xs text-slate-200 outline-none focus:border-[#FFCB05]/60"
          />
          {search && (
            <button type="button" onClick={() => setSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
              <X size={12} />
            </button>
          )}
        </div>

        {/* Status pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(["available","cooldown","all"] as FilterKey[]).map(f => {
            const labels = {
              available: `✅ Livres (${counts.available})`,
              cooldown:  `⏳ Cooldown (${counts.cooldown})`,
              all:       `Todos (${counts.all})`,
            };
            return (
              <button key={f} type="button" onClick={() => { setFilter(f); setMascotPage(0); }}
                className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                  filter === f
                    ? "border-[#FFCB05]/50 bg-[#FFCB05]/10 text-[#FFCB05]"
                    : "border-border text-slate-500 hover:text-slate-300"
                }`}>
                {labels[f]}
              </button>
            );
          })}

          <div className="ml-auto flex items-center gap-1.5">
            {seasonSelect}
            <div className="relative flex items-center gap-1 rounded-lg border border-border bg-slate-900 px-2 py-1">
              <ArrowUpDown size={10} className="text-slate-500 shrink-0" />
              <select
                value={sort}
                onChange={e => setSort(e.target.value as SortKey)}
                className="bg-transparent text-[10px] text-slate-400 outline-none cursor-pointer appearance-none pr-0.5"
              >
                {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <button type="button" onClick={() => setCompact(v => !v)}
              className={`rounded-lg border px-2 py-1 text-[10px] transition-colors ${compact ? "border-[#FFCB05]/40 text-[#FFCB05]" : "border-border text-slate-500"}`}
              title={compact ? "Modo detalhado" : "Modo compacto"}
            >
              {compact ? "⊞" : "⊟"}
            </button>
          </div>
        </div>

        {/* Filtro por tipo */}
        {availableTypes.length > 1 && (
          <div className="flex flex-wrap gap-1 items-center">
            <span className="text-[9px] text-slate-600 font-bold uppercase tracking-widest shrink-0">Tipo:</span>
            <button
              type="button"
              onClick={() => { setTypeFilter(null); setMascotPage(0); }}
              className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold transition-colors ${
                !typeFilter ? "border-[#FFCB05]/50 bg-[#FFCB05]/10 text-[#FFCB05]" : "border-border text-slate-500 hover:text-slate-300"
              }`}
            >
              Todos
            </button>
            {availableTypes.map(type => {
              const active = typeFilter === type;
              const cls = TYPE_COLORS[type] ?? TYPE_COLORS.normal;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => { setTypeFilter(active ? null : type); setMascotPage(0); }}
                  className={`rounded-full border px-2 py-0.5 text-[9px] font-bold transition-all ${
                    active ? cls : "border-border text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {TYPE_LABELS[type] ?? type}
                  {/* Show what this type beats */}
                  {active && (TYPE_ADVANTAGE[type] ?? []).length > 0 && (
                    <span className="ml-1 text-[8px] opacity-70">
                      ▶{(TYPE_ADVANTAGE[type] ?? []).map(t => TYPE_LABELS[t] ?? t).join(", ")}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Grade de mascotes (paginada) ── */}
      {(() => {
        const PER_PAGE = compact ? 16 : 12;
        const totalPages = Math.max(1, Math.ceil(displayed.length / PER_PAGE));
        const safePage = Math.min(mascotPage, totalPages - 1);
        const paginated = displayed.slice(safePage * PER_PAGE, (safePage + 1) * PER_PAGE);

        return (
          <div className="space-y-2">
            {displayed.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-slate-500">
                {search ? `Nenhum resultado para "${search}"` :
                  typeFilter ? `Nenhum mascote do tipo ${TYPE_LABELS[typeFilter] ?? typeFilter} disponível.` :
                  filter === "available" ? "Nenhum mascote livre agora — veja \"Cooldown\" ou \"Todos\"." :
                  filter === "cooldown"  ? "Nenhum mascote em cooldown." :
                  "Nenhum mascote disponível."}
              </div>
            ) : (
              <div className={`grid gap-1.5 ${compact ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3"}`}>
                {paginated.map(m => (
                  <MascotPick
                    key={m.id}
                    m={m}
                    selected={selected.has(m.id)}
                    maxReached={!selected.has(m.id) && selected.size >= MAX_MASCOTS}
                    onToggle={() => toggle(m.id)}
                    now={now}
                    compact={compact}
                    roomLevel={roomLevel}
                  />
                ))}
              </div>
            )}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-3">
                <button type="button" onClick={() => setMascotPage(p => Math.max(0, p - 1))} disabled={safePage === 0}
                  className="rounded-lg border border-border bg-slate-800 px-3 py-1.5 text-xs text-slate-300 disabled:opacity-30">← Anterior</button>
                <span className="text-xs text-slate-500">{safePage + 1}/{totalPages} ({displayed.length} mascotes)</span>
                <button type="button" onClick={() => setMascotPage(p => Math.min(totalPages - 1, p + 1))} disabled={safePage >= totalPages - 1}
                  className="rounded-lg border border-border bg-slate-800 px-3 py-1.5 text-xs text-slate-300 disabled:opacity-30">Próxima →</button>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Submit ── */}
      <button
        type="submit"
        disabled={pending || selected.size === 0}
        className="w-full rounded-xl bg-[#FFCB05] py-3 text-sm font-bold text-[#1A1A2E] hover:bg-[#FFD700] disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
      >
        {pending
          ? "Criando equipe…"
          : selected.size === 0
            ? "Selecione ao menos 1 mascote"
            : overLevelSelected.length > 0
              ? `⚠️ ${overLevelSelected.length} mascote(s) fora do nível da sala`
              : `✅ Criar equipe com ${selected.size} mascote${selected.size !== 1 ? "s" : ""}`}
      </button>
    </form>
  );
}

// ── AddMascotToTeamForm ────────────────────────────────────────────────────

export function AddMascotToTeamForm({ teamId, mascots, slotsUsed }: { teamId: string; mascots: ValidMascot[]; slotsUsed: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mascotId, setMascotId] = useState("");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const slotsLeft = Math.max(0, MAX_MASCOTS - slotsUsed);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 3000);
    return () => clearInterval(id);
  }, []);

  if (slotsLeft === 0) return null;

  const available = mascots.filter(m => getBlock(m, now) === null);
  const cooling   = mascots.filter(m => { const b = getBlock(m, now); return !!b && b.type !== "arena" && b.type !== "injured"; });
  const selected  = mascots.find(m => m.id === mascotId);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return available.filter(m => !q || displayName(m).toLowerCase().includes(q))
      .sort((a, b) => b.level - a.level);
  }, [available, search]);
  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!mascotId) { toast.error("Escolha um mascote."); return; }
    startTransition(async () => {
      const result = await addMascotToArenaTeamAction(teamId, mascotId);
      if (result.error) toast.error(result.error);
      else { toast.success("Mascote adicionado!"); setMascotId(""); setOpen(false); router.refresh(); }
    });
  };

  return (
    <form onSubmit={submit} className="mt-3 rounded-xl border border-slate-700/50 bg-slate-950/60">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-xs"
      >
        <span className="font-semibold text-slate-300">
          ➕ Repor equipe
          <span className="ml-1.5 text-slate-500">({slotsLeft} slot{slotsLeft > 1 ? "s" : ""} livre{slotsLeft > 1 ? "s" : ""})</span>
        </span>
        <span className="flex items-center gap-1 text-slate-500">
          {available.length > 0
            ? <span className="text-green-400 font-semibold">{available.length} disponíve{available.length !== 1 ? "is" : "l"}</span>
            : <span className="text-orange-400">Nenhum livre agora</span>}
          <ChevronDown size={12} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open && (
        <div className="border-t border-slate-700/50 p-3 space-y-2">
          <div className="relative">
            <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
            <input
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              placeholder="Buscar mascote…"
              className="w-full rounded-lg border border-border bg-slate-900 pl-7 pr-3 py-1.5 text-xs text-slate-200 outline-none focus:border-[#FFCB05]/60"
            />
          </div>

          {filtered.length === 0 && available.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-700 p-3 text-center text-[11px] text-slate-500">
              Nenhum mascote livre agora.
            </p>
          ) : filtered.length === 0 ? (
            <p className="text-center text-[11px] text-slate-500 py-2">Nenhum resultado.</p>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 max-h-[280px] overflow-y-auto">
              {paginated.map(m => {
                const sel = mascotId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMascotId(sel ? "" : m.id)}
                    className={[
                      "relative flex items-center gap-2 rounded-lg border p-2 text-left transition-all",
                      sel
                        ? "border-[#FFCB05]/50 bg-[#FFCB05]/8 ring-1 ring-[#FFCB05]/30"
                        : "border-slate-700/50 bg-slate-900/40 hover:border-[#FFCB05]/25",
                    ].join(" ")}
                  >
                    {sel && (
                      <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#FFCB05] text-[7px] font-black text-[#1A1A2E]">✓</span>
                    )}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img loading="lazy" decoding="async"
                      src={getSpriteUrl(m.pokemonId, true)}
                      alt=""
                      className="h-9 w-9 object-contain shrink-0"
                      style={{ imageRendering: "pixelated" }}
                      onError={e => { (e.target as HTMLImageElement).src = getSpriteUrl(m.pokemonId); }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10px] font-semibold text-slate-200">{displayName(m)} <LabStarsBadge origin={m.hatchedFromEggType} stars={m.labStars} /></p>
                      <p className="text-[9px] text-slate-500">Nv.{m.level} · Σ{totalStats(m)}</p>
                      <div className="mt-1 grid grid-cols-5 gap-0.5 text-center text-[10px] sm:text-[8px]">
                        {[["FOR", m.statForce], ["AGI", m.statAgility], ["VIT", m.statVitality], ["INS", m.statInstinct], ["CAR", m.statCharisma]].map(([label, value]) => (
                          <span key={String(label)} className="rounded bg-slate-800/80 px-0.5 py-0.5 text-slate-400">
                            <b className="block text-[7px] text-slate-600">{label}</b>{value}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1 truncate text-[8px] text-sky-300" title={COMBAT_ROLE_OPTIONS.find(role => role.value === pureRecommendedRole(m))?.description}>
                        Recomendada: {getCombatRoleLabel(pureRecommendedRole(m))}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-1">
              <button type="button" disabled={safePage <= 1} onClick={() => setPage(current => Math.max(1, current - 1))} className="rounded-lg border border-border bg-slate-900 p-1.5 text-slate-300 disabled:opacity-30"><ChevronLeft size={12} /></button>
              <span className="text-[10px] text-slate-500">Página {safePage} de {totalPages} · {filtered.length} mascotes</span>
              <button type="button" disabled={safePage >= totalPages} onClick={() => setPage(current => Math.min(totalPages, current + 1))} className="rounded-lg border border-border bg-slate-900 p-1.5 text-slate-300 disabled:opacity-30"><ChevronRight size={12} /></button>
            </div>
          )}

          {cooling.length > 0 && (
            <details className="group">
              <summary className="cursor-pointer list-none text-[9px] text-slate-600 hover:text-slate-400 flex items-center gap-1">
                <ChevronDown size={10} className="group-open:rotate-180 transition-transform" />
                {cooling.length} mascote{cooling.length > 1 ? "s" : ""} em cooldown/repouso
              </summary>
              <div className="mt-1.5 space-y-1">
                {cooling.map(m => {
                  const blk = getBlock(m, now)!;
                  const bs = BLOCK_STYLE[blk.type];
                  return (
                    <div key={m.id} className={`flex items-center justify-between rounded-lg border px-2 py-1.5 ${bs.cls}`}>
                      <div className="flex items-center gap-1.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img loading="lazy" decoding="async" src={getSpriteUrl(m.pokemonId, true)} alt="" className="h-6 w-6 object-contain grayscale" style={{ imageRendering: "pixelated" }} onError={e => { (e.target as HTMLImageElement).src = getSpriteUrl(m.pokemonId); }} />
                        <span className="text-[10px] font-medium">{displayName(m)} Nv.{m.level}</span>
                      </div>
                      <div className="text-right text-[9px] font-mono">
                        {bs.icon} {blk.until ? <LiveCountdown until={blk.until} /> : bs.label}
                      </div>
                    </div>
                  );
                })}
              </div>
            </details>
          )}

          {selected && (
            <div className="flex items-center gap-2 rounded-lg border border-[#FFCB05]/20 bg-[#FFCB05]/5 px-3 py-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" decoding="async" src={getSpriteUrl(selected.pokemonId, true)} alt="" className="h-8 w-8 object-contain" style={{ imageRendering: "pixelated" }} onError={e => { (e.target as HTMLImageElement).src = getSpriteUrl(selected.pokemonId); }} />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold text-[#FFCB05] truncate">{displayName(selected)}</p>
                <p className="text-[9px] text-slate-400">Nv.{selected.level} · For {selected.statForce} Vel {selected.statAgility} Vit {selected.statVitality}</p>
              </div>
              <button
                type="submit"
                disabled={pending}
                className="rounded-lg bg-[#FFCB05] px-3 py-1.5 text-xs font-bold text-[#1A1A2E] hover:bg-[#FFD700] disabled:opacity-40 shrink-0"
              >
                {pending ? "…" : "Adicionar"}
              </button>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
