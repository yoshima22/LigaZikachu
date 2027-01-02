"use client";

import { useSeasonFilter } from "@/components/season-filter";
import { FRESH_WATER_IMAGE } from "@/lib/item-image-assets";
import { useState, useTransition, useMemo, useEffect } from "react";
import { Search, Loader2, FlaskConical, ShoppingBag, X, ChevronDown, ChevronUp, Plus, Microscope, Undo2 } from "lucide-react";
import { recycleMascotsAction, tradeDustForCoinsAction, tradeDustForEggAction, tradeDustForMonthlyItemAction, tradeFoodInLabAction, buyLabMutationAction } from "../actions";
import type { MascotRarity } from "../rarity";
import { calculateLabDust, getLabDustBase, getLabDustMultiplier, UNDO_DISCARD_COST } from "../dust";
import { MascotAnalyzer, RatingBadge } from "./mascot-analyzer";
import { DiscardedPanel } from "./discarded-panel";
import { RarityMachine } from "./rarity-machine";
import { ChaoticRerollPanel } from "./chaotic-reroll-panel";
import { CodeChip, EggChip, StatStrip, TagChip, type MascotStats } from "./mascot-chips";
import { PERSONALITY_LABEL } from "@/lib/mascot-data";
import { DraCleideLabHeader } from "./dra-cleide-lab-header";

type LabMascot = {
  id: string;
  season?: number;
  pokemonId: number;
  name: string;
  nickname: string | null;
  level: number;
  isShiny: boolean;
  spriteUrl: string;
  warnings: string[];
  rarity: MascotRarity;
  dust: number;
  recyclable: boolean;
  isFavorite: boolean;
  bazarListed: boolean;
  operationsLocked: boolean;
  analyzed: boolean;
  ivRating: string | null;
  ivScore: number | null;
  performanceTag?: string | null;
  stats?: MascotStats;
  personality?: string;
  eggOrigin?: string | null;
  eggType?: string | null;
  labStars?: number;
  battleWins?: number;
  battleLosses?: number;
  happiness?: number;
};

type WeeklyUsage = {
  coinsTraded: number;
  commonEggs: number;
  rareEggs: number;
  specialEggs: number;
  honeyCandies: number;
  freshWaters: number;
};
type Limits = { coinsTraded: number; commonEggs: number; rareEggs: number; specialEggs: number };
type Costs = { coins: number; commonEgg: number; rareEgg: number; specialEgg: number };
type MonthlyUsage = { labEggs: number; evolutionStones: number };
type MonthlyCosts = { labEgg: number; evolutionStone: number };
type FoodTrades = {
  food: number;
  sweets: number;
  rareSweets: number;
  costs: { SWEET: number; RARE_SWEET: number; HONEY_CANDY: number; FRESH_WATER: number };
  limits: { honeyCandies: number; freshWaters: number };
};

export const RARE_SWEET_IMAGE_URL =
  "https://fwxqywivezsixamietps.supabase.co/storage/v1/object/public/assets/shop/Items/DoceRaro.png";

const RARITY_LABEL: Record<MascotRarity, string> = { COMMON: "Comum", RARE: "Raro", SPECIAL: "Especial" };
const RARITY_COLOR: Record<MascotRarity, string> = {
  COMMON: "text-slate-400 border-slate-600",
  RARE: "text-blue-400 border-blue-600/40",
  SPECIAL: "text-[#FFCB05] border-[#FFCB05]/40",
};
const MAX_SLOTS = 6;
const PAGE_SIZE = 12;

interface Props {
  initialDust: number;
  initialMascots: LabMascot[];
  initialWeeklyUsage: WeeklyUsage;
  initialMonthlyUsage: MonthlyUsage;
  weeklyEvolutionStone: { type: string; name: string };
  limits: Limits;
  costs: Costs;
  monthlyCosts: MonthlyCosts;
  initialFoodTrades: FoodTrades;
  initialCoinBalance: number;
  analysisCost: number;
  canUseRarityMachine: boolean;
  keepStatsCost?: number;
  keepStatsEnabled?: boolean;
}

// ── Guide section ─────────────────────────────────────────────────────────────
function GuideSection({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-border/60 bg-slate-900/30 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-800/30 transition-colors"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <span className="text-base">{icon}</span>
          {title}
        </span>
        {open ? <ChevronUp size={14} className="shrink-0 text-slate-500" /> : <ChevronDown size={14} className="shrink-0 text-slate-500" />}
      </button>
      {open && (
        <div className="border-t border-border/40 px-4 pb-4 pt-3 text-xs text-slate-400 leading-relaxed space-y-2">
          {children}
        </div>
      )}
    </div>
  );
}

// ── Dust preview calculation ──────────────────────────────────────────────────
function calcSlotDust(slots: LabMascot[]): { total: number; breakdown: { mascot: LabMascot; base: number; mult: number; dust: number }[] } {
  const breakdown = slots.map((m) => {
    const base = getLabDustBase(m.rarity);
    // Count copies of this pokémon among selected slots
    const copies = slots.filter((s) => s.pokemonId === m.pokemonId).length;
    const mult = getLabDustMultiplier(copies);
    return { mascot: m, base, mult, dust: calculateLabDust(m.rarity, copies) };
  });
  return { total: breakdown.reduce((s, b) => s + b.dust, 0), breakdown };
}

