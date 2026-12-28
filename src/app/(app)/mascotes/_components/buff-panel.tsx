"use client";

import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, GripVertical, Loader2, Search, Sparkles, X, Zap } from "lucide-react";
import { useMascotBuffAction, useLuckyEggAction, useWeaknessPolicyAction, usePicnicBasketAction, useNeutralizationZoneAction, useVacationTicketAction, useXpShareAction, removeXpShareAction, useRainbowFeatherAction, useMegaStoneAction, useMegaReverterAction, useAbilityTmAction, searchOwnedMascotsForItemAction } from "../actions";
import { MEGA_FORM_IDS, getMegaStoneByType, isMegaStoneType } from "@/lib/mega-evolution";
import { PERSONALITY_LABEL, PERSONALITY_DESCRIPTION, getMascotStatusGrowthMultiplier } from "@/lib/mascot-data";
import type { PlayerSpritePreferences } from "@/lib/sprite-preferences";
import { ITEM_GROUPS, itemGroup, organizeItems, type ItemGroupKey } from "./item-groups";
import { MascotCode, MascotSprite, MascotTargetDetails, type MascotTarget } from "./mascot-target";
import { FRESH_WATER_IMAGE } from "@/lib/item-image-assets";
import { getAbilityTmDef, readAbilityTmKey } from "@/lib/abilities/tm";

// O id do card vinculado ("<itemId>~bound") vai inteiro para o servidor, que gasta a unidade vinculada.
const isBoundKey = (id: string) => id.endsWith("~bound");

interface BuffItem {
  id: string; name: string; type: string; quantity: number;
  /** Cópia vinculada à conta (id termina em "~bound"); nunca empilha com a comum. */
  bound?: boolean;
  description?: string; imageUrl?: string;
  metadata?: { eggTier?: string; adminLabOriginOverride?: boolean; commonSpeciesOnly?: boolean; kind?: string; abilityKey?: string } | null;
}
type MascotOption = MascotTarget;

type RainbowFeatherSnapshot = {
  name: string;
  pokemonName: string;
  level: number;
  personality: string;
  statForce: number;
  statAgility: number;
  statCharisma: number;
  statInstinct: number;
  statVitality: number;
};

type RainbowFeatherComparison = {
  before: RainbowFeatherSnapshot;
  after: RainbowFeatherSnapshot;
};

const FEATHER_STATS = [
  ["Força", "statForce"],
  ["Agilidade", "statAgility"],
  ["Carisma", "statCharisma"],
  ["Instinto", "statInstinct"],
  ["Vitalidade", "statVitality"],
] as const;

const BUFF_EMOJI: Record<string, string> = {
  MASCOT_BUFF_EXP:   "⚡",
  MASCOT_BUFF_STAT:  "💊",
  MASCOT_BUFF_HAPPY: "🍯",
  MASCOT_BUFF_LUCK:  "🍀",
  MASCOT_BUFF_MOOD:  "💧",
  LUCKY_EGG:         "🥚✨",
  WEAKNESS_POLICY:   "🛡️",
  PICNIC_BASKET:     "🧺⚡",
  VACATION_TICKET:   "🏖️",
  XP_SHARE:          "📡",
  XP_SHARE_TEAM:     "📡",
  RAINBOW_FEATHER:   "🌈",
  MEGA_REVERTER:     "↩️",
  ANTIDOTE:          "🧪",
  FIRST_AID_KIT:     "🩹",
  NEUTRALIZATION_ZONE: "🛡️",
  ABILITY_TM:        "💿",
};

// Onde cada buff de EXP se aplica
const EXP_BUFF_AREAS: Record<string, { label: string; applies: boolean }[]> = {
  MASCOT_BUFF_EXP: [
    { label: "Expedição",   applies: true },
    { label: "Arena",       applies: true },
    { label: "Interações",  applies: true },
    { label: "Férias",      applies: false },
  ],
  PICNIC_BASKET: [
    { label: "Expedição",   applies: true },
    { label: "Arena",       applies: false },
    { label: "Interações",  applies: false },
    { label: "Férias",      applies: false },
  ],
  LUCKY_EGG: [
    { label: "Expedição",   applies: true },
    { label: "Arena",       applies: false },
    { label: "Interações",  applies: false },
    { label: "Férias",      applies: false },
  ],
};

// Itens que não precisam de seleção de mascote (aplicados globalmente ou com lógica especial)
const PLAYER_LEVEL_ITEMS = new Set(["PICNIC_BASKET", "NEUTRALIZATION_ZONE"]);
// Itens irreversíveis que precisam de confirmação extra
const DESTRUCTIVE_ITEMS = new Set(["RAINBOW_FEATHER", "MEGA_REVERTER"]);

const PROTEIN_LIMIT = 3;

interface Props {
  buffs: BuffItem[];
  mascots: MascotOption[];
  /** mascotId → número de doses de Proteína Zika já recebidas (máx 3) */
  proteinDoses?: Record<string, number>;
  /** mascotId → buffs ativos (para detectar sobreposição de EXP_BOOST) */
  activeBuffsByMascot?: Record<string, string[]>;
  spritePreferences?: PlayerSpritePreferences | null;
}

