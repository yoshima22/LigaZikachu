"use client";

import { mascotThumb } from "@/lib/pve-challenge/sprite";
import { useSeasonFilter } from "@/components/season-filter";
import { SeasonTag } from "@/components/season-tag";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Coins, Crown, Handshake, Info, Search } from "lucide-react";
import Link from "next/link";
import { createListing, createAuctionListing } from "../actions";
import { getPokemonName, shortMascotCode } from "@/lib/mascot-data";
import { CONSUMABLE_SHOP_ITEM_TYPES, getShopItemEmoji } from "@/lib/shop-config";
import { Gavel } from "lucide-react";
import type { BazarItemCategory, BazarListingType } from "@prisma/client";
import type { ProposalOfferItem } from "../actions";

interface InventoryItem {
  inventoryId: string;
  shopItemId: string;
  type: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  rarity: string;
  shopPrice: number;
  quantity: number;
  equipped: boolean;
}

interface InventoryData {
  mascots: Array<{
    id: string; season: number; pokemonId: number; isShiny: boolean; nickname: string | null; level: number;
    personality: string; isEquipped: boolean; bazarListed: boolean;
    arenaState: string;
    statForce: number; statAgility: number; statCharisma: number;
    statInstinct: number; statVitality: number; battleWins: number;
  }>;
  eggs: Array<{ id: string; type: string; hatchRarityBonusPct?: number; season: number; origin?: string | null }>;
  foods: Array<{ type: string; quantity: number }>;
  inventoryItems: InventoryItem[];
  boundCount?: number;
  listingFee: number;
  balance: number;
  premiumFee: number;
  premiumActiveCount: number;
  premiumSlots: number;
  hasActivePremium: boolean;
}

// Tipos que podem ser listados no Bazar (excluindo cosméticos únicos de perfil que não são trocáveis)
const TRADEABLE_TYPES = new Set<string>(CONSUMABLE_SHOP_ITEM_TYPES);

const EGG_LABELS: Record<string, string> = {
  COMMON:"Ovo Comum",RARE:"Ovo Raro",SPECIAL:"Ovo Especial",EVENT:"Ovo de Evento",LAB:"Ovo de Laboratório",CELESTIAL:"Ovo Celestial",
  EGG_GEN1:"Ovo Gen 1",EGG_GEN2:"Ovo Gen 2",EGG_GEN3:"Ovo Gen 3",EGG_GEN4:"Ovo Gen 4",
  EGG_GEN5:"Ovo Gen 5",EGG_GEN6:"Ovo Gen 6",EGG_GEN7:"Ovo Gen 7",EGG_GEN8:"Ovo Gen 8",EGG_GEN9:"Ovo Gen 9",EGG_GEN6PLUS:"Ovo Gen 6+",
};
export default function CriarAnuncioPage() { return <CreateListingForm />; }

function CreateListingForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [category, setCategory] = useState<BazarItemCategory | "">("");
  const [listingType, setListingType] = useState<BazarListingType | "DIRECT_NEGOTIATION">("SALE");
  const [priceCoins, setPriceCoins] = useState("");
  const [priceLigaCash, setPriceLigaCash] = useState("");
  const [listingFeeCurrency, setListingFeeCurrency] = useState<"ZC" | "LC">("ZC");
  const [loanEnabled, setLoanEnabled] = useState(false);
  const [loanAmountCoins, setLoanAmountCoins] = useState("");
  const [loanInterestPct, setLoanInterestPct] = useState("0");
  const [wantedDesc, setWantedDesc] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState<7 | 14 | 30>(7);
  const [auctionDuration, setAuctionDuration] = useState<"12h" | "1d">("1d");
  const [auctionCurrency, setAuctionCurrency] = useState<"ZC" | "LC">("ZC");
  const [minBid, setMinBid] = useState("");
  const [selectedMascotId, setSelectedMascotId] = useState("");
  const [selectedItem, setSelectedItem] = useState<{ type: string; shopItemId?: string; displayName: string; imageUrl?: string; maxQty: number; eggBonusPct?: number; eggSeason?: number } | null>(null);
  const [itemQuantity, setItemQuantity] = useState(1);
  const [inventory, setInventory] = useState<InventoryData | null>(null);
  const [loadingInventory, setLoadingInventory] = useState(false);
  const [mascotSearch, setMascotSearch] = useState("");
  const [mascotPage, setMascotPage] = useState(0);
  const [itemSearch, setItemSearch] = useState("");
  const [premium, setPremium] = useState(false);
  const [auctionBundle, setAuctionBundle] = useState<ProposalOfferItem[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadInventory = async (force = false) => {
    if (inventory && !force) return;
    setLoadingInventory(true);
    try {
      const res = await fetch("/api/bazar/inventory", { cache: "no-store" });
      if (res.ok) setInventory(await res.json());
      else toast.error("Não foi possível carregar o seu inventário agora. Recarregue a página e tente de novo.");
    } catch { toast.error("Falha de conexão ao carregar o seu inventário. Recarregue a página e tente de novo."); }
    setLoadingInventory(false);
  };

  const isAuction = listingType === ("AUCTION" as BazarListingType);
  const isDirectNegotiation = listingType === "DIRECT_NEGOTIATION";

  const handleSubmit = () => {
    setSubmitError(null);
    startTransition(async () => {
      try {
        if (isDirectNegotiation) {
          const r = await createListing({
            category: "ITEM",
            listingType: "TRADE",
            durationDays: duration,
            wantedDesc: wantedDesc || undefined,
            description: description || undefined,
            directNegotiation: true,
            listingFeeCurrency,
          });
          if (r.error) { setSubmitError(r.error); toast.error(r.error); return; }
        } else if (isAuction) {
          const selectedMascot = inventory?.mascots.find((m) => m.id === selectedMascotId);
          const fallbackSingle: ProposalOfferItem[] = selectedMascot ? [{
            type: "MASCOT", quantity: 1, displayName: selectedMascot.nickname ?? getPokemonName(selectedMascot.pokemonId),
            mascotId: selectedMascot.id, pokemonId: selectedMascot.pokemonId, level: selectedMascot.level,
            personality: selectedMascot.personality, statForce: selectedMascot.statForce, statAgility: selectedMascot.statAgility,
            statCharisma: selectedMascot.statCharisma, statInstinct: selectedMascot.statInstinct, statVitality: selectedMascot.statVitality,
          }] : selectedItem ? [{ type: selectedItem.type, quantity: itemQuantity, displayName: selectedItem.displayName, shopItemId: selectedItem.shopItemId, eggBonusPct: selectedItem.eggBonusPct, eggSeason: selectedItem.eggSeason }] : [];
          const r = await createAuctionListing({
            category: "ITEM",
            minBidCoins: parseInt(minBid) || 0,
            auctionDuration,
            currency: auctionCurrency,
            description: description || undefined,
            mascotId: category === "MASCOT" ? selectedMascotId : undefined,
            itemType: category === "ITEM" ? selectedItem?.type : undefined,
            shopItemId: category === "ITEM" ? selectedItem?.shopItemId : undefined,
            imageUrl: category === "ITEM" ? selectedItem?.imageUrl : undefined,
            eggBonusPct: category === "ITEM" ? selectedItem?.eggBonusPct : undefined,
            eggSeason: category === "ITEM" ? selectedItem?.eggSeason : undefined,
            quantity: category === "ITEM" ? itemQuantity : undefined,
            displayName: category === "ITEM" ? selectedItem?.displayName : undefined,
            premium,
            bundleItems: auctionBundle.length > 0 ? auctionBundle : fallbackSingle,
          });
          if (r.error) { setSubmitError(r.error); toast.error(r.error); return; }
        } else {
          const r = await createListing({
            category: category as BazarItemCategory,
            listingType: listingType as BazarListingType,
            priceCoins: listingType !== "TRADE" && priceCoins ? parseInt(priceCoins) : undefined,
            priceLigaCash: listingType !== "TRADE" && priceLigaCash ? parseInt(priceLigaCash) : undefined,
            listingFeeCurrency,
            loanEnabled,
            loanAmountCoins: loanEnabled ? parseInt(loanAmountCoins || priceCoins) : undefined,
            loanInterestPct: loanEnabled ? parseInt(loanInterestPct || "0") : undefined,
            wantedDesc: wantedDesc || undefined,
            description: description || undefined,
            durationDays: duration,
            mascotId: category === "MASCOT" ? selectedMascotId : undefined,
            itemType: category === "ITEM" ? selectedItem?.type : undefined,
            shopItemId: category === "ITEM" ? selectedItem?.shopItemId : undefined,
            imageUrl: category === "ITEM" ? selectedItem?.imageUrl : undefined,
            eggBonusPct: category === "ITEM" ? selectedItem?.eggBonusPct : undefined,
            eggSeason: category === "ITEM" ? selectedItem?.eggSeason : undefined,
            quantity: category === "ITEM" ? itemQuantity : undefined,
            displayName: category === "ITEM" ? selectedItem?.displayName : undefined,
            premium,
          });
          if (r.error) { setSubmitError(r.error); toast.error(r.error); return; }
        }
        toast.success("Anúncio criado com sucesso!");
        router.push("/bazar/meu-bazar");
      } catch (err) {
        const message = err instanceof Error ? err.message : "Erro inesperado ao criar anúncio.";
        setSubmitError(message);
        toast.error(message);
      }
    });
  };

  const canProceed = () => {
    if (isDirectNegotiation) return true;
    if (!category) return false;
    if (isAuction) return auctionBundle.length > 0 && !!minBid && parseInt(minBid) >= 1;
    if (category === "MASCOT" && !selectedMascotId) return false;
    if (category === "ITEM" && (!selectedItem || itemQuantity < 1)) return false;
    if (listingType !== "TRADE" && (!priceCoins || parseInt(priceCoins) < 1) && (!priceLigaCash || parseInt(priceLigaCash) < 1)) return false;
    if (loanEnabled && parseInt(loanAmountCoins || priceCoins) < 1) return false;
    return true;
  };

  // Agrupa ovos por tipo + bônus de raridade, para que o jogador escolha
  // EXATAMENTE qual ovo anunciar (com chance aumentada ou sem nada).
  const eggGroups: Array<{ type: string; bonus: number; season: number; count: number }> = inventory
    ? Object.values(
        inventory.eggs.reduce<Record<string, { type: string; bonus: number; season: number; count: number }>>((acc, e) => {
          const bonus = e.hatchRarityBonusPct ?? 0;
          const key = `${e.type}|${bonus}|${e.season}`;
          if (!acc[key]) acc[key] = { type: e.type, bonus, season: e.season, count: 0 };
          acc[key].count += 1;
          return acc;
        }, {})
      ).sort((a, b) => a.type.localeCompare(b.type) || b.bonus - a.bonus || a.season - b.season)
    : [];

  // Itens do inventário que são negociáveis
  const [seasonMascots, seasonSelect] = useSeasonFilter(inventory?.mascots ?? [], { onChange: () => setMascotPage(0), className: "w-full rounded-lg border border-border bg-slate-900 px-3 py-2 text-sm text-slate-200 outline-none" });
  const tradeableInventory = (inventory?.inventoryItems ?? []).filter(i => TRADEABLE_TYPES.has(i.type));

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/bazar" className="rounded-lg border border-border p-2 text-slate-400 hover:text-slate-200">
          <ArrowLeft size={16}/>
        </Link>
        <div>
          <h1 className="font-pixel text-base text-[#FFCB05]">Novo Anúncio</h1>
          <p className="text-xs text-slate-500">Anuncie mascotes ou itens para vender ou trocar.</p>
        </div>
      </div>

      {/* Limite de anúncios */}
      <div className="flex items-center gap-2 rounded-xl border border-[#FFCB05]/20 bg-[#FFCB05]/5 px-3 py-2 text-[11px] text-slate-400">
        <Info size={12} className="shrink-0 text-[#FFCB05]"/>
        <span>Limite: <strong className="text-[#FFCB05]">8 anúncios ativos</strong> simultâneos por jogador.</span>
      </div>

      <div className="rounded-2xl border border-border bg-slate-950/60 p-5 space-y-6">

        {/* Categoria */}
        <div className="space-y-2">
          <label className="text-sm font-semibold text-slate-200">O que você quer anunciar?</label>
          <div className="grid grid-cols-2 gap-2">
            {([
              { value: "MASCOT", emoji: "🐾", label: "Mascote", desc: "Um Pokémon do seu plantel" },
              { value: "ITEM",   emoji: "📦", label: "Item",    desc: "Ovos, buffs, tickets, comida..." },
            ] as const).map(opt => (
              <button key={opt.value} type="button"
                onClick={() => { setCategory(opt.value); setSelectedItem(null); loadInventory(); }}
                className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                  category === opt.value ? "border-[#FFCB05]/50 bg-[#FFCB05]/10 text-white" : "border-border text-slate-400 hover:border-slate-600"
                }`}>
                <span className="text-2xl">{opt.emoji}</span>
                <div>
                  <p className="text-sm font-semibold">{opt.label}</p>
                  <p className="text-[10px] text-slate-500">{opt.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Tipo de anúncio */}
        {category && (
          <div className="space-y-2">
            <label className="text-sm font-semibold text-slate-200">Tipo de anúncio</label>
            <div className="grid grid-cols-2 gap-2">
              {([
                { value: "SALE",         label: "Venda",       color: "green" },
                { value: "TRADE",        label: "Troca",       color: "blue" },
                { value: "SALE_OR_TRADE",label: "Venda/Troca", color: "purple" },
                { value: "AUCTION",      label: "🔨 Leilão",   color: "amber" },
                { value: "DIRECT_NEGOTIATION", label: "🤝 Negociação direta", color: "cyan" },
              ] as const).map(t => (
                <button key={t.value} type="button" onClick={() => setListingType(t.value as BazarListingType | "DIRECT_NEGOTIATION")}
                  className={`rounded-xl border py-2 text-xs font-semibold transition-colors ${
                    listingType === t.value
                      ? t.color === "green"  ? "border-green-500/50 bg-green-500/10 text-green-400"
                      : t.color === "blue"   ? "border-blue-500/50 bg-blue-500/10 text-blue-400"
                      : t.color === "purple" ? "border-purple-500/50 bg-purple-500/10 text-purple-400"
                      : t.color === "amber" ? "border-amber-500/50 bg-amber-500/10 text-amber-400"
                      : "border-cyan-500/50 bg-cyan-500/10 text-cyan-300"
                      : "border-border text-slate-500"
                  }`}>
                  {t.label}
                </button>
              ))}
            </div>
            {isAuction && (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-300/80 space-y-0.5">
                <p className="flex items-center gap-1"><Gavel size={11}/> <strong>Leilão:</strong> o item vai para quem der o maior lance ao encerrar.</p>
                <p>• Leilões com lances não podem ser cancelados.</p>
                <p>• Lance nos últimos 5 min estende o prazo em 30 min.</p>
                <p>• Lance superado? Os ZC são devolvidos automaticamente.</p>
              </div>
            )}
            {isDirectNegotiation && (
              <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 px-3 py-3 text-[11px] leading-relaxed text-cyan-100/80">
                <p className="flex items-center gap-1 font-bold text-cyan-200"><Handshake size={12}/> Mesa de negociação por 10 ZC</p>
                <p className="mt-1">Outro jogador pede para entrar. Depois de aceito, os dois montam ofertas reservadas com mascotes, quantidades de itens e ZC; ambos confirmam e somente o anunciante conclui.</p>
              </div>
            )}
          </div>
        )}

        {/* Seleção de mascote — busca, paginação e stats base */}
        {!isDirectNegotiation && category === "MASCOT" && (
          <div className="space-y-2">
            <label className="text-sm font-semibold text-slate-200">Escolha o mascote</label>
            {loadingInventory ? <p className="text-xs text-slate-500">Carregando…</p>
             : !inventory ? <button onClick={() => loadInventory()} className="text-xs text-[#FFCB05] underline">Carregar meus mascotes</button>
             : (() => {
                 const available = seasonMascots.filter(m => !m.bazarListed && !m.isEquipped && m.arenaState === "FREE");
                 if (available.length === 0) {
                   return <p className="text-xs text-slate-500">Nenhum mascote disponível (desequipe, remova da Arena e de expedições primeiro).</p>;
                 }
                 const q = mascotSearch.trim().toLowerCase();
                 const filtered = q
                   ? available.filter(m =>
                       (m.nickname ?? "").toLowerCase().includes(q) ||
                       getPokemonName(m.pokemonId).toLowerCase().includes(q) ||
                       String(m.pokemonId).includes(q) ||
                       shortMascotCode(m.id).toLowerCase().includes(q))
                   : available;
                 const PER_PAGE = 8;
                 const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
                 const page = Math.min(mascotPage, totalPages - 1);
                 const paged = filtered.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
                 return (
                   <div className="space-y-2">
                     {seasonSelect}
                     {/* Busca */}
                     <div className="relative">
                       <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                       <input
                         value={mascotSearch}
                         onChange={e => { setMascotSearch(e.target.value); setMascotPage(0); }}
                         placeholder="Buscar por nome, apelido ou #dex…"
                         className="w-full rounded-lg border border-border bg-slate-900 py-2 pl-9 pr-3 text-sm text-slate-200 outline-none focus:border-[#FFCB05]/50"
                       />
                     </div>

                     {filtered.length === 0 ? (
                       <p className="text-xs text-slate-500 py-2">Nenhum mascote encontrado para “{mascotSearch}”.</p>
                     ) : (
                       <div className="grid gap-2 sm:grid-cols-2">
                         {paged.map(m => (
                           <button key={m.id} type="button" onClick={() => {
                             if (!isAuction) { setSelectedMascotId(m.id); return; }
                             setAuctionBundle((current) => current.some((item) => item.mascotId === m.id)
                               ? current.filter((item) => item.mascotId !== m.id)
                               : [...current, { type: "MASCOT", quantity: 1, displayName: m.nickname ?? getPokemonName(m.pokemonId), mascotId: m.id, pokemonId: m.pokemonId, level: m.level, personality: m.personality, statForce: m.statForce, statAgility: m.statAgility, statCharisma: m.statCharisma, statInstinct: m.statInstinct, statVitality: m.statVitality }]);
                           }}
                             className={`flex flex-col rounded-xl border p-2.5 text-left transition-colors ${
                               (isAuction ? auctionBundle.some((item) => item.mascotId === m.id) : selectedMascotId === m.id) ? "border-[#FFCB05]/50 bg-[#FFCB05]/10" : "border-border hover:border-slate-600"
                             }`}>
                             <div className="flex items-center gap-3">
                               {/* eslint-disable-next-line @next/next/no-img-element */}
                               <img loading="lazy" decoding="async" src={mascotThumb(m)} alt="" width={40} height={40} className="object-contain shrink-0" style={{ imageRendering: "pixelated" }} />
                               <div className="min-w-0">
                                 <p className="text-sm font-semibold text-white truncate">
                                   {m.nickname ?? getPokemonName(m.pokemonId)}
                                   <span className="ml-1.5 font-mono text-[9px] text-[#FFCB05]">#{shortMascotCode(m.id)}</span>
                                 </p>
                                 <p className="text-[10px] text-slate-500">Nv.{m.level} · #{m.pokemonId} · {m.battleWins}V</p>
                               </div>
                             </div>
                             {/* Stats base — mesmo estilo da Arena */}
                             <div className="mt-2 grid grid-cols-5 gap-0.5 text-center text-[9px]">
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
                           </button>
                         ))}
                       </div>
                     )}

                     {/* Paginação */}
                     {totalPages > 1 && (
                       <div className="flex items-center justify-center gap-2 text-xs">
                         <button type="button" onClick={() => setMascotPage(p => Math.max(0, p - 1))} disabled={page === 0}
                           className="rounded-lg border border-border px-3 py-1 text-slate-400 disabled:opacity-40 hover:text-slate-200">Anterior</button>
                         <span className="text-slate-500">{page + 1}/{totalPages} · {filtered.length} mascote{filtered.length !== 1 ? "s" : ""}</span>
                         <button type="button" onClick={() => setMascotPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
                           className="rounded-lg border border-border px-3 py-1 text-slate-400 disabled:opacity-40 hover:text-slate-200">Próxima</button>
                       </div>
                     )}
                   </div>
                 );
               })()}
          </div>
        )}

        {/* Seleção de item — tudo do inventário com dados do shop */}
        {!isDirectNegotiation && category === "ITEM" && (
          <div className="space-y-3">
            <label className="text-sm font-semibold text-slate-200">Escolha o item</label>
            {(inventory?.boundCount ?? 0) > 0 && (
              <p className="flex items-start gap-2 rounded-lg border border-cyan-400/30 bg-cyan-400/5 px-3 py-2 text-[11px] leading-snug text-cyan-100">
                <span aria-hidden>🔒</span>
                <span>Você tem <strong>{inventory!.boundCount}</strong> unidade(s) <strong>vinculada(s) à conta</strong> (compradas no Rebote do Miauvadão). Elas não aparecem nesta lista porque não podem ser anunciadas nem trocadas.</span>
              </p>
            )}
            {!inventory ? (
              <button onClick={() => loadInventory()} className="text-xs text-[#FFCB05] underline">Carregar meus itens</button>
            ) : (() => {
              const q = itemSearch.trim().toLowerCase();
              const match = (s: string) => !q || s.toLowerCase().includes(q);
              const fItems = tradeableInventory.filter(i => match(i.name) || match(i.description ?? ""));
              const fEggs = eggGroups.filter(g => match(EGG_LABELS[g.type] ?? g.type));
              const fFoods = inventory.foods.filter(f => f.quantity > 0 && match(f.type === "FOOD" ? "Comida de Mascote" : "Doce de Mascote"));
              return (
              <div className="space-y-3">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input value={itemSearch} onChange={e => setItemSearch(e.target.value)}
                    placeholder="Buscar item, ovo ou comida…"
                    className="w-full rounded-lg border border-border bg-slate-900 py-2 pl-9 pr-3 text-sm text-slate-200 outline-none focus:border-[#FFCB05]/50" />
                </div>
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">

                {/* Itens do inventário (buffs, tickets, etc.) — dados diretos do shop */}
                {fItems.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-slate-500 uppercase tracking-wide sticky top-0 bg-slate-950/80 py-0.5">Itens do Inventário</p>
                    {fItems.map(item => {
                      const isSel = selectedItem?.shopItemId === item.shopItemId;
                      return (
                        <button key={item.shopItemId} type="button"
                          onClick={() => { setSelectedItem({ type: item.type, shopItemId: item.shopItemId, displayName: item.name, imageUrl: item.imageUrl ?? undefined, maxQty: item.quantity }); setItemQuantity(1); }}
                          className={`w-full flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                            isSel ? "border-[#FFCB05]/50 bg-[#FFCB05]/10" : "border-border hover:border-slate-600"
                          }`}>
                          {item.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img loading="lazy" decoding="async" src={item.imageUrl} alt="" className="h-9 w-9 object-contain shrink-0" />
                          ) : (
                            <span className="text-xl shrink-0">{getShopItemEmoji(item.type)}</span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white truncate">{item.name}</p>
                            {item.description && (
                              <p className="text-[10px] text-slate-500 line-clamp-1">{item.description}</p>
                            )}
                            <p className="text-[10px] text-slate-500 mt-0.5">{item.quantity} disponíveis · Preço shop: {item.shopPrice} ZC</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Ovos */}
                {fEggs.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-slate-500 uppercase tracking-wide sticky top-0 bg-slate-950/80 py-0.5">Ovos</p>
                    {fEggs.map(({ type, bonus, season, count }) => {
                      const baseLabel = EGG_LABELS[type] ?? type;
                      const label = `${baseLabel} T${season}${bonus > 0 ? ` ★+${bonus}% raridade` : ""}`;
                      const isSel = selectedItem?.type === type && !selectedItem?.shopItemId && (selectedItem?.eggBonusPct ?? 0) === bonus && selectedItem?.eggSeason === season;
                      return (
                        <button key={`${type}|${bonus}|${season}`} type="button"
                          onClick={() => { setSelectedItem({ type, displayName: label, maxQty: count, eggBonusPct: bonus, eggSeason: season }); setItemQuantity(1); }}
                          className={`w-full flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                            isSel ? "border-[#FFCB05]/50 bg-[#FFCB05]/10 text-white" : "border-border text-slate-400 hover:border-slate-600"
                          }`}>
                          <span className="text-lg">🥚</span>
                          <span className="text-sm">{baseLabel}</span>
                          <SeasonTag season={season} />
                          {bonus > 0 && (
                            <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black text-amber-300">★ +{bonus}% raridade</span>
                          )}
                          <span className="ml-auto text-[10px] text-slate-500">{count} disponíveis</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Comida / Doces */}
                {fFoods.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-slate-500 uppercase tracking-wide sticky top-0 bg-slate-950/80 py-0.5">Comida</p>
                    {fFoods.map(food => {
                      const label = food.type === "FOOD" ? "Comida de Mascote" : "Doce de Mascote";
                      const isSel = selectedItem?.type === food.type && !selectedItem?.shopItemId;
                      return (
                        <button key={food.type} type="button"
                          onClick={() => { setSelectedItem({ type: food.type, displayName: label, maxQty: food.quantity }); setItemQuantity(1); }}
                          className={`w-full flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                            isSel ? "border-[#FFCB05]/50 bg-[#FFCB05]/10 text-white" : "border-border text-slate-400 hover:border-slate-600"
                          }`}>
                          <span className="text-lg">{food.type === "FOOD" ? "🍖" : "🍬"}</span>
                          <span className="text-sm">{label}</span>
                          <span className="ml-auto text-[10px] text-slate-500">{food.quantity} disponíveis</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {fItems.length === 0 && fEggs.length === 0 && fFoods.length === 0 && (
                  <p className="text-center text-xs text-slate-500 py-4">
                    {q ? `Nenhum item encontrado para “${itemSearch}”.` : "Nenhum item disponível para anunciar."}
                  </p>
                )}
                </div>
              </div>
              );
            })()}

            {selectedItem && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs text-slate-400 shrink-0">
                  Quantidade{selectedItem.maxQty > 1 ? ` (máx. ${selectedItem.maxQty})` : ""}:
                </label>
                <input type="number" min={1} max={selectedItem.maxQty ?? 99} inputMode="numeric" pattern="[0-9]*"
                  value={itemQuantity}
                  onChange={e => {
                    const v = parseInt(e.target.value.replace(/\D/g, "")) || 1;
                    setItemQuantity(Math.min(v, selectedItem.maxQty ?? 99));
                  }}
                  className="w-20 rounded-lg border border-border bg-slate-900 px-2 py-1 text-xs text-slate-200 text-center outline-none" />
                {isAuction && (
                  <button type="button" onClick={() => {
                    const key = selectedItem.shopItemId ?? `${selectedItem.type}#${selectedItem.eggBonusPct ?? 0}#${selectedItem.eggSeason ?? 0}`;
                    setAuctionBundle((current) => {
                      const without = current.filter((item) => (item.shopItemId ?? `${item.type}#${item.eggBonusPct ?? 0}#${item.eggSeason ?? 0}`) !== key);
                      return [...without, { type: selectedItem.type, quantity: itemQuantity, displayName: selectedItem.displayName, shopItemId: selectedItem.shopItemId, eggBonusPct: selectedItem.eggBonusPct, eggSeason: selectedItem.eggSeason }];
                    });
                    setSelectedItem(null);
                    setItemQuantity(1);
                  }} className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/20">
                    Adicionar ao pacote
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {isAuction && auctionBundle.length > 0 && (
          <div className="space-y-2 rounded-xl border border-amber-400/30 bg-amber-400/5 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-black uppercase tracking-wide text-amber-300">Pacote do leilão · {auctionBundle.length} tipos</p>
              <p className="text-[10px] text-slate-500">Alterne entre Mascote e Item para continuar adicionando</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {auctionBundle.map((item) => {
                const key = item.mascotId ?? item.shopItemId ?? `${item.type}#${item.eggBonusPct ?? 0}#${item.eggSeason ?? 0}`;
                return <button key={key} type="button" onClick={() => setAuctionBundle((current) => current.filter((entry) => (entry.mascotId ?? entry.shopItemId ?? `${entry.type}#${entry.eggBonusPct ?? 0}#${entry.eggSeason ?? 0}`) !== key))}
                  className="rounded-full border border-amber-300/30 bg-slate-950 px-3 py-1 text-[11px] text-slate-200 hover:border-red-400/50 hover:text-red-300"
                  title="Remover do pacote">
                  {item.mascotId ? "🐾" : "📦"} {item.quantity > 1 ? `${item.quantity}× ` : ""}{item.displayName} ×
                </button>;
              })}
            </div>
          </div>
        )}

        {/* Campos específicos de leilão */}
        {category && !isDirectNegotiation && isAuction && (
          <>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-200">Moeda do leilão</label>
              <div className="flex gap-2">
                {(["ZC", "LC"] as const).map(c => (
                  <button key={c} type="button" onClick={() => setAuctionCurrency(c)}
                    className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                      auctionCurrency === c
                        ? (c === "LC" ? "border-cyan-400/50 bg-cyan-400/10 text-cyan-300" : "border-amber-500/50 bg-amber-500/10 text-amber-400")
                        : "border-border text-slate-500"
                    }`}>
                    {c === "ZC" ? "ZikaCoins (ZC)" : "LigaCash (LC)"}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-500">Todos os lances usam a mesma moeda; ela não muda depois do primeiro lance.</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                <Gavel size={14}/> Lance mínimo ({auctionCurrency === "LC" ? "LigaCash" : "ZikaCoins"})
              </label>
              <input type="number" min={1} inputMode="numeric" pattern="[0-9]*"
                value={minBid} onChange={e => setMinBid(e.target.value.replace(/\D/g, ""))}
                placeholder={auctionCurrency === "LC" ? "Ex: 50" : "Ex: 500"}
                className="w-full rounded-xl border border-amber-500/30 bg-slate-900 px-3 py-2 text-sm text-slate-200 outline-none focus:border-amber-400/60" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-200">Duração do leilão</label>
              <div className="flex gap-2">
                {(["12h", "1d"] as const).map(d => (
                  <button key={d} type="button" onClick={() => setAuctionDuration(d)}
                    className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                      auctionDuration === d ? "border-amber-500/50 bg-amber-500/10 text-amber-400" : "border-border text-slate-500"
                    }`}>
                    {d === "12h" ? "12 horas" : "1 dia"}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Preço (apenas anúncios normais) */}
        {category && !isDirectNegotiation && !isAuction && listingType !== "TRADE" && (
          <div className="space-y-3">
            <label className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <Coins size={14}/> Formas de pagamento aceitas
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-[11px] text-slate-400">Preço em ZC (opcional)
                <input type="number" min={1} inputMode="numeric" value={priceCoins} onChange={e => setPriceCoins(e.target.value.replace(/\D/g, ""))} placeholder="Ex: 2500" className="mt-1 w-full rounded-xl border border-border bg-slate-900 px-3 py-2 text-sm text-slate-200 outline-none" />
              </label>
              <label className="text-[11px] text-slate-400">Preço em LC (opcional)
                <input type="number" min={1} inputMode="numeric" value={priceLigaCash} onChange={e => setPriceLigaCash(e.target.value.replace(/\D/g, ""))} placeholder="Ex: 250" className="mt-1 w-full rounded-xl border border-cyan-500/30 bg-slate-900 px-3 py-2 text-sm text-cyan-200 outline-none" />
              </label>
            </div>
            <div className="flex items-center justify-between gap-3 text-[10px] text-slate-500">
              <span>O comprador escolhe uma das moedas; não há conversão automática.</span>
              {priceCoins && <button type="button" onClick={() => setPriceLigaCash(String(Math.max(1, Math.round(parseInt(priceCoins) / 10))))} className="shrink-0 text-cyan-300 hover:text-cyan-200">Sugerir LC (10 ZC ≈ 1 LC)</button>}
            </div>
          </div>
        )}

        {category && !isDirectNegotiation && !isAuction && (
          <div className="space-y-3 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-4">
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" checked={loanEnabled} onChange={(event) => setLoanEnabled(event.target.checked)} className="mt-0.5 h-4 w-4 accent-cyan-400" />
              <span>
                <strong className="block text-sm text-cyan-100">Aceitar proposta de empréstimo</strong>
                <span className="text-[10px] leading-relaxed text-slate-400">O comprador recebe o anúncio agora e fica devendo o valor financiado. O sistema registra parcelas, mas não cobra automaticamente.</span>
              </span>
            </label>
            {loanEnabled && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-[11px] text-slate-300">
                  Valor financiado
                  <input type="number" min={1} value={loanAmountCoins} onChange={(event) => setLoanAmountCoins(event.target.value.replace(/\D/g, ""))} placeholder={priceCoins || "Ex: 2500"} className="mt-1 w-full rounded-lg border border-cyan-500/25 bg-slate-950 px-3 py-2 text-sm text-white outline-none" />
                </label>
                <label className="text-[11px] text-slate-300">
                  Juros totais (%)
                  <input type="number" min={0} max={100} value={loanInterestPct} onChange={(event) => setLoanInterestPct(event.target.value.replace(/\D/g, "").slice(0, 3))} className="mt-1 w-full rounded-lg border border-cyan-500/25 bg-slate-950 px-3 py-2 text-sm text-white outline-none" />
                </label>
                <p className="sm:col-span-2 text-[10px] text-cyan-200/70">
                  Total prometido: {Math.ceil((parseInt(loanAmountCoins || priceCoins) || 0) * (100 + (parseInt(loanInterestPct) || 0)) / 100).toLocaleString("pt-BR")} ZC. Contrato de boa-fé, sem cobrança ou punição automática.
                </p>
              </div>
            )}
          </div>
        )}

        {category && !isDirectNegotiation && inventory && (
          <div className={`rounded-2xl border p-4 transition-all ${premium ? "border-amber-300/70 bg-gradient-to-br from-amber-400/15 via-yellow-500/5 to-purple-500/10 shadow-[0_0_28px_rgba(250,204,21,0.12)]" : "border-amber-500/25 bg-amber-500/5"}`}>
            <label className={`flex items-start gap-3 ${(inventory.hasActivePremium || inventory.premiumActiveCount >= inventory.premiumSlots) ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
              <input
                type="checkbox"
                checked={premium}
                disabled={inventory.hasActivePremium || inventory.premiumActiveCount >= inventory.premiumSlots}
                onChange={(event) => setPremium(event.target.checked)}
                className="mt-1 h-4 w-4 accent-amber-400"
              />
              <Crown size={20} className="mt-0.5 shrink-0 text-amber-300" />
              <span className="min-w-0">
                <strong className="block text-sm text-amber-100">Vitrine premium do Miauvadão</strong>
                <span className="mt-1 block text-[11px] leading-relaxed text-slate-400">
                  Por <strong className="text-amber-300">{inventory.premiumFee} ZC</strong>, a oferta ganha destaque por 6 horas e pode ser anunciada pelo Professor Enguiça a cada janela global de 30–55 minutos. Depois disso, ela continua como anúncio normal pelo prazo escolhido.
                </span>
                <span className="mt-2 block text-[10px] font-semibold text-amber-300/80">
                  {inventory.premiumActiveCount}/{inventory.premiumSlots} vitrines ocupadas · máximo de 1 por jogador
                </span>
                {inventory.hasActivePremium && <span className="mt-1 block text-[10px] text-red-300">Você já possui uma vitrine premium ativa.</span>}
                {!inventory.hasActivePremium && inventory.premiumActiveCount >= inventory.premiumSlots && <span className="mt-1 block text-[10px] text-red-300">As vitrines estão lotadas no momento.</span>}
              </span>
            </label>
          </div>
        )}

        {/* O que quer em troca */}
        {category && !isAuction && listingType !== "SALE" && (
          <div className="space-y-2">
            <label className="text-sm font-semibold text-slate-200">O que você quer em troca?</label>
            <textarea value={wantedDesc} onChange={e => setWantedDesc(e.target.value)}
              placeholder="Ex: Procuro Charizard, Squirtle ou Ovo Especial…" rows={2}
              className="w-full rounded-xl border border-border bg-slate-900 px-3 py-2 text-xs text-slate-200 outline-none focus:border-[#FFCB05]/60 resize-none placeholder:text-slate-600" />
          </div>
        )}

        {/* Descrição */}
        {category && (
          <div className="space-y-2">
            <label className="text-sm font-semibold text-slate-200">Descrição (opcional)</label>
            <textarea value={description} onChange={e => setDescription(e.target.value)}
              placeholder="Adicione detalhes sobre o item…" rows={2}
              className="w-full rounded-xl border border-border bg-slate-900 px-3 py-2 text-xs text-slate-200 outline-none focus:border-[#FFCB05]/60 resize-none placeholder:text-slate-600" />
          </div>
        )}

        {/* Duração (apenas anúncios normais) */}
        {category && !isAuction && (
          <div className="space-y-2">
            <label className="text-sm font-semibold text-slate-200">Duração do anúncio</label>
            <div className="flex gap-2">
              {([7, 14, 30] as const).map(d => (
                <button key={d} type="button" onClick={() => setDuration(d)}
                  className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                    duration === d ? "border-[#FFCB05]/50 bg-[#FFCB05]/10 text-[#FFCB05]" : "border-border text-slate-500"
                  }`}>
                  {d} dias
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Fee info */}
        {inventory && (
          <div className="flex items-start gap-2 rounded-xl border border-border/40 bg-slate-900/50 px-3 py-2.5 text-[11px] text-slate-400">
            <Info size={12} className="shrink-0 mt-0.5 text-slate-500"/>
            <div className="space-y-2">
              <span>Taxa do Bazar: <strong className="text-[#FFCB05]">{premium ? `${inventory.premiumFee} ZC` : listingFeeCurrency === "LC" ? "1 LC" : "10 ZC"}</strong>. Vitrines premium continuam cobradas em ZC.</span>
              {!premium && <div className="flex gap-2"><button type="button" onClick={() => setListingFeeCurrency("ZC")} className={`rounded-md border px-2 py-1 ${listingFeeCurrency === "ZC" ? "border-yellow-400 text-yellow-300" : "border-border"}`}>Pagar 10 ZC</button><button type="button" onClick={() => setListingFeeCurrency("LC")} className={`rounded-md border px-2 py-1 ${listingFeeCurrency === "LC" ? "border-cyan-400 text-cyan-300" : "border-border"}`}>Pagar 1 LC</button></div>}
            </div>
          </div>
        )}

        {/* Submit */}
        {submitError && (
          <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs font-semibold text-red-200">
            Não foi possível publicar: {submitError}
          </div>
        )}
        <button type="button" disabled={pending || !canProceed()} onClick={handleSubmit}
          className="w-full rounded-xl bg-[#FFCB05] py-3 text-sm font-bold text-[#1A1A2E] hover:bg-[#FFD700] disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
          {pending ? "Criando anúncio…" : "Publicar anúncio"}
        </button>
      </div>
    </div>
  );
}