// ── Main component ────────────────────────────────────────────────────────────
export function LabClient({ initialDust, initialMascots, initialWeeklyUsage, initialMonthlyUsage, weeklyEvolutionStone, limits, costs, monthlyCosts, initialFoodTrades, initialCoinBalance, analysisCost, canUseRarityMachine, keepStatsCost, keepStatsEnabled }: Props) {
  const [tab, setTab] = useState<"recycle" | "discarded" | "shop" | "analyze" | "caotico" | "machine">("recycle");
  const [machineIds, setMachineIds] = useState<string[]>([]);
  const rerollOpen = Date.now() < new Date("2026-08-27T00:00:00-03:00").getTime();
  const [dust, setDust] = useState(initialDust);
  const [coinBalance, setCoinBalance] = useState(initialCoinBalance);
  const [mascots, setMascots] = useState(initialMascots);
  const [weeklyUsage, setWeeklyUsage] = useState(initialWeeklyUsage);
  const [monthlyUsage, setMonthlyUsage] = useState(initialMonthlyUsage);
  const [foodTrades, setFoodTrades] = useState(initialFoodTrades);
  const [search, setSearch] = useState("");
  const [perfFilter, setPerfFilter] = useState("");
  const [rarityFilter, setRarityFilter] = useState<"" | MascotRarity>("");
  const [page, setPage] = useState(0);
  const [isPending, start] = useTransition();
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [slots, setSlots] = useState<(LabMascot | null)[]>(Array(MAX_SLOTS).fill(null));
  const [confirming, setConfirming] = useState(false);
  const [rareWarning, setRareWarning] = useState(false);

  const filledSlots = slots.filter((s): s is LabMascot => s !== null);
  const rareSlots = filledSlots.filter((m) => m.warnings.length > 0);
  const { total: previewTotal, breakdown } = useMemo(() => calcSlotDust(filledSlots), [filledSlots]);

  const [seasonMascots, seasonSelect] = useSeasonFilter(mascots, { onChange: () => setPage(0), className: "rounded-xl border border-border bg-slate-900 px-3 py-2 text-sm text-slate-300 outline-none focus:border-[#FFCB05]" });
  const filtered = useMemo(() => {
    const inSlots = new Set(filledSlots.map((m) => m.id));
    let base = seasonMascots.filter((m) => m.recyclable && !inSlots.has(m.id));
    if (perfFilter) base = base.filter((m) => (m.performanceTag ?? "NEUTRO") === perfFilter);
    if (rarityFilter) base = base.filter((m) => m.rarity === rarityFilter);
    const q = search.trim().toLowerCase();
    if (q) base = base.filter((m) => m.name.toLowerCase().includes(q) || (m.nickname ?? "").toLowerCase().includes(q));
    // Ordena por nome (alfabético, pt-BR) e agrupa cópias da MESMA espécie
    // (mesmo pokemonId) lado a lado — assim fica fácil montar o combo de
    // multiplicador com mascotes iguais. Empate final por nível (maior primeiro).
    return [...base].sort((a, b) =>
      a.name.localeCompare(b.name, "pt-BR") || a.pokemonId - b.pokemonId || b.level - a.level || a.id.localeCompare(b.id),
    );
  }, [seasonMascots, filledSlots, search, perfFilter, rarityFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  // Se a lista encolher (ao adicionar mascotes) e a página atual sair do intervalo,
  // recua para a última página válida em vez de mostrar uma página vazia.
  useEffect(() => { if (page > totalPages - 1) setPage(totalPages - 1); }, [page, totalPages]);
  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const showFeedback = (ok: boolean, message: string) => {
    setFeedback({ ok, message });
    setTimeout(() => setFeedback(null), 3500);
  };

  const addToSlot = (m: LabMascot) => {
    setSlots((prev) => {
      const idx = prev.findIndex((s) => s === null);
      if (idx === -1) return prev;
      const next = [...prev];
      next[idx] = m;
      return next;
    });
    // Mantém a página atual — não volta pra primeira ao selecionar um mascote.
  };

  const removeSlot = (idx: number) => {
    setSlots((prev) => { const n = [...prev]; n[idx] = null; return n; });
  };

  const handleConfirmRecycle = () => {
    const ids = filledSlots.map((m) => m.id);
    if (ids.length === 0) return;
    start(async () => {
      const res = await recycleMascotsAction(ids);
      if (!res.ok) {
        showFeedback(false, res.error);
        return;
      }
      setDust((d) => d + res.dust);
      const recycledIds = new Set(res.recycledIds);
      setMascots((prev) => prev.filter((m) => !recycledIds.has(m.id)));
      setSlots(Array(MAX_SLOTS).fill(null));
      setConfirming(false);
      showFeedback(true, `+${res.dust} Po de Criacao obtido!`);
    });
  };

  const handleTradeCoins = () => {
    start(async () => {
      const res = await tradeDustForCoinsAction();
      if (!res.ok) { showFeedback(false, res.error); return; }
      setDust((d) => d - costs.coins);
      setWeeklyUsage((w) => ({ ...w, coinsTraded: w.coinsTraded + 1 }));
      showFeedback(true, "+400 ZikaCoins adicionados à sua carteira!");
    });
  };

  const handleTradeEgg = (tier: "COMMON" | "RARE" | "SPECIAL") => {
    start(async () => {
      const res = await tradeDustForEggAction(tier);
      if (!res.ok) { showFeedback(false, res.error); return; }
      const costMap = { COMMON: costs.commonEgg, RARE: costs.rareEgg, SPECIAL: costs.specialEgg };
      const fieldMap = { COMMON: "commonEggs" as const, RARE: "rareEggs" as const, SPECIAL: "specialEggs" as const };
      setDust((d) => d - costMap[tier]);
      setWeeklyUsage((w) => ({ ...w, [fieldMap[tier]]: w[fieldMap[tier]] + 1 }));
      const labels = { COMMON: "Ovo Comum", RARE: "Ovo Raro", SPECIAL: "Ovo Especial" };
      showFeedback(true, `${labels[tier]} adicionado à sua incubadora!`);
    });
  };

  const handleMonthlyTrade = (kind: "LAB_EGG" | "EVOLUTION_STONE") => {
    start(async () => {
      const res = await tradeDustForMonthlyItemAction(kind);
      if (!res.ok) { showFeedback(false, res.error); return; }
      const cost = kind === "LAB_EGG" ? monthlyCosts.labEgg : monthlyCosts.evolutionStone;
      setDust((value) => value - cost);
      setMonthlyUsage((usage) => kind === "LAB_EGG"
        ? { ...usage, labEggs: usage.labEggs + 1 }
        : { ...usage, evolutionStones: usage.evolutionStones + 1 });
      showFeedback(true, `${res.rewardLabel} adicionado ao seu inventário!`);
    });
  };

  const handleFoodTrade = (kind: "SWEET" | "RARE_SWEET" | "HONEY_CANDY" | "FRESH_WATER", quantity = 1) => {
    start(async () => {
      const res = await tradeFoodInLabAction(kind, quantity);
      if (!res.ok) { showFeedback(false, res.error); return; }
      setFoodTrades((current) => ({
        ...current,
        // O Doce Raro e a unica troca paga em doces; as demais debitam comida.
        food: kind === "RARE_SWEET" ? current.food : current.food - res.foodSpent,
        sweets: kind === "SWEET"
          ? current.sweets + quantity
          : kind === "RARE_SWEET" ? current.sweets - res.foodSpent : current.sweets,
        rareSweets: kind === "RARE_SWEET" ? current.rareSweets + quantity : current.rareSweets,
      }));
      if (kind === "HONEY_CANDY") {
        setWeeklyUsage((usage) => ({ ...usage, honeyCandies: usage.honeyCandies + quantity }));
      } else if (kind === "FRESH_WATER") {
        setWeeklyUsage((usage) => ({ ...usage, freshWaters: usage.freshWaters + quantity }));
      }
      showFeedback(true, `${res.rewardLabel} adicionado ao seu inventário!`);
    });
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <DraCleideLabHeader dust={dust} />

      {/* Guide sections */}
      <div className="mb-5 space-y-2">
        <GuideSection icon="🧫" title="Como funciona o Pó de Criação?">
          <p>
            Ao reciclar um mascote, você recebe <strong className="text-slate-200">Pó de Criação</strong> — uma moeda secundária usada para trocar por ZikaCoins ou ovos na Loja de Pó.
          </p>
          <div className="rounded-lg border border-border/40 bg-slate-900/60 p-3 space-y-1">
            <p className="font-semibold text-slate-300">Pó de Criação base por raridade:</p>
            <p>⚪ <strong className="text-slate-300">Comum</strong> — 1 Pó de Criação por mascote</p>
            <p>🔵 <strong className="text-blue-300">Raro</strong> — 2 Pó de Criação por mascote</p>
            <p>⭐ <strong className="text-[#FFCB05]">Especial</strong> — 3 Pó de Criação por mascote</p>
          </div>
          <p>Mascotes favoritos ou em batalha/expedição não podem ser reciclados.</p>
          <p>Descartou sem querer? Até a meia-noite, a aba <strong className="text-slate-200">Desfazer</strong> traz o mascote de volta por {UNDO_DISCARD_COST} Pó de Criação.</p>
        </GuideSection>

        <GuideSection icon="✨" title="Combo de duplicatas (multiplicador)">
          <p>
            Quando você recicla <strong className="text-slate-200">múltiplas cópias do mesmo pokémon</strong> no mesmo lote (até 6 slots), o sistema aplica um bônus progressivo:
          </p>
          <div className="rounded-lg border border-border/40 bg-slate-900/60 p-3 space-y-1">
            <p>1 cópia → <strong className="text-slate-200">×1,0</strong> (sem bônus)</p>
            <p>2 cópias → <strong className="text-yellow-300">×1,5</strong> em cada uma</p>
            <p>3+ cópias → <strong className="text-[#FFCB05]">×3,0</strong> em cada uma</p>
          </div>
          <p>Exemplo: 3× Pikachu (Raro) = 3 × (2 Pó de Criação × 3,0) = <strong className="text-[#FFCB05]">18 Pó de Criação</strong> no total.</p>
          <p>Use os <strong className="text-slate-200">6 slots</strong> para montar seu combo antes de confirmar — o preview mostra o cálculo em tempo real.</p>
        </GuideSection>

        <GuideSection icon="🛒" title="O que posso comprar com Pó de Criação?">
          <div className="rounded-lg border border-border/40 bg-slate-900/60 p-3 space-y-1">
            <p>🪙 <strong className="text-slate-200">400 ZikaCoins</strong> — 10 Pó de Criação · limite 5×/semana</p>
            <p>🥚 <strong className="text-slate-200">Ovo Comum</strong> — 15 Pó de Criação · limite 10×/semana</p>
            <p>💙 <strong className="text-blue-300">Ovo Raro</strong> — 25 Pó de Criação · limite 4×/semana</p>
            <p>⭐ <strong className="text-[#FFCB05]">Ovo Especial</strong> — 40 Pó de Criação · limite 1×/semana</p>
            <p>🧪 <strong className="text-purple-300">Ovo de Laboratório</strong> — 250 Pó de Criação · limite 1×/mês</p>
            <p>💎 <strong className="text-cyan-300">Pedra de Evolução semanal</strong> — 300 Pó de Criação · limite 1×/mês</p>
          </div>
          <p>Os limites reiniciam toda segunda-feira.</p>
        </GuideSection>

        <GuideSection icon="🍖" title="O que posso trocar usando comida?">
          <div className="rounded-lg border border-border/40 bg-slate-900/60 p-3 space-y-1">
            <p>🍬 <strong className="text-slate-200">1 Doce</strong> — 10 comidas · sem limite</p>
            <p>🍯 <strong className="text-amber-300">1 Bala de Mel</strong> — 150 comidas · limite 3×/semana</p>
            <p>💧 <strong className="text-cyan-300">1 Água Fresca</strong> — 350 comidas · limite 3×/semana</p>
          </div>
          <p>Os limites da Bala de Mel e da Água Fresca reiniciam toda segunda-feira e são contados separadamente.</p>
        </GuideSection>
      </div>

      {/* Feedback toast */}
      {feedback && (
        <div className={`mb-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
          feedback.ok ? "border-green-500/40 bg-green-500/10 text-green-400" : "border-red-500/40 bg-red-500/10 text-red-400"
        }`}>
          {feedback.ok ? "✓" : "✗"} {feedback.message}
        </div>
      )}

      {/* Tabs — preenchem a largura, alinhados com o conteúdo acima, sem scroll */}
      <div className="mb-6 flex flex-wrap gap-1.5">
        {(["recycle", "discarded", "shop", "analyze", "machine", ...(rerollOpen ? ["caotico"] as const : [])] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              tab === t ? "bg-[#FFCB05] text-[#1A1A2E]" : t === "caotico" ? "border border-purple-400/50 text-purple-200 hover:text-white" : "border border-border text-slate-400 hover:text-white"
            }`}
          >
            {t === "recycle" ? <><FlaskConical size={13} /> Reciclar</>
              : t === "discarded" ? <><Undo2 size={13} /> Desfazer</>
              : t === "shop" ? <><ShoppingBag size={13} /> Loja de Pó</>
              : t === "analyze" ? <><Microscope size={13} /> Análise</>
              : t === "machine" ? <>🧬 <span className="hidden sm:inline">Máquina </span>Raridade</>
              : <>🌀 <span className="hidden sm:inline">Re-roll </span>Caótico</>}
          </button>
        ))}
      </div>

      {tab === "caotico" && <ChaoticRerollPanel />}

      {tab === "discarded" && (
        <DiscardedPanel
          dust={dust}
          onError={(message) => showFeedback(false, message)}
          onRestored={(mascot) => {
            setDust((d) => d - UNDO_DISCARD_COST);
            setMascots((prev) => [...prev, mascot]);
            showFeedback(true, `${mascot.nickname || mascot.name} voltou para a sua coleção!`);
          }}
        />
      )}

      {tab === "machine" && (
        <RarityMachine
          isAdmin={canUseRarityMachine}
          keepStatsCost={keepStatsCost}
          keepStatsEnabled={keepStatsEnabled}
          mascots={mascots}
          dust={dust}
          onSelfGrant={(n) => setDust((d) => d + n)}
          onFused={({ survivorId, consumedIds, survivor, cost }) => {
            if (cost) setDust((d) => d - cost);
            setMascots((prev) => prev.filter((m) => !consumedIds.includes(m.id)).map((m) => {
              if (m.id !== survivorId) return m;
              const { eventBonusStat: _s, eventBonusValue: _v, ...fresh } = survivor;
              return { ...m, ...fresh };
            }));
          }}
        />
      )}

      {/* ── ANALYZE TAB ── */}
      {tab === "analyze" && (
        <MascotAnalyzer
          mascots={mascots}
          coinBalance={coinBalance}
          analysisCost={analysisCost}
          onBalanceChange={setCoinBalance}
          onAnalyzed={(mascotId, rating, score) =>
            setMascots(prev => prev.map(m => m.id === mascotId ? { ...m, analyzed: true, ivRating: rating, ivScore: score } : m))
          }
        />
      )}

      {/* ── RECYCLE TAB ── */}
      {tab === "recycle" && (
        <div className="space-y-5">

          {/* Sacrifice slots */}
          <div className="rounded-2xl border border-border bg-slate-900/60 p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-200">Slots de sacrifício</p>
              <p className="text-xs text-slate-500">{filledSlots.length}/{MAX_SLOTS} selecionados</p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {slots.map((slot, idx) => (
                <div key={idx} className={`relative flex flex-col items-center justify-center rounded-xl border text-center transition-colors ${
                  slot
                    ? "border-[#FFCB05]/40 bg-[#FFCB05]/5"
                    : "border-dashed border-slate-700 bg-slate-800/30"
                }`} style={{ minHeight: 130 }}>
                  {slot ? (
                    <div className="flex w-full flex-col items-center gap-0.5 px-1 py-1.5">
                      <button
                        onClick={() => removeSlot(idx)}
                        className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-slate-400 hover:bg-red-600 hover:text-white transition-colors"
                      >
                        <X size={9} />
                      </button>
                      <img loading="lazy" decoding="async" src={slot.spriteUrl} alt="" className="h-10 w-10 object-contain" />
                      <p className="line-clamp-1 w-full px-1 text-[9px] font-semibold text-white">
                        {slot.nickname || slot.name}
                      </p>
                      <p className="text-[9px] text-slate-500">Lv.{slot.level}</p>
                      <CodeChip id={slot.id} />
                      <EggChip origin={slot.eggOrigin} />
                      <div className="flex flex-wrap items-center justify-center gap-0.5">
                        <TagChip tag={slot.performanceTag} />
                        {slot.ivRating && <RatingBadge rating={slot.ivRating} size="sm" />}
                      </div>
                      <StatStrip stats={slot.stats} />
                      {/* Show dust for this slot */}
                      {(() => {
                        const b = breakdown.find((b) => b.mascot.id === slot.id);
                        return b ? (
                          <span className="mt-0.5 text-[9px] font-bold text-[#FFCB05]">🧫 {b.dust}</span>
                        ) : null;
                      })()}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-slate-700">
                      <Plus size={18} />
                      <span className="text-[9px]">Slot {idx + 1}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Dust preview */}
            {filledSlots.length > 0 && (
              <div className="mt-4 rounded-xl border border-[#FFCB05]/20 bg-[#FFCB05]/5 p-3">
                <p className="mb-2 text-xs font-semibold text-slate-300">Preview do cálculo:</p>
                <div className="space-y-1">
                  {breakdown.map((b, i) => {
                    const sameGroup = filledSlots.filter((s) => s.pokemonId === b.mascot.pokemonId).length > 1;
                    return (
                      <div key={b.mascot.id + i} className="flex items-center gap-2 text-xs">
                        <img loading="lazy" decoding="async" src={b.mascot.spriteUrl} alt="" className="h-5 w-5 object-contain shrink-0" />
                        <span className="text-slate-300 truncate min-w-0 flex-1">
                          {b.mascot.nickname || b.mascot.name}
                        </span>
                        <span className="shrink-0 text-slate-500">{b.base} Pó de Criação base</span>
                        {b.mult > 1 && (
                          <span className="shrink-0 font-bold text-yellow-400">×{b.mult.toFixed(1)}</span>
                        )}
                        {sameGroup && b.mult === 1 && (
                          <span className="shrink-0 text-slate-600">×1,0</span>
                        )}
                        <span className="shrink-0 font-bold text-[#FFCB05]">= {b.dust} Pó de Criação</span>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-[#FFCB05]/20 pt-2">
                  <span className="text-xs font-semibold text-slate-300">Total:</span>
                  <span className="text-sm font-bold text-[#FFCB05]">🧫 {previewTotal} Pó de Criação</span>
                </div>
              </div>
            )}

            {/* Confirm / Clear buttons */}
            {filledSlots.length > 0 && (
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => setSlots(Array(MAX_SLOTS).fill(null))}
                  disabled={isPending}
                  className="flex-1 rounded-xl border border-border py-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors disabled:opacity-40"
                >
                  Limpar slots
                </button>
                <button
                  onClick={() => { setRareWarning(false); setConfirming(true); }}
                  disabled={isPending}
                  className="flex-1 rounded-xl bg-[#FFCB05] py-2 text-xs font-bold text-[#1A1A2E] hover:bg-[#FFD700] transition-colors disabled:opacity-40"
                >
                  Reciclar {filledSlots.length} mascote{filledSlots.length > 1 ? "s" : ""} → +{previewTotal} Pó de Criação
                </button>
              </div>
            )}
          </div>

          {/* Mascot picker */}
          <div>
            <p className="mb-2 text-xs text-slate-500">
              Clique em um mascote para adicioná-lo aos slots. Apenas mascotes recicláveis são mostrados.
            </p>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="flex flex-1 min-w-48 items-center gap-2 rounded-xl border border-border bg-slate-900 px-3 py-2">
                <Search size={14} className="shrink-0 text-slate-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                  placeholder="Buscar mascote por nome ou apelido…"
                  className="w-full bg-transparent text-sm text-white placeholder:text-slate-600 outline-none"
                />
                {search && (
                  <button onClick={() => { setSearch(""); setPage(0); }} className="text-slate-500 hover:text-white">
                    <X size={13} />
                  </button>
                )}
              </div>
              {seasonSelect}
              <select
                value={rarityFilter}
                onChange={(e) => { setRarityFilter(e.target.value as "" | MascotRarity); setPage(0); }}
                className="rounded-xl border border-border bg-slate-900 px-3 py-2 text-sm text-slate-300 outline-none focus:border-[#FFCB05]"
              >
                <option value="">Raridade: todas</option>
                <option value="COMMON">⚪ Comum</option>
                <option value="RARE">🔵 Raro</option>
                <option value="SPECIAL">🟡 Especial</option>
              </select>
              <select
                value={perfFilter}
                onChange={(e) => { setPerfFilter(e.target.value); setPage(0); }}
                className="rounded-xl border border-border bg-slate-900 px-3 py-2 text-sm text-slate-300 outline-none focus:border-[#FFCB05]"
              >
                <option value="">Desempenho: todos</option>
                <option value="FORTE">💪 Forte</option>
                <option value="NEUTRO">⚖️ Neutro</option>
                <option value="RUIM">👎 Ruim</option>
                <option value="PESSIMO">🗑️ Péssimo</option>
              </select>
            </div>

            {mascots.filter((m) => m.recyclable).length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">Nenhum mascote reciclável disponível.</p>
            ) : filtered.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">Nenhum resultado.</p>
            ) : (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {paged.map((m) => {
                  const slotsLeft = slots.some((s) => s === null);
                  const projectedCopies = filledSlots.filter((slot) => slot.pokemonId === m.pokemonId).length + 1;
                  const projectedDust = calculateLabDust(m.rarity, projectedCopies);
                  return (
                    <button
                      key={m.id}
                      onClick={() => slotsLeft && addToSlot(m)}
                      disabled={!slotsLeft || isPending}
                      className="relative flex flex-col items-center gap-1 rounded-2xl border border-border bg-slate-900 p-3 text-center transition-colors hover:border-[#FFCB05]/40 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {m.analyzed && m.ivRating && (
                        <span className="absolute right-1.5 top-1.5"><RatingBadge rating={m.ivRating} size="sm" /></span>
                      )}
                      <span className="absolute left-1.5 top-1.5"><TagChip tag={m.performanceTag} /></span>
                      <img loading="lazy" decoding="async" src={m.spriteUrl} alt="" className="mt-3 h-12 w-12 object-contain" />
                      <p className="line-clamp-1 text-xs font-bold text-white">{m.nickname || m.name}{m.isShiny ? " ✨" : ""}</p>
                      <p className="flex items-center gap-1 text-[10px] text-slate-500">Lv.{m.level} <CodeChip id={m.id} /></p>
                      {m.personality && <p className="text-[9px] text-slate-500">{PERSONALITY_LABEL[m.personality] ?? m.personality}{typeof m.battleWins === "number" ? ` · ${m.battleWins}V/${m.battleLosses ?? 0}D` : ""}</p>}
                      <EggChip origin={m.eggOrigin} />
                      <StatStrip stats={m.stats} />
                      <span className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold ${RARITY_COLOR[m.rarity]}`}>
                        {RARITY_LABEL[m.rarity]}
                      </span>
                      <span className="text-[9px] text-slate-500">🧫 {projectedDust} Pó de Criação</span>
                    </button>
                  );
                })}
              </div>
            )}

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}
                  className="rounded-lg px-3 py-1.5 hover:bg-slate-800 disabled:opacity-30">← Anterior</button>
                <span>{page + 1} / {totalPages} · {filtered.length} mascotes</span>
                <button onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
                  className="rounded-lg px-3 py-1.5 hover:bg-slate-800 disabled:opacity-30">Próximo →</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── SHOP TAB ── */}
      {tab === "shop" && (
        <div className="space-y-3">
          {canUseRarityMachine && <div className="rounded-2xl border border-fuchsia-400/30 bg-fuchsia-950/15 p-4"><p className="text-xs font-bold uppercase tracking-widest text-fuchsia-300">Mutações Genéticas</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{([['GENETIC_MUTATION_RARE','Mutação Genética Rara',50],['GENETIC_MUTATION_EVENT','Mutação Genética de Evento',100],['GENETIC_MUTATION_SPECIAL','Mutação Genética Especial',150],['GENETIC_MUTATION_LAB','Mutação Genética de Laboratório',200]] as const).map(([type,name,cost]) => <button key={type} disabled={!canUseRarityMachine || dust < cost || isPending} onClick={() => start(async()=>{const r=await buyLabMutationAction(type);if(!r.ok)return showFeedback(false,r.error);setDust(d=>d-cost);showFeedback(true,`${name} comprada.`)})} className="rounded-xl border border-fuchsia-400/25 bg-slate-950/40 p-3 text-left text-xs disabled:opacity-40"><span className="mr-2">🧬</span><b className="text-white">{name}</b><span className="block mt-1 text-fuchsia-200">🧫 {cost} Pó de Criação</span></button>)}</div>{!canUseRarityMachine && <p className="mt-2 text-[11px] text-slate-500">Disponível para testes administrativos.</p>}</div>}
          <p className="mb-4 text-xs text-slate-500">
            Troque Pó de Criação por recompensas. Os limites semanais reiniciam na segunda-feira; os mensais, no dia 01.
          </p>
          <div className="pt-1">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Trocas de comida</p>
              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <span>🍖 <strong className="text-slate-200">{foodTrades.food}</strong> comidas</span>
                <span>🍬 <strong className="text-slate-200">{foodTrades.sweets}</strong> doces</span>
                <span className="flex items-center gap-1">
                  <img src={RARE_SWEET_IMAGE_URL} alt="" aria-hidden className="h-4 w-4 object-contain" />
                  <strong className="text-slate-200">{foodTrades.rareSweets}</strong> raros
                </span>
              </div>
            </div>
          </div>
          <FoodTradeItem
            title="1 Doce"
            description="Converta 10 comidas padrão em um doce. Esta troca não possui limite."
            emoji="🍬"
            cost={foodTrades.costs.SWEET}
            food={foodTrades.food}
            isPending={isPending}
            onBuy={(q) => handleFoodTrade("SWEET", q)}
          />
          <FoodTradeItem
            title="1 Doce Raro"
            description={`Converta ${foodTrades.costs.RARE_SWEET} doces comuns em um Doce Raro: sacia como um doce, mas rende o EXP de 8 de uma vez. Sem limite.`}
            emoji="✨"
            imageUrl={RARE_SWEET_IMAGE_URL}
            currencyEmoji="🍬"
            currencyNoun="doce"
            cost={foodTrades.costs.RARE_SWEET}
            food={foodTrades.sweets}
            isPending={isPending}
            onBuy={(q) => handleFoodTrade("RARE_SWEET", q)}
          />
          <FoodTradeItem
            title="1 Bala de Mel"
            description="Leva a felicidade a 100 e tem 40% de chance de criar amizade ou gerar um evento social."
            emoji="🍯"
            cost={foodTrades.costs.HONEY_CANDY}
            food={foodTrades.food}
            used={weeklyUsage.honeyCandies}
            limit={foodTrades.limits.honeyCandies}
            isPending={isPending}
            onBuy={(q) => handleFoodTrade("HONEY_CANDY", q)}
          />
          <FoodTradeItem
            title="1 Água Fresca"
            description="Sorteia uma nova personalidade para o mascote, sempre diferente da atual."
            emoji="💧"
            imageUrl={FRESH_WATER_IMAGE}
            cost={foodTrades.costs.FRESH_WATER}
            food={foodTrades.food}
            used={weeklyUsage.freshWaters}
            limit={foodTrades.limits.freshWaters}
            isPending={isPending}
            onBuy={(q) => handleFoodTrade("FRESH_WATER", q)}
          />
          <div className="pt-2">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-[#FFCB05]">Trocas de Pó de Criação</p>
          </div>
          <ShopItem title="400 ZikaCoins" description="Adicionados diretamente à sua carteira."
            cost={costs.coins} dust={dust} used={weeklyUsage.coinsTraded} limit={limits.coinsTraded}
            isPending={isPending} onBuy={handleTradeCoins} />
          <ShopItem title="Ovo Comum" description="Mascote do pool geral de pokémons."
            cost={costs.commonEgg} dust={dust} used={weeklyUsage.commonEggs} limit={limits.commonEggs}
            isPending={isPending} onBuy={() => handleTradeEgg("COMMON")} />
          <ShopItem title="Ovo Raro" description="Starters, fan-favorites e pokémons especiais."
            cost={costs.rareEgg} dust={dust} used={weeklyUsage.rareEggs} limit={limits.rareEggs}
            isPending={isPending} onBuy={() => handleTradeEgg("RARE")} />
          <ShopItem title="Ovo Especial" description="Pool exclusivo dos pokémons mais raros e cobiçados."
            cost={costs.specialEgg} dust={dust} used={weeklyUsage.specialEggs} limit={limits.specialEggs}
            isPending={isPending} onBuy={() => handleTradeEgg("SPECIAL")} />
          <div className="pt-2">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-purple-300">Trocas mensais</p>
          </div>
          <ShopItem title="Ovo de Laboratório" description="Ovo com atributos superiores. Uma compra é liberada novamente todo dia 01."
            cost={monthlyCosts.labEgg} dust={dust} used={monthlyUsage.labEggs} limit={1}
            periodLabel="neste mês" isPending={isPending} onBuy={() => handleMonthlyTrade("LAB_EGG")} />
          <ShopItem title={`Pedra de Evolução — ${weeklyEvolutionStone.name}`}
            description="A pedra disponível muda semanalmente. O limite de compra reinicia no dia 01."
            cost={monthlyCosts.evolutionStone} dust={dust} used={monthlyUsage.evolutionStones} limit={1}
            periodLabel="neste mês" isPending={isPending} onBuy={() => handleMonthlyTrade("EVOLUTION_STONE")} />
        </div>
      )}

      {/* ── Confirm modal ── */}
      {confirming && rareWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4" role="alertdialog" aria-modal="true" aria-labelledby="rare-discard-title">
          <div className="w-full max-w-sm rounded-2xl border border-red-500/60 bg-slate-900 p-6 shadow-2xl">
            <h2 id="rare-discard-title" className="mb-1 text-lg font-bold text-red-300">⚠️ Tem certeza mesmo?</h2>
            <p className="mb-4 text-xs text-slate-300">
              {rareSlots.length === 1 ? "Este mascote é raro e está" : "Estes mascotes são raros e estão"} prestes a ser descartado{rareSlots.length === 1 ? "" : "s"}:
            </p>
            <div className="mb-4 max-h-56 space-y-1.5 overflow-y-auto">
              {rareSlots.map((m) => (
                <div key={m.id} className="flex items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2">
                  <img src={m.spriteUrl} alt="" className="h-11 w-11 shrink-0 object-contain" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">{m.nickname || m.name} · Lv.{m.level}</p>
                    <p className="text-[11px] font-bold text-[#FFCB05]">{m.warnings.join(" · ")}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-3">
              <button autoFocus onClick={() => { setRareWarning(false); setConfirming(false); }} disabled={isPending}
                className="flex-1 rounded-xl border border-border py-2.5 text-sm font-semibold text-slate-200 hover:text-white disabled:opacity-40">
                Cancelar
              </button>
              <button onClick={handleConfirmRecycle} disabled={isPending}
                className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50">
                {isPending ? <Loader2 size={15} className="mx-auto animate-spin" /> : "Descartar mesmo assim"}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirming && !rareWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-slate-900 p-6 shadow-2xl">
            <h2 className="mb-1 text-lg font-bold text-white">Confirmar Reciclagem?</h2>
            <p className="mb-4 text-xs text-slate-400">Os mascotes abaixo serão descartados. Até a meia-noite dá para trazê-los de volta na aba Desfazer, por {UNDO_DISCARD_COST} Pó cada; depois somem para sempre.</p>

            <div className="mb-4 max-h-48 overflow-y-auto space-y-1.5">
              {breakdown.map((b, i) => (
                <div key={b.mascot.id + i} className="flex items-center gap-3 rounded-xl border border-border bg-slate-800/60 px-3 py-2">
                  <img loading="lazy" decoding="async" src={b.mascot.spriteUrl} alt="" className="h-9 w-9 shrink-0 object-contain" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{b.mascot.nickname || b.mascot.name}</p>
                    <p className="text-[10px] text-slate-400">Lv.{b.mascot.level} · {RARITY_LABEL[b.mascot.rarity]}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs font-bold text-[#FFCB05]">🧫 {b.dust}</p>
                    {b.mult > 1 && <p className="text-[9px] text-yellow-400">×{b.mult.toFixed(1)} combo</p>}
                  </div>
                </div>
              ))}
            </div>

            <div className="mb-5 flex items-center justify-between rounded-xl border border-[#FFCB05]/30 bg-[#FFCB05]/5 px-4 py-3">
              <span className="text-sm font-semibold text-slate-300">Total que você receberá:</span>
              <span className="text-lg font-bold text-[#FFCB05]">🧫 {previewTotal} Pó de Criação</span>
            </div>

            <div className="flex gap-3">
              <button onClick={() => setConfirming(false)} disabled={isPending}
                className="flex-1 rounded-xl border border-border py-2.5 text-sm font-semibold text-slate-400 hover:text-white disabled:opacity-40">
                Cancelar
              </button>
              <button onClick={() => (rareSlots.length ? setRareWarning(true) : handleConfirmRecycle())} disabled={isPending}
                className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50">
                {isPending ? <Loader2 size={15} className="mx-auto animate-spin" /> : "Reciclar tudo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FoodTradeItem({ title, description, emoji, imageUrl, currencyEmoji = "🍖", currencyNoun = "comida", cost, food, used, limit, isPending, onBuy }: {
  title: string;
  description: string;
  emoji: string;
  /** Arte do item; quando ausente cai no emoji. */
  imageUrl?: string;
  /** Moeda da troca — o Doce Raro e pago em doces, nao em comida. */
  currencyEmoji?: string;
  currencyNoun?: string;
  cost: number;
  food: number;
  used?: number;
  limit?: number;
  isPending: boolean;
  onBuy: (quantity: number) => void;
}) {
  const remaining = typeof limit === "number" ? Math.max(0, limit - (used ?? 0)) : Infinity;
  const maxAffordable = Math.floor(food / cost);
  const maxQty = Math.max(1, Math.min(remaining, maxAffordable || 1));
  const [qty, setQty] = useState(1);
  const clampedQty = Math.max(1, Math.min(qty, Number.isFinite(maxQty) ? maxQty : qty));
  const atLimit = remaining <= 0;
  const totalCost = cost * clampedQty;
  const canAfford = food >= totalCost;

  return (
    <div className="flex items-center gap-4 rounded-2xl border border-amber-500/20 bg-slate-900 px-4 py-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-xl">
        {imageUrl ? <img src={imageUrl} alt="" aria-hidden className="h-8 w-8 object-contain" /> : emoji}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-white">{title}</p>
        <p className="text-xs text-slate-400">{description}</p>
        <div className="mt-1 flex items-center gap-3">
          <span className="text-xs font-bold text-amber-300">{currencyEmoji} {totalCost} {currencyNoun}{totalCost !== 1 ? "s" : ""}{clampedQty > 1 ? ` (${cost}×${clampedQty})` : ""}</span>
          {typeof limit === "number" ? (
            <span className={`text-[10px] ${atLimit ? "text-red-400" : "text-slate-500"}`}>{used ?? 0}/{limit} esta semana</span>
          ) : (
            <span className="text-[10px] text-emerald-400">Trocas ilimitadas</span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <div className="flex items-center rounded-lg border border-amber-500/30 bg-slate-950">
          <button type="button" aria-label="Diminuir" disabled={atLimit || clampedQty <= 1} onClick={() => setQty(Math.max(1, clampedQty - 1))} className="px-2 py-1 text-sm text-amber-300 disabled:opacity-30">−</button>
          <input
            type="number" min={1} inputMode="numeric"
            value={clampedQty}
            disabled={atLimit}
            onChange={(e) => {
              const v = parseInt(e.target.value.replace(/\D/g, ""), 10);
              setQty(Number.isNaN(v) ? 1 : Math.max(1, Number.isFinite(maxQty) ? Math.min(v, maxQty) : v));
            }}
            className="w-10 border-x border-amber-500/20 bg-transparent py-1 text-center text-sm text-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          />
          <button type="button" aria-label="Aumentar" disabled={atLimit || (Number.isFinite(maxQty) && clampedQty >= maxQty)} onClick={() => setQty(clampedQty + 1)} className="px-2 py-1 text-sm text-amber-300 disabled:opacity-30">+</button>
        </div>
        <button
          type="button"
          onClick={() => onBuy(clampedQty)}
          disabled={atLimit || !canAfford || isPending}
          className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isPending ? <Loader2 size={14} className="animate-spin" /> : "Trocar"}
        </button>
      </div>
    </div>
  );
}

function ShopItem({ title, description, cost, dust, used, limit, periodLabel = "esta semana", isPending, onBuy }: {
  title: string; description: string; cost: number;
  dust: number; used: number; limit: number; periodLabel?: string; isPending: boolean; onBuy: () => void;
}) {
  const atLimit = used >= limit;
  const canAfford = dust >= cost;
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-border bg-slate-900 px-4 py-3">
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-white">{title}</p>
        <p className="text-xs text-slate-400">{description}</p>
        <div className="mt-1 flex items-center gap-3">
          <span className="text-xs font-bold text-[#FFCB05]">🧫 {cost} Pó de Criação</span>
          <span className={`text-[10px] ${atLimit ? "text-red-400" : "text-slate-500"}`}>{used}/{limit} {periodLabel}</span>
        </div>
      </div>
      <button onClick={onBuy} disabled={atLimit || !canAfford || isPending}
        className="shrink-0 rounded-xl bg-[#FFCB05] px-4 py-2 text-sm font-bold text-[#1A1A2E] hover:bg-[#FFD700] disabled:cursor-not-allowed disabled:opacity-40">
        {isPending ? <Loader2 size={14} className="animate-spin" /> : "Trocar"}
      </button>
    </div>
  );
}