export function BuffPanel({ buffs, mascots, proteinDoses = {}, activeBuffsByMascot = {}, spritePreferences }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Erro fixo na tela (além do toast): nada de falha silenciosa ao usar um item.
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [selectedBuff, setSelectedBuff] = useState<string>("");
  // Task: só considera um mascote quando ele é escolhido de fato no campo de busca.
  const [selectedMascot, setSelectedMascot] = useState<string>("");
  const [selectedMascotObj, setSelectedMascotObj] = useState<MascotOption | null>(null);
  const [featherComparison, setFeatherComparison] = useState<RainbowFeatherComparison | null>(null);
  const [waterResult, setWaterResult] = useState<{ mascotName: string; from: string; to: string } | null>(null);
  // Busca digitável de mascotes (não só favoritos) para o uso de itens.
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<MascotOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [mascotPage, setMascotPage] = useState(0);
  const searchSeq = useRef(0);
  const useDialog = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const q = search.trim();
    setMascotPage(0);
    if (!q) { setResults([]); setSearching(false); return; }
    setSearching(true);
    const seq = ++searchSeq.current;
    const timer = window.setTimeout(async () => {
      const res = await searchOwnedMascotsForItemAction(q);
      if (seq !== searchSeq.current) return;
      setSearching(false);
      if (res.error) { setResults([]); return; }
      setResults(res.mascots ?? []);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Janela de uso do item (dialog nativo: prende o foco e fecha com Esc).
  const usingItem = selectedBuff !== "";
  useEffect(() => {
    const el = useDialog.current;
    if (usingItem && el && !el.open) el.showModal();
    if (!usingItem && el?.open) el.close();
  }, [usingItem]);

  // Se o item selecionado acabou (saiu do inventário), fecha a janela de uso.
  useEffect(() => {
    if (selectedBuff && !buffs.some((b) => b.id === selectedBuff)) {
      setSelectedBuff("");
      setSelectedMascot("");
      setSelectedMascotObj(null);
      setSearch("");
      setResults([]);
    }
  }, [buffs, selectedBuff]);

  // ── Reorganização de itens (ordem manual + drag-and-drop) com paginação ──────
  const ITEMS_PER_PAGE = 12;
  const ORDER_STORAGE_KEY = "mascot-item-order-v1";
  const MODE_STORAGE_KEY = "mascot-item-order-mode-v1";
  const [itemOrder, setItemOrder] = useState<string[]>([]);
  const [reorderMode, setReorderMode] = useState(false);
  const [itemQuery, setItemQuery] = useState("");
  const [page, setPage] = useState(0);
  // Automática até o jogador salvar uma ordem manual ou escolher outra opção.
  const [autoOrder, setAutoOrder] = useState(true);
  // Categorias filtradas, na ordem em que foram tocadas: essa ordem manda na lista enquanto o filtro estiver ativo.
  const [groupFilter, setGroupFilter] = useState<ItemGroupKey[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(ORDER_STORAGE_KEY);
      if (raw) setItemOrder(JSON.parse(raw) as string[]);
      const mode = localStorage.getItem(MODE_STORAGE_KEY);
      setAutoOrder(mode ? mode === "auto" : !raw);
    } catch { /* ignora armazenamento indisponível */ }
  }, []);

  const persistOrder = (ids: string[]) => {
    setItemOrder(ids);
    try { localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(ids)); } catch { /* ignora */ }
  };

  const changeMode = (auto: boolean) => {
    setAutoOrder(auto);
    setPage(0);
    try { localStorage.setItem(MODE_STORAGE_KEY, auto ? "auto" : "manual"); } catch { /* ignora */ }
  };
  const toggleGroup = (key: ItemGroupKey) => {
    setGroupFilter((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]);
    setPage(0);
  };

  if (buffs.length === 0) return null;

  const selectedBuffItem = buffs.find(b => b.id === selectedBuff);
  const isProtein = selectedBuffItem?.type === "MASCOT_BUFF_STAT";
  const isExpBuff = selectedBuffItem?.type === "MASCOT_BUFF_EXP";
  const isMegaStone = selectedBuffItem ? isMegaStoneType(selectedBuffItem.type) : false;
  const selectedMegaStone = selectedBuffItem ? getMegaStoneByType(selectedBuffItem.type) : null;
  const isRainbowFeather = selectedBuffItem?.type === "RAINBOW_FEATHER";
  const isAbilityTm = selectedBuffItem?.type === "ABILITY_TM";
  const abilityTmDef = isAbilityTm ? getAbilityTmDef(readAbilityTmKey(selectedBuffItem?.metadata) ?? "") : null;
  const isWeaknessPolicy = selectedBuffItem?.type === "WEAKNESS_POLICY";
  const isAntidote = selectedBuffItem?.type === "ANTIDOTE";
  // Kit age na conta inteira: qualquer mascote serve como ponto de uso.
  const isFirstAidKit = selectedBuffItem?.type === "FIRST_AID_KIT";
  const isAdminLabFeather = selectedBuffItem?.metadata?.adminLabOriginOverride === true;
  const featherTier = selectedBuffItem?.metadata?.eggTier;
  const tierRank: Record<string, number> = { COMMON: 0, RARE: 1, EVENT: 2, SPECIAL: 3, LAB: 4 };
  const getOriginTier = (mascot: MascotOption) => {
    const originKey = mascot.hatchedFromEggOrigin?.startsWith("GEN_CHOICE:") || mascot.hatchedFromEggOrigin?.startsWith("GEN_RANDOM:")
      ? mascot.hatchedFromEggOrigin.split(":")[1]
      : mascot.hatchedFromEggType;
    return !mascot.hatchedFromEggType ? "RARE"
      : originKey === "LAB" ? "LAB"
      : originKey === "SPECIAL" ? "SPECIAL"
      : originKey === "EVENT" ? "EVENT"
      : originKey === "RARE" ? "RARE"
      : "COMMON";
  };
  const isEligible = (mascot: MascotOption) => {
    if (isFirstAidKit) return true;
    if (selectedBuffItem?.type === "MASCOT_BUFF_MOOD") return !mascot.arenaState || mascot.arenaState === "FREE";
    if (isAbilityTm) return Boolean(abilityTmDef?.pokemonIds.includes(mascot.pokemonId)) && mascot.hiddenAbilityUnlocked !== true;
    if (isAntidote) return Boolean(mascot.diseasedAt);
    if (isWeaknessPolicy) {
      const hasActiveRest = Boolean(mascot.restingUntil && new Date(mascot.restingUntil) > new Date());
      return mascot.arenaState === "INJURED" || mascot.arenaState === "RESTING" || hasActiveRest;
    }
    if (isMegaStone && selectedMegaStone) {
      if (!(mascot.pokemonId === selectedMegaStone.compatiblePokemonId && mascot.level >= selectedMegaStone.minLevel)) return false;
    }
    if (selectedBuffItem?.type === "MEGA_REVERTER") return MEGA_FORM_IDS.has(mascot.pokemonId) && (!mascot.arenaState || mascot.arenaState === "FREE");
    if (!isRainbowFeather) return true;
    if (mascot.arenaState && mascot.arenaState !== "FREE") return false;
    if (isAdminLabFeather) return !mascot.hatchedFromEggType && !mascot.hatchedFromEggOrigin;
    if (selectedBuffItem?.metadata?.commonSpeciesOnly && getMascotStatusGrowthMultiplier(mascot.pokemonId) !== 1) return false;
    if (!featherTier) return true;
    return tierRank[featherTier] >= tierRank[getOriginTier(mascot)];
  };
  // Lista base: resultados da busca digitada ou, sem busca, os favoritos/companheiro.
  const baseCandidates: MascotOption[] = search.trim()
    ? results
    : mascots.map((m) => ({ ...m, proteinDoses: proteinDoses[m.id] ?? m.proteinDoses ?? 0, activeBuffTypes: activeBuffsByMascot[m.id] ?? m.activeBuffTypes ?? [] }));
  const mascotOptions = baseCandidates.filter(isEligible);
  // Paginação do dropdown de busca de mascotes (9 por página).
  const MASCOT_PAGE_SIZE = 9;
  const mascotTotalPages = Math.max(1, Math.ceil(mascotOptions.length / MASCOT_PAGE_SIZE));
  const mascotSafePage = Math.min(mascotPage, mascotTotalPages - 1);
  const pagedMascotOptions = mascotOptions.slice(mascotSafePage * MASCOT_PAGE_SIZE, mascotSafePage * MASCOT_PAGE_SIZE + MASCOT_PAGE_SIZE);
  const selectedMascotDoses = selectedMascotObj?.proteinDoses ?? 0;
  const proteinFull = selectedMascotDoses >= PROTEIN_LIMIT;
  const selectedMascotItem = selectedMascotObj;
  const originTier = selectedMascotItem ? getOriginTier(selectedMascotItem) : "RARE";
  const featherAboveOrigin = selectedBuffItem?.type === "RAINBOW_FEATHER"
    && Boolean(featherTier)
    && tierRank[featherTier ?? "COMMON"] > tierRank[originTier];
  const featherWarning = isAdminLabFeather
    ? "Uso único por conta. O mascote receberá atributos de Ovo de Laboratório e terá essa origem registrada permanentemente."
    : featherAboveOrigin
    ? !selectedMascotItem?.hatchedFromEggType
      ? "Este mascote não possui ovo de origem registrado. Mesmo usando uma pena de Evento, Especial ou Laboratório, os atributos serão sorteados apenas no intervalo de Ovo Raro."
      : `Esta pena é superior ao ovo de origem registrado (${originTier === "COMMON" ? "Comum" : originTier === "RARE" ? "Raro" : originTier === "EVENT" ? "Evento" : originTier === "SPECIAL" ? "Especial" : "Laboratório"}). Ela pode ser usada, mas os atributos continuarão respeitando o intervalo da origem.`
    : null;

  // Verifica se o mascote selecionado já tem EXP_BOOST ativo
  const selectedMascotActiveBuffs = selectedMascotObj?.activeBuffTypes ?? [];
  useEffect(() => { setInlineError(null); }, [selectedMascot, selectedBuff]);
  // Motivos conhecidos pelos quais o Ticket de Férias será recusado: mostrados ANTES de clicar, com o que fazer.
  const blockReason: string | null = (() => {
    if (selectedBuffItem?.type !== "VACATION_TICKET" || !selectedMascotObj) return null;
    const m = selectedMascotObj;
    const name = m.name;
    if ((m.activeBuffTypes ?? []).some((t) => t === "XP_SHARE" || t === "XP_SHARE_TEAM")) {
      return `${name} está com o Compartilhador de XP equipado e não pode ir de férias. Abra o card do mascote, desequipe o Compartilhador (ele volta para o seu inventário) e tente de novo.`;
    }
    const restMs = m.restingUntil ? new Date(m.restingUntil).getTime() - Date.now() : 0;
    if (restMs > 0) return `${name} está em repouso por mais ${Math.ceil(restMs / 60_000)} min. Espere terminar ou use uma Política de Fraqueza.`;
    if (m.arenaState === "INJURED") return `${name} está ferido. Passe pelo Atendimento SUS antes de enviá-lo de férias.`;
    if (m.arenaState === "ARENA") return `${name} está em uma equipe da Arena Z. Retire-o da equipe antes de enviá-lo de férias.`;
    if (m.arenaState && m.arenaState !== "FREE" && m.arenaState !== "RESTING") return `${name} não está livre para ir de férias no momento (${m.arenaState}).`;
    return null;
  })();
  const mascotHasExpBoost = selectedMascotActiveBuffs.includes("EXP_BOOST");

  const closeUse = () => { if (pending) return; searchSeq.current += 1; setSelectedBuff(""); clearMascot(); setInlineError(null); };
  const pickMascot = (mascot: MascotOption) => {
    setSelectedMascot(mascot.id);
    setSelectedMascotObj(mascot);
    setSearch("");
    setResults([]);
  };
  const clearMascot = () => {
    setSelectedMascot("");
    setSelectedMascotObj(null);
    setSearch("");
    setResults([]);
  };

  // Ordena os itens conforme a ordem salva; itens novos entram no fim.
  const orderedBuffs = (() => {
    const byId = new Map(buffs.map((b) => [b.id, b]));
    const seen = new Set<string>();
    const out: BuffItem[] = [];
    for (const id of itemOrder) {
      const b = byId.get(id);
      if (b) { out.push(b); seen.add(id); }
    }
    for (const b of buffs) if (!seen.has(b.id)) out.push(b);
    return out;
  })();
  // Busca nos itens (nome/descrição). Em "Reorganizar" a lista completa é usada para não bagunçar a ordem.
  const nq = itemQuery.trim().normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // Filtro cujo último item acabou deixa de valer sozinho.
  const availableGroups = ITEM_GROUPS
    .map((g) => ({ ...g, count: buffs.filter((b) => itemGroup(b) === g.key).length }))
    .filter((g) => g.count > 0);
  const activeGroups = groupFilter.filter((key) => availableGroups.some((g) => g.key === key));
  const grouped = !reorderMode && (activeGroups.length > 0 || autoOrder);
  const listedBuffs = grouped ? organizeItems(buffs, activeGroups) : orderedBuffs;
  const visibleBuffs = reorderMode || !nq
    ? listedBuffs
    : listedBuffs.filter((b) => `${b.name} ${b.description ?? ""}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(nq));
  const totalPages = Math.max(1, Math.ceil(visibleBuffs.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const pageStart = safePage * ITEMS_PER_PAGE;
  const pageBuffs = visibleBuffs.slice(pageStart, pageStart + ITEMS_PER_PAGE);

  const moveItemTo = (id: string, globalIndex: number) => {
    const ids = orderedBuffs.map((b) => b.id).filter((x) => x !== id);
    const clamped = Math.max(0, Math.min(ids.length, globalIndex));
    ids.splice(clamped, 0, id);
    persistOrder(ids);
  };
  const nudgeItem = (id: string, delta: number) => {
    const currentIndex = orderedBuffs.findIndex((b) => b.id === id);
    if (currentIndex < 0) return;
    moveItemTo(id, currentIndex + delta);
  };
  const onRowPointerMove = (e: React.PointerEvent) => {
    if (!draggingId) return;
    const y = e.clientY;
    let targetLocal = pageBuffs.length - 1;
    for (let i = 0; i < pageBuffs.length; i++) {
      const el = rowRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (y < rect.top + rect.height / 2) { targetLocal = i; break; }
    }
    if (pageBuffs[targetLocal]?.id !== draggingId) moveItemTo(draggingId, pageStart + targetLocal);
  };

  const handleUse = () => {
    if (!selectedBuffItem) return;
    setInlineError(null);
    if (blockReason) { setInlineError(blockReason); toast.error(blockReason, { duration: 12000 }); return; }
    const isPlayerLevel = PLAYER_LEVEL_ITEMS.has(selectedBuffItem.type);
    const isDestructive = DESTRUCTIVE_ITEMS.has(selectedBuffItem.type);

    if (!isPlayerLevel && !selectedMascot) { setInlineError("Selecione um mascote."); toast.error("Selecione um mascote."); return; }
    if (!isPlayerLevel && selectedMascotObj && !isEligible(selectedMascotObj)) {
      toast.error(isMegaStone && selectedMegaStone
        ? `Selecione um ${selectedMegaStone.compatiblePokemonName} Nv.${selectedMegaStone.minLevel}+ compatível.`
        : selectedBuffItem?.type === "MEGA_REVERTER"
          ? "Selecione um mascote Mega Evoluído e livre."
          : isAbilityTm
          ? "Este TM só funciona em mascotes que têm essa habilidade como oculta e ainda não a desbloquearam."
          : "Este mascote não é elegível para este item.");
      return;
    }

    if (isProtein && proteinFull) {
      toast.error(`Este mascote já recebeu ${PROTEIN_LIMIT} doses de Proteína Zika (limite máximo).`); return;
    }

    const mascotName = selectedMascotObj?.name ?? "mascote";

    let confirmMsg: string;
    if (isDestructive) {
      confirmMsg = `⚠️ ATENÇÃO: Usar ${selectedBuffItem.name} em ${mascotName} vai voltar o mascote ao nível 1 e sortear novamente personalidade e atributos. Esta ação é IRREVERSÍVEL.${featherWarning ? `\n\n${featherWarning}` : ""}\n\nTem certeza?`;
    } else if (isExpBuff && mascotHasExpBoost) {
      confirmMsg = `${mascotName} já tem uma Vitamina Elétrica ativa. Usar outra irá REMOVER o buff atual e aplicar um novo. Deseja continuar?`;
    } else if (selectedBuffItem.type === "NEUTRALIZATION_ZONE") {
      confirmMsg = "Ativar a Zona de Neutralização? Por 1h ninguém ataca suas equipes no PvP da Arena Z, e você também não ataca no PvP nesse período. Só pode ser usada 1 vez por dia.";
    } else if (isPlayerLevel) {
      confirmMsg = `Usar ${selectedBuffItem.name}? A próxima expedição terá -30% de duração e as iniciadas nas próximas 3h receberão bônus por modo.`;
    } else {
      confirmMsg = `Usar ${selectedBuffItem.name} em ${mascotName}?`;
    }

    if (!confirm(confirmMsg)) return;
    if (isDestructive && !confirm("Confirme novamente: isso não pode ser desfeito.")) return;

    startTransition(async () => {
      let r: {
        error?: string;
        replacedExistingBuff?: boolean;
        megaName?: string;
        baseName?: string;
        abilityName?: string;
        statRange?: string;
        comparison?: RainbowFeatherComparison;
        personalityChange?: { from: string; to: string };
        honeyOutcome?: {
          type: "NEW_FRIEND" | "BONUS_EVENT";
          partnerName: string;
          message: string;
        } | null;
      };
      const t = selectedBuffItem.type;

      try {
        const bound = isBoundKey(selectedBuff);
        if (t === "LUCKY_EGG") r = await useLuckyEggAction(selectedMascot, bound);
        else if (t === "WEAKNESS_POLICY") r = await useWeaknessPolicyAction(selectedMascot, bound);
        else if (t === "PICNIC_BASKET") r = await usePicnicBasketAction(bound);
        else if (t === "NEUTRALIZATION_ZONE") r = await useNeutralizationZoneAction(bound);
        else if (t === "VACATION_TICKET") r = await useVacationTicketAction(selectedMascot, bound);
        else if (t === "XP_SHARE" || t === "XP_SHARE_TEAM") r = await useXpShareAction(selectedMascot, selectedBuff);
        else if (t === "RAINBOW_FEATHER") r = await useRainbowFeatherAction(selectedMascot, selectedBuff);
        else if (t === "MEGA_REVERTER") r = await useMegaReverterAction(selectedMascot, selectedBuff);
        else if (isMegaStoneType(t)) r = await useMegaStoneAction(selectedMascot, selectedBuff);
        else if (t === "ABILITY_TM") r = await useAbilityTmAction(selectedMascot, selectedBuff);
        else r = await useMascotBuffAction(selectedMascot, selectedBuff);
      } catch (error) {
        // Falha de rede/servidor (ex.: página aberta antes de uma atualização): antes ficava silenciosa.
        console.error("[BuffPanel] falha ao usar o item", error);
        setInlineError("Não foi possível concluir agora (falha de comunicação com o servidor). Recarregue a página e tente de novo; o item não foi gasto.");
        toast.error("Não foi possível concluir agora (falha de comunicação com o servidor). Recarregue a página e tente de novo; o item não foi gasto.", { duration: 10000 });
        return;
      }

      if (r.error) { setInlineError(r.error); toast.error(r.error, { duration: 12000 }); }
      else {
        setInlineError(null);
        if (r.replacedExistingBuff) {
          toast.success(`Vitamina Elétrica anterior removida. Novo buff aplicado em ${mascotName}! ⚡`);
        } else if (t === "NEUTRALIZATION_ZONE") {
          toast.success("Zona de Neutralização ativada: você está protegido do PvP por 1h. 🛡️");
        } else if (t === "PICNIC_BASKET") {
          toast.success("Piquenique ativado: próxima expedição -30% e bônus por modo durante 3h. 🧺");
        } else if (t === "VACATION_TICKET") {
          toast.success(`${mascotName} foi de férias com o Professor Carvalho! Volta em 5 dias. 🏖️`);
        } else if (t === "XP_SHARE" || t === "XP_SHARE_TEAM") {
          toast.success(`Compartilhador de XP equipado em ${mascotName}! 📡`);
        } else if (t === "RAINBOW_FEATHER") {
          toast.success(`${mascotName} renasceu no nível 1 com atributos ${r.statRange ?? "ressorteados"}! 🌈`);
          if (r.comparison) setFeatherComparison(r.comparison);
          else window.setTimeout(() => window.location.reload(), 600);
        } else if (t === "ABILITY_TM") {
          toast.success(`${mascotName} desbloqueou a habilidade oculta ${r.abilityName ?? ""}! 💿`);
        } else if (t === "MEGA_REVERTER") {
          toast.success(`${mascotName} voltou a ser ${r.baseName ?? "sua forma anterior"}! ↩️`);
        } else if (isMegaStoneType(t)) {
          toast.success(`${mascotName} despertou ${r.megaName ?? "uma Mega Evolução"}! 🔮`);
        } else if (t === "MASCOT_BUFF_MOOD" && r.personalityChange) {
          setWaterResult({ mascotName, ...r.personalityChange });
        } else if (t === "LUCKY_EGG") {
          toast.success(`Ovo da Sorte ativado em ${mascotName}! Próximo treinamento +20% EXP. 🥚`);
        } else if (t === "WEAKNESS_POLICY") {
          toast.success(`${mascotName} se recuperou, saiu do repouso e voltou para o combate! 🛡️`);
        } else if (t === "MASCOT_BUFF_HAPPY" && r.honeyOutcome) {
          toast.success(r.honeyOutcome.message, { duration: 8000 });
        } else if (t === "MASCOT_BUFF_HAPPY") {
          toast.success(`${mascotName} ficou com felicidade máxima! A chance social não ativou desta vez. 🍯`);
        } else {
          toast.success("Item usado com sucesso! ✨");
        }
        // Cada uso concluído encerra a seleção atual, mesmo quando ainda restam
        // unidades do item. Isso evita que um segundo clique aplique novamente o
        // mesmo item/mascote por engano e devolve a busca ao estado inicial.
        searchSeq.current += 1;
        setSelectedBuff("");
        setSelectedMascot("");
        setSelectedMascotObj(null);
        setSearch("");
        setResults([]);
        setMascotPage(0);
        // A Pena mantém o painel montado para exibir o comparativo. O card é
        // recarregado ao fechar o modal; outros itens continuam atualizando já.
        if (t !== "RAINBOW_FEATHER" || !r.comparison) router.refresh();
      }
    });
  };

  return (
    <div className="rounded-2xl border border-border bg-slate-950/50 p-5 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Zap size={16} className="text-[#FFCB05]" />
        <h2 className="font-semibold text-slate-200">Itens Especiais</h2>
        <span className="text-xs text-slate-500">— use em seus mascotes</span>
        {orderedBuffs.length > 1 && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {!reorderMode && (
              <div role="group" aria-label="Ordem dos itens" className="flex overflow-hidden rounded-lg border border-border text-[11px] font-semibold">
                {[true, false].map((auto) => (
                  <button key={String(auto)} type="button" aria-pressed={autoOrder === auto} onClick={() => changeMode(auto)}
                    className={`px-2.5 py-1 transition-colors ${autoOrder === auto ? "bg-[#FFCB05]/20 text-[#FFCB05]" : "text-slate-400 hover:text-slate-200"}`}>
                    {auto ? "Automática" : "Manual"}
                  </button>
                ))}
              </div>
            )}
            {(!autoOrder || reorderMode) && (
              <button
                type="button"
                onClick={() => { setReorderMode((v) => !v); setDraggingId(null); setGroupFilter([]); setPage(0); }}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  reorderMode ? "border-[#FFCB05]/50 bg-[#FFCB05]/15 text-[#FFCB05]" : "border-border text-slate-400 hover:text-slate-200"
                }`}
              >
                {reorderMode ? "Concluir" : "Reorganizar"}
              </button>
            )}
          </div>
        )}
      </div>

      {!reorderMode && orderedBuffs.length > 1 && (
        <label className="flex items-center gap-2 rounded-xl border border-border bg-slate-900/40 px-3 py-2">
          <Search size={14} className="text-slate-500" />
          <input
            type="search"
            value={itemQuery}
            onChange={(e) => { setItemQuery(e.target.value); setPage(0); }}
            placeholder="Buscar nos seus itens (nome ou descrição)…"
            className="w-full bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-600"
          />
        </label>
      )}
      {!reorderMode && availableGroups.length > 1 && (
        <div className="space-y-1.5">
          <div role="group" aria-label="Filtrar por tipo de item" className="flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={activeGroups.length === 0} onClick={() => { setGroupFilter([]); setPage(0); }}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${activeGroups.length === 0 ? "border-[#FFCB05]/60 bg-[#FFCB05]/15 text-[#FFCB05]" : "border-border text-slate-400 hover:text-slate-200"}`}>
              Todos
            </button>
            {availableGroups.map((g) => {
              const position = activeGroups.indexOf(g.key);
              return (
                <button key={g.key} type="button" aria-pressed={position >= 0} onClick={() => toggleGroup(g.key)}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${position >= 0 ? "border-[#FFCB05]/60 bg-[#FFCB05]/15 text-[#FFCB05]" : "border-border text-slate-400 hover:text-slate-200"}`}>
                  {position >= 0 && <b className="grid h-4 w-4 place-items-center rounded-full bg-[#FFCB05] text-[9px] text-slate-950">{position + 1}</b>}
                  {g.emoji} {g.label} <span className="opacity-60">{g.count}</span>
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-slate-500">Toque em mais de um tipo para montar a ordem: o primeiro que você tocar aparece primeiro.</p>
        </div>
      )}
      {!reorderMode && nq && visibleBuffs.length === 0 && <p className="text-xs text-slate-500">Nenhum item encontrado.</p>}

      {reorderMode ? (
        /* Modo de reorganização: lista arrastável (mouse e toque) com ajuste fino */
        <div className="space-y-2">
          <p className="text-[11px] text-slate-500">Arraste pela alça ⠿ para reordenar, ou use ▲ ▼ para mover entre páginas. A ordem fica salva neste dispositivo.</p>
          <div className="space-y-1.5" onPointerMove={onRowPointerMove} onPointerUp={() => setDraggingId(null)} onPointerCancel={() => setDraggingId(null)}>
            {pageBuffs.map((buff, localIndex) => {
              const emoji = BUFF_EMOJI[buff.type] ?? (isMegaStoneType(buff.type) ? "🔮" : "✨");
              const globalIndex = pageStart + localIndex;
              return (
                <div
                  key={buff.id}
                  ref={(el) => { rowRefs.current[localIndex] = el; }}
                  className={`flex items-center gap-2 rounded-xl border p-2.5 transition-colors ${
                    draggingId === buff.id ? "border-[#FFCB05]/70 bg-[#FFCB05]/10 opacity-90" : "border-border bg-slate-900/40"
                  }`}
                >
                  <button
                    type="button"
                    onPointerDown={(e) => { setDraggingId(buff.id); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }}
                    className="shrink-0 cursor-grab touch-none text-slate-500 hover:text-slate-300 active:cursor-grabbing"
                    style={{ touchAction: "none" }}
                    aria-label="Arrastar para reordenar"
                  >
                    <GripVertical size={16} />
                  </button>
                  {buff.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img loading="lazy" decoding="async" src={buff.imageUrl} alt="" className="h-7 w-7 shrink-0 object-contain" />
                  ) : (
                    <span className="shrink-0 text-xl">{emoji}</span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-white">{buff.name}{buff.bound && (<span className="ml-1 inline-flex items-center gap-0.5 rounded-full border border-cyan-300/50 bg-cyan-400/15 px-1.5 py-0.5 align-middle text-[8px] font-black uppercase tracking-wide text-cyan-100" title="Vinculado à conta: não pode ser vendido nem trocado">🔒 Vinculado à conta</span>)}</p>
                    <p className="text-[10px] text-[#FFCB05]">×{buff.quantity} · #{globalIndex + 1}</p>
                  </div>
                  <div className="flex shrink-0 flex-col">
                    <button type="button" disabled={globalIndex === 0} onClick={() => nudgeItem(buff.id, -1)} aria-label="Mover para cima" className="rounded p-0.5 text-slate-400 hover:text-[#FFCB05] disabled:opacity-30">
                      <ChevronUp size={13} />
                    </button>
                    <button type="button" disabled={globalIndex === orderedBuffs.length - 1} onClick={() => nudgeItem(buff.id, 1)} aria-label="Mover para baixo" className="rounded p-0.5 text-slate-400 hover:text-[#FFCB05] disabled:opacity-30">
                      <ChevronDown size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
      /* Lista de buffs disponíveis (paginada) */
      <div className="grid gap-2 sm:grid-cols-2">
        {pageBuffs.map((buff, index) => {
          const group = grouped ? ITEM_GROUPS.find((g) => g.key === itemGroup(buff)) : null;
          const startsGroup = group && (index === 0 || itemGroup(pageBuffs[index - 1]) !== group.key);
          const emoji = BUFF_EMOJI[buff.type] ?? (isMegaStoneType(buff.type) ? "🔮" : "✨");
          const isThisProtein = buff.type === "MASCOT_BUFF_STAT";
          const areas = EXP_BUFF_AREAS[buff.type];
          return (
            <Fragment key={buff.id}>
            {startsGroup && <h3 className="mt-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 sm:col-span-2">{group.emoji} {group.label}</h3>}
            <button type="button"
              onClick={() => {
                setSelectedBuff(buff.id);
                clearMascot();
                if (buff.type === "WEAKNESS_POLICY") {
                  const firstRecoverable = mascots.find((mascot) => {
                    const hasActiveRest = Boolean(mascot.restingUntil && new Date(mascot.restingUntil) > new Date());
                    return mascot.arenaState === "INJURED" || mascot.arenaState === "RESTING" || hasActiveRest;
                  });
                  if (firstRecoverable) {
                    setSelectedMascot(firstRecoverable.id);
                    setSelectedMascotObj({ ...firstRecoverable, proteinDoses: proteinDoses[firstRecoverable.id] ?? 0, activeBuffTypes: activeBuffsByMascot[firstRecoverable.id] ?? [] });
                  }
                }
              }}
              className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                selectedBuff === buff.id
                  ? "border-[#FFCB05]/50 bg-[#FFCB05]/10"
                  : "border-border bg-slate-900/40 hover:border-slate-600"
              }`}>
              {buff.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" decoding="async" src={buff.imageUrl} alt="" className="h-8 w-8 object-contain shrink-0 mt-0.5" />
              ) : (
                <span className="text-2xl shrink-0">{emoji}</span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white">{buff.name}{buff.bound && (<span className="ml-1 inline-flex items-center gap-0.5 rounded-full border border-cyan-300/50 bg-cyan-400/15 px-1.5 py-0.5 align-middle text-[8px] font-black uppercase tracking-wide text-cyan-100" title="Vinculado à conta: não pode ser vendido nem trocado">🔒 Vinculado à conta</span>)}</p>
                {buff.description && (
                  <p className="text-[10px] leading-relaxed text-slate-500">{buff.description}</p>
                )}
                <p className="text-[10px] text-[#FFCB05] mt-0.5">×{buff.quantity} disponível</p>

                {/* Indicador de onde o buff de EXP se aplica */}
                {areas && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {areas.map(a => (
                      <span key={a.label} className={`text-[9px] font-semibold px-1 rounded ${
                        a.applies ? "text-green-300 bg-green-500/10 border border-green-500/20" : "text-slate-600 bg-slate-800/40 border border-slate-700/30 line-through"
                      }`}>
                        {a.label}
                      </span>
                    ))}
                  </div>
                )}
                {isThisProtein && <p className="mt-1 text-[9px] font-semibold text-slate-400">Até {PROTEIN_LIMIT} doses por mascote</p>}
              </div>
            </button>
            </Fragment>
          );
        })}
      </div>
      )}

      {/* Paginação dos itens */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={safePage <= 0}
            onClick={() => setPage(safePage - 1)}
            className="flex items-center gap-1 rounded-lg border border-border bg-slate-900 px-2.5 py-1 text-[11px] text-slate-400 hover:text-slate-200 disabled:opacity-40"
          >
            <ChevronLeft size={12} /> Anterior
          </button>
          <span className="text-[11px] text-slate-500">Página {safePage + 1} de {totalPages}</span>
          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            onClick={() => setPage(safePage + 1)}
            className="flex items-center gap-1 rounded-lg border border-border bg-slate-900 px-2.5 py-1 text-[11px] text-slate-400 hover:text-slate-200 disabled:opacity-40"
          >
            Próxima <ChevronRight size={12} />
          </button>
        </div>
      )}

      {/* Janela de uso: escolha do mascote alvo, detalhes, avisos e confirmação */}
      {selectedBuffItem && (() => {
        const playerLevel = PLAYER_LEVEL_ITEMS.has(selectedBuffItem.type);
        const itemEmoji = BUFF_EMOJI[selectedBuffItem.type] ?? (isMegaStone ? "🔮" : "✨");
        return (
          <dialog
            ref={useDialog}
            aria-labelledby="use-item-title"
            onCancel={(e) => { e.preventDefault(); closeUse(); }}
            onClick={(e) => { if (e.target === e.currentTarget) closeUse(); }}
            style={{ margin: "auto" }}
            className="max-h-[92dvh] w-[min(640px,calc(100vw-16px))] overflow-hidden rounded-3xl border border-[#FFCB05]/30 bg-slate-950 p-0 text-slate-200 shadow-2xl backdrop:bg-black/80 backdrop:backdrop-blur-sm"
          >
            <div className="flex max-h-[92dvh] flex-col">
              <header className="flex items-start gap-3 border-b border-border bg-slate-900/60 p-4">
                {selectedBuffItem.imageUrl
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={selectedBuffItem.imageUrl} alt="" className="h-12 w-12 shrink-0 object-contain" />
                  : <span className="text-4xl">{itemEmoji}</span>}
                <div className="min-w-0 flex-1">
                  <h3 id="use-item-title" className="text-base font-black text-white">{selectedBuffItem.name} <span className="text-xs font-bold text-[#FFCB05]">×{selectedBuffItem.quantity}</span></h3>
                  {selectedBuffItem.bound && <p className="text-[10px] font-bold text-cyan-200">🔒 Vinculado à conta</p>}
                  {selectedBuffItem.description && <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{selectedBuffItem.description}</p>}
                </div>
                <button type="button" disabled={pending} onClick={closeUse} aria-label="Fechar" className="rounded-full border border-slate-700 p-1.5 text-slate-400 hover:text-white disabled:opacity-40"><X size={16} /></button>
              </header>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                {playerLevel ? (
                  <p className="text-sm leading-relaxed text-slate-300">{selectedBuffItem.type === "NEUTRALIZATION_ZONE" ? "Protege toda a sua conta do PvP da Arena Z por 1h. Uso: 1 vez por dia (reinicia à meia-noite, horário de Brasília)." : "Aplica-se automaticamente à Equipe Favorita, com até 6 mascotes livres."}</p>
                ) : selectedMascotObj ? (
                  <>
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Mascote escolhido</p>
                      <button type="button" disabled={pending} onClick={clearMascot} className="text-xs font-semibold text-[#FFCB05] hover:underline disabled:opacity-40">Trocar mascote</button>
                    </div>
                    <MascotTargetDetails mascot={selectedMascotObj} spritePreferences={spritePreferences} />
                  </>
                ) : (
                  <>
                    <div className="relative">
                      <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label="Buscar mascote por nome ou código"
                        placeholder="Buscar mascote por nome ou código…"
                        className="w-full rounded-xl border border-border bg-slate-900 py-2.5 pl-9 pr-9 text-sm text-slate-200 outline-none placeholder:text-slate-600 focus:border-[#FFCB05]"
                      />
                      {searching ? <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-500" />
                        : search && <button type="button" onClick={() => setSearch("")} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-500 hover:text-slate-200"><X size={14} /></button>}
                    </div>
                    {!search.trim() && <p className="text-[11px] text-slate-500">{isWeaknessPolicy ? "Mostrando os mascotes feridos ou em repouso, incluindo os do banco." : "Mostrando seus favoritos compatíveis. Busque para encontrar os mascotes do banco."}</p>}
                    {mascotOptions.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
                        {searching ? "Buscando…" : isWeaknessPolicy && !search.trim() ? "Nenhum mascote ferido ou em repouso." : "Nenhum mascote compatível encontrado."}
                      </p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-3">
                        {pagedMascotOptions.map((m) => {
                          const doses = isProtein ? (m.proteinDoses ?? 0) : 0;
                          const maxed = isProtein && doses >= PROTEIN_LIMIT;
                          const hasBoost = isExpBuff && (m.activeBuffTypes ?? []).includes("EXP_BOOST");
                          return (
                            <button key={m.id} type="button" disabled={maxed} onClick={() => pickMascot(m)}
                              className="flex items-center gap-2 rounded-xl border border-border bg-slate-900/60 p-2 text-left hover:border-[#FFCB05]/60 disabled:cursor-not-allowed disabled:opacity-40 sm:flex-col sm:text-center">
                              <MascotSprite mascot={m} spritePreferences={spritePreferences} className="h-14 w-14" />
                              <span className="min-w-0 flex-1 sm:w-full">
                                <span className="block truncate text-xs font-bold text-white">{m.isEquipped ? "★ " : m.isFavorite ? "☆ " : ""}{m.name}</span>
                                <span className="text-[10px] text-slate-400">Nv.{m.level} <MascotCode id={m.id} /></span>
                                {(doses > 0 || hasBoost) && <span className="block text-[10px] font-semibold text-amber-300">{doses > 0 ? `💊 ${doses}/${PROTEIN_LIMIT}${maxed ? " máximo" : ""}` : "⚡ EXP ativo"}</span>}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {mascotTotalPages > 1 && (
                      <div className="flex items-center justify-center gap-3 text-[11px]">
                        <button type="button" disabled={mascotSafePage <= 0} onClick={() => setMascotPage(mascotSafePage - 1)} className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-slate-300 disabled:opacity-40"><ChevronLeft size={12} /> Anterior</button>
                        <span className="text-slate-500">{mascotSafePage + 1} de {mascotTotalPages}</span>
                        <button type="button" disabled={mascotSafePage >= mascotTotalPages - 1} onClick={() => setMascotPage(mascotSafePage + 1)} className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-slate-300 disabled:opacity-40">Próxima <ChevronRight size={12} /></button>
                      </div>
                    )}
                  </>
                )}

                {isProtein && selectedMascot && selectedMascotDoses > 0 && (
                  <p className={`rounded-xl border px-3 py-2 text-xs ${proteinFull ? "border-red-500/30 bg-red-500/10 text-red-300" : "border-amber-500/30 bg-amber-500/10 text-amber-300"}`}>
                    💊 {selectedMascotDoses}/{PROTEIN_LIMIT} doses de Proteína Zika usadas neste mascote{proteinFull ? ": limite máximo atingido." : "."}
                  </p>
                )}
                {isExpBuff && selectedMascot && mascotHasExpBoost && (
                  <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">⚠️ Este mascote já tem uma <strong>Vitamina Elétrica</strong> ativa. Usar outra remove o buff atual e aplica um novo no lugar.</p>
                )}
                {isRainbowFeather && selectedMascot && (
                  <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">⚠️ Irreversível: volta à forma básica e ao nível 1, com nova personalidade e novos atributos.</p>
                )}
                {isRainbowFeather && selectedMascot && featherWarning && (
                  <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300">⚠️ {featherWarning}</p>
                )}
                {(blockReason || inlineError) && (
                  <p role="alert" className="rounded-xl border border-red-500/50 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200">🚫 {blockReason ?? inlineError}</p>
                )}
              </div>

              <footer className="flex gap-2 border-t border-border bg-slate-900/60 p-4">
                <button type="button" disabled={pending} onClick={closeUse} className="flex-1 rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40">Cancelar</button>
                <button
                  type="button"
                  disabled={pending || (!playerLevel && !(selectedMascotObj && isEligible(selectedMascotObj))) || (isProtein && proteinFull)}
                  onClick={handleUse}
                  className="flex-1 rounded-xl bg-[#FFCB05] px-4 py-2.5 text-sm font-black text-[#1A1A2E] hover:bg-[#FFD700] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {pending ? "Usando…" : "Usar item ✨"}
                </button>
              </footer>
            </div>
          </dialog>
        );
      })()}


      {waterResult && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="water-result-title"
        >
          <div className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-cyan-400/40 bg-gradient-to-b from-slate-900 to-slate-950 p-5 shadow-2xl shadow-cyan-950/50 sm:p-7">
            <button
              type="button"
              onClick={() => { setWaterResult(null); router.refresh(); }}
              className="absolute right-4 top-4 rounded-full border border-slate-700 bg-slate-900 p-2 text-slate-400 transition hover:border-slate-500 hover:text-white"
              aria-label="Fechar"
            >
              <X size={18} />
            </button>

            <div className="mb-5 flex items-center gap-3 pr-10">
              <img src={FRESH_WATER_IMAGE} alt="" aria-hidden className="h-14 w-14 shrink-0 object-contain drop-shadow-[0_0_12px_rgba(34,211,238,0.45)]" />
              <div>
                <div className="flex items-center gap-1.5 text-cyan-300">
                  <Sparkles size={14} />
                  <span className="text-[10px] font-black uppercase tracking-[0.2em]">Água Fresca usada</span>
                </div>
                <h3 id="water-result-title" className="text-xl font-black text-white">Nova personalidade!</h3>
                <p className="text-xs text-slate-400">{waterResult.mascotName} mudou de jeito. Nível e atributos continuam iguais.</p>
              </div>
            </div>

            <div className="grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
              <div className="rounded-2xl border border-slate-700 bg-slate-900/70 p-4 text-center">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Antes</p>
                <p className="mt-2 text-lg font-black text-slate-300">{PERSONALITY_LABEL[waterResult.from] ?? waterResult.from}</p>
              </div>
              <div className="flex items-center justify-center text-cyan-300">
                <ArrowRight className="rotate-90 sm:rotate-0" size={24} />
              </div>
              <div className="rounded-2xl border border-cyan-400/50 bg-cyan-500/10 p-4 text-center shadow-[0_0_24px_rgba(34,211,238,0.15)]">
                <p className="text-[10px] font-black uppercase tracking-widest text-cyan-300">Agora</p>
                <p className="mt-2 text-lg font-black text-white">{PERSONALITY_LABEL[waterResult.to] ?? waterResult.to}</p>
              </div>
            </div>

            {PERSONALITY_DESCRIPTION[waterResult.to] && (
              <p className="mt-4 rounded-xl border border-cyan-400/20 bg-slate-950/70 p-3 text-xs leading-relaxed text-slate-300">
                {PERSONALITY_DESCRIPTION[waterResult.to]}
              </p>
            )}

            <button
              type="button"
              onClick={() => { setWaterResult(null); router.refresh(); }}
              className="mt-5 w-full rounded-xl bg-[#FFCB05] px-4 py-3 text-sm font-black text-[#1A1A2E] transition hover:bg-[#FFD700]"
            >
              Beleza!
            </button>
          </div>
        </div>
      )}

      {featherComparison && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="feather-comparison-title"
        >
          <div className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-fuchsia-400/40 bg-gradient-to-b from-slate-900 to-slate-950 p-5 shadow-2xl shadow-fuchsia-950/50 sm:p-7">
            <button
              type="button"
              onClick={() => {
                setFeatherComparison(null);
                window.location.reload();
              }}
              className="absolute right-4 top-4 rounded-full border border-slate-700 bg-slate-900 p-2 text-slate-400 transition hover:border-slate-500 hover:text-white"
              aria-label="Fechar comparação"
            >
              <X size={18} />
            </button>

            <div className="mb-6 pr-12">
              <div className="mb-2 flex items-center gap-2 text-fuchsia-300">
                <Sparkles size={18} />
                <span className="text-[10px] font-black uppercase tracking-[0.2em]">Renascimento concluído</span>
              </div>
              <h3 id="feather-comparison-title" className="text-xl font-black text-white sm:text-2xl">
                Resultado da Pena Arco-Íris
              </h3>
              <p className="mt-1 text-xs text-slate-400">Confira exatamente o que mudou no mascote.</p>
            </div>

            <div className="grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
              {(["before", "after"] as const).map((side, index) => {
                const snapshot = featherComparison[side];
                const total = FEATHER_STATS.reduce((sum, [, key]) => sum + snapshot[key], 0);
                return (
                  <div key={side} className={`rounded-2xl border p-4 ${side === "after" ? "border-fuchsia-400/40 bg-fuchsia-500/10" : "border-slate-700 bg-slate-900/70"}`}>
                    <p className={`text-[10px] font-black uppercase tracking-widest ${side === "after" ? "text-fuchsia-300" : "text-slate-500"}`}>
                      {side === "before" ? "Antes" : "Depois"}
                    </p>
                    <p className="mt-2 text-lg font-bold text-white">{snapshot.name}</p>
                    {snapshot.name !== snapshot.pokemonName && <p className="text-[11px] text-slate-500">{snapshot.pokemonName}</p>}

                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-slate-950/70 p-3">
                        <p className="text-[9px] uppercase tracking-wide text-slate-500">Nível</p>
                        <p className="mt-1 text-lg font-black text-white">{snapshot.level}</p>
                      </div>
                      <div className="rounded-xl bg-slate-950/70 p-3">
                        <p className="text-[9px] uppercase tracking-wide text-slate-500">Personalidade</p>
                        <p className="mt-1 text-sm font-bold text-white">{PERSONALITY_LABEL[snapshot.personality] ?? snapshot.personality}</p>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2">
                      {FEATHER_STATS.map(([label, key]) => (
                        <div key={key} className="flex items-center justify-between rounded-lg bg-slate-950/50 px-3 py-2 text-xs">
                          <span className="text-slate-400">{label}</span>
                          <span className="font-black text-white">{snapshot[key]}</span>
                        </div>
                      ))}
                      <div className="flex items-center justify-between rounded-lg border border-[#FFCB05]/25 bg-[#FFCB05]/10 px-3 py-2 text-xs">
                        <span className="font-bold text-[#FFCB05]">Total de atributos</span>
                        <span className="font-black text-[#FFCB05]">{total}</span>
                      </div>
                    </div>
                  </div>
                );
              }).reduce<React.ReactNode[]>((cards, card, index) => {
                if (index > 0) cards.push(
                  <div key="arrow" className="flex items-center justify-center text-fuchsia-300">
                    <ArrowRight className="rotate-90 sm:rotate-0" size={24} />
                  </div>,
                );
                cards.push(card);
                return cards;
              }, [])}
            </div>

            <button
              type="button"
              onClick={() => {
                setFeatherComparison(null);
                window.location.reload();
              }}
              className="mt-6 w-full rounded-xl bg-[#FFCB05] px-4 py-3 text-sm font-black text-[#1A1A2E] transition hover:bg-[#FFD700]"
            >
              Ver mascote atualizado
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
