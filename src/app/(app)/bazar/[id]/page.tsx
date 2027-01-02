"use client";

import { mascotThumb } from "@/lib/pve-challenge/sprite";
import { SeasonTag } from "@/components/season-tag";
import { useState, useTransition, useEffect, useCallback, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Coins, Crown, Heart, MessageSquare, Check, X, ShoppingCart, Gavel, Clock, Search, ChevronDown, Handshake, RefreshCw } from "lucide-react";
import Link from "next/link";
import { getMascotRarity, getShinySprite, getSpriteUrl, getStaticSpriteUrl, getPokemonName, PERSONALITY_LABEL, RARITY_COLOR, RARITY_LABEL, shortMascotCode } from "@/lib/mascot-data";
import { CONSUMABLE_SHOP_ITEM_TYPES, getShopItemEmoji } from "@/lib/shop-config";
import { directOfferItemKey, toDirectInventoryOffer } from "@/lib/bazar-offer-items";
import { getHatchedEggLabel } from "@/lib/egg-origin";
import {
  getListing, buyListing, createProposal, acceptProposal,
  rejectProposal, toggleFavorite, editListing, placeBid, finalizeAuction,
  requestDirectNegotiation, acceptDirectNegotiationParticipant, updateDirectNegotiationOffer,
  confirmDirectNegotiation, unlockDirectNegotiation, cancelDirectNegotiation,
} from "../actions";
import { PremiumCountdown } from "../_components/premium-countdown";

// ── Tipos explícitos para evitar inferência unknown do Prisma ─────────────────

interface ProposalOfferedItem {
  type: string;
  quantity: number;
  displayName: string;
  mascotId?: string; // para ofertas de mascote
  pokemonId?: number;
  level?: number;
  personality?: string | null;
  statForce?: number;
  statAgility?: number;
  statCharisma?: number;
  statInstinct?: number;
  statVitality?: number;
  shopItemId?: string;
  escrowed_egg_ids?: string[];
  escrowed?: boolean;
  eggBonusPct?: number;
  eggSeason?: number;
  diseasedAt?: string | Date | null;
  hatchedFromEggType?: string | null;
  hatchedFromEggOrigin?: string | null;
}

interface ProposalItem {
  id: string;
  coinsOffer: number;
  ligaCashOffer?: number;
  message: string | null;
  status: string;
  createdAt: Date;
  proposer: { id: string; displayName: string; avatarUrl: string | null };
  itemsOffer?: ProposalOfferedItem[] | null;
  loanRequested: boolean;
}

interface DirectState {
  kind: "DIRECT_NEGOTIATION"; accepted: boolean; ownerReady: boolean; participantReady: boolean;
  ownerConfirmed?: boolean; participantConfirmed?: boolean;
  ownerCoins: number; ownerLigaCash?: number; ownerItems: ProposalOfferedItem[]; ownerLoan: boolean; ownerInterestPct: number;
  participantLoan: boolean; participantInterestPct: number;
}

function readDirectState(message: string | null): DirectState | null {
  try { const value = JSON.parse(message ?? "") as DirectState; return value.kind === "DIRECT_NEGOTIATION" ? value : null; }
  catch { return null; }
}

interface AuctionBidItem {
  id: string;
  amount: number;
  createdAt: Date;
  player: { id: string; displayName: string };
}

interface ListingDetail {
  id: string;
  playerId: string;
  category: string;
  listingType: string;
  status: string;
  payload: Record<string, unknown>;
  priceCoins: number | null;
  priceLigaCash: number | null;
  description: string | null;
  wantedDesc: string | null;
  loanEnabled: boolean;
  loanAmountCoins: number | null;
  loanInterestPct: number | null;
  expiresAt: Date;
  premiumUntil: Date | null;
  player: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    pokemonWishlist: Array<{ pokemonId: number }>;
    itemWishlist: Array<{
      itemId: string;
      item: { name: string; type: string; rarity: string; imageUrl: string | null; description: string | null };
    }>;
  };
  proposals: ProposalItem[];
  auctionBids?: AuctionBidItem[];
  _count: { favorites: number };
  // Auction fields
  minBidCoins?: number | null;
  currentBidCoins?: number | null;
  currentBidPlayerId?: string | null;
  auctionEndsAt?: Date | null;
  auctionCurrency?: string | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const PROPOSAL_STATUS_COLOR: Record<string, string> = {
  PENDING:"text-yellow-400",ACCEPTED:"text-green-400",REJECTED:"text-red-400",CANCELLED:"text-slate-500",
};
const PROPOSAL_STATUS_LABEL: Record<string, string> = {
  PENDING:"Pendente",ACCEPTED:"Aceita",REJECTED:"Recusada",CANCELLED:"Cancelada",
};
// Cores do rank de avaliação do Laboratório (IVs).
const DETAIL_IV_STYLE: Record<string, string> = {
  SSS:"text-fuchsia-300 border-fuchsia-400/50 bg-fuchsia-500/15", SS:"text-purple-300 border-purple-400/50 bg-purple-500/15",
  S:"text-amber-300 border-amber-400/50 bg-amber-500/15", A:"text-emerald-300 border-emerald-400/50 bg-emerald-500/15",
  B:"text-sky-300 border-sky-400/50 bg-sky-500/15", C:"text-slate-300 border-slate-400/40 bg-slate-500/15",
  D:"text-orange-300 border-orange-400/40 bg-orange-500/10", E:"text-red-300 border-red-400/40 bg-red-500/10",
};

// ── Componente principal ──────────────────────────────────────────────────────

const PROPOSAL_ITEMS_PAGE_SIZE = 12;

function ProposalItemsInline({ items }: { items: ProposalOfferedItem[] }) {
  const [page, setPage] = useState(0);
  const totalPages = Math.max(1, Math.ceil(items.length / PROPOSAL_ITEMS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = items.slice(safePage * PROPOSAL_ITEMS_PAGE_SIZE, safePage * PROPOSAL_ITEMS_PAGE_SIZE + PROPOSAL_ITEMS_PAGE_SIZE);

  return (
    <div className="space-y-2">
      {pageItems.map((item) => {
        if (!item.mascotId) {
          return (
            <span key={`${item.type}-${item.displayName}`} className="mr-1.5 inline-flex rounded-full border border-border bg-slate-950/60 px-2 py-1 text-[10px] text-slate-300">
              {item.quantity}x {item.displayName}
            </span>
          );
        }

        const eggLabel = getHatchedEggLabel(item.hatchedFromEggType ?? null, item.hatchedFromEggOrigin ?? null);
        return (
          <div key={item.mascotId} className="rounded-xl border border-[#FFCB05]/25 bg-[#FFCB05]/5 p-2.5">
            <div className="flex items-center gap-2.5">
              {item.pokemonId && (
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" decoding="async" src={getStaticSpriteUrl(item.pokemonId)} alt="" className="h-11 w-11 shrink-0 object-contain" style={{ imageRendering: "pixelated" }} />
              )}
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs font-black text-[#FFCB05]">
                  <span className="truncate">{item.displayName}</span>
                  {typeof item.level === "number" && (
                    <span className="shrink-0 rounded-full border border-cyan-400/40 bg-cyan-500/10 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300">Nv.{item.level}</span>
                  )}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  Personalidade: <span className="font-semibold text-slate-200">{item.personality ? (PERSONALITY_LABEL[item.personality] ?? item.personality) : "Não informada"}</span>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {item.diseasedAt ? (
                    <span className="rounded-full border border-lime-400/50 bg-lime-500/20 px-1.5 py-0.5 text-[9px] font-black text-lime-200" title="Este mascote está doente: atributos 40% menores até receber um Antídoto.">🤒 Doente</span>
                  ) : (
                    <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">Saudável</span>
                  )}
                  {eggLabel && (
                    <span className="rounded-full border border-border bg-slate-950/60 px-1.5 py-0.5 text-[9px] text-slate-300">🥚 {eggLabel}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-2 grid grid-cols-5 gap-1">
              {[
                ["FOR", item.statForce], ["AGI", item.statAgility], ["CAR", item.statCharisma],
                ["INS", item.statInstinct], ["VIT", item.statVitality],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-md border border-white/5 bg-slate-950/70 px-1 py-1 text-center">
                  <p className="text-[8px] font-bold text-slate-600">{label}</p>
                  <p className="text-[10px] font-black text-slate-200">{typeof value === "number" ? value : "—"}</p>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-1">
          <button type="button" onClick={() => setPage(Math.max(0, safePage - 1))} disabled={safePage === 0}
            className="rounded-lg border border-border bg-slate-950/60 px-2.5 py-1 text-[10px] font-bold text-slate-300 disabled:opacity-40">‹ Anterior</button>
          <span className="text-[10px] text-slate-400">Página {safePage + 1} de {totalPages} · {items.length} ativos</span>
          <button type="button" onClick={() => setPage(Math.min(totalPages - 1, safePage + 1))} disabled={safePage >= totalPages - 1}
            className="rounded-lg border border-border bg-slate-950/60 px-2.5 py-1 text-[10px] font-bold text-slate-300 disabled:opacity-40">Próxima ›</button>
        </div>
      )}
    </div>
  );
}

export default function BazarListingPage(): React.JSX.Element {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentPlayerId, setCurrentPlayerId] = useState<string | null>(null);
  const [proposalCoins, setProposalCoins] = useState("");
  const [proposalLigaCash, setProposalLigaCash] = useState("");
  const [proposalMsg, setProposalMsg] = useState("");
  const [favorited, setFavorited] = useState(false);
  const [offeredItems, setOfferedItems] = useState<ProposalOfferedItem[]>([]);
  const [editMode, setEditMode] = useState(false);
  const [editPrice, setEditPrice] = useState("");
  const [editPriceLc, setEditPriceLc] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editWanted, setEditWanted] = useState("");
  const [editType, setEditType] = useState<"SALE" | "SALE_OR_TRADE" | "AUCTION">("SALE_OR_TRADE");
  const [editMinBid, setEditMinBid] = useState("");
  const [editAuctionDuration, setEditAuctionDuration] = useState<"12h" | "1d">("1d");
  const [editRenewPremium, setEditRenewPremium] = useState(false);
  const [bidAmount, setBidAmount] = useState("");
  const [auctionTimeLeft, setAuctionTimeLeft] = useState("");
  const [sellerWishlistOpen, setSellerWishlistOpen] = useState(false);
  const [directCoins, setDirectCoins] = useState("");
  const [directLigaCash, setDirectLigaCash] = useState("");
  const [directItems, setDirectItems] = useState<ProposalOfferedItem[]>([]);
  const [directLoan, setDirectLoan] = useState(false);
  const [directInterest, setDirectInterest] = useState("0");
  // Incrementado para limpar a seleção do OfferItemsPicker após salvar/cancelar.
  const [directReset, setDirectReset] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const reloadSequenceRef = useRef(0);
  // Evita chamar finalizeAuction repetidamente a cada tick do countdown
  const finalizeRequestedRef = useRef(false);

  const reloadListing = useCallback(() => {
    const sequence = ++reloadSequenceRef.current;
    return getListing(id).then(raw => {
      // Polling e atualização manual podem terminar fora de ordem. Somente a
      // resposta mais recente pode substituir o estado visível da mesa.
      if (sequence !== reloadSequenceRef.current) return;
      if (!raw) { setListing(null); return; }
      // Normalise to explicit type — avoids Prisma Json inference cascade
      setListing({
        id: raw.id,
        playerId: raw.playerId,
        category: String(raw.category),
        listingType: String(raw.listingType),
        status: String(raw.status),
        payload: (raw.payload ?? {}) as Record<string, unknown>,
        priceCoins: raw.priceCoins,
        priceLigaCash: raw.priceLigaCash,
        description: raw.description ?? null,
        wantedDesc: raw.wantedDesc ?? null,
        loanEnabled: raw.loanEnabled,
        loanAmountCoins: raw.loanAmountCoins,
        loanInterestPct: raw.loanInterestPct,
        expiresAt: raw.expiresAt,
        premiumUntil: raw.premiumUntil,
        player: raw.player,
        proposals: (raw.proposals ?? []).map(p => ({
          id: p.id,
          coinsOffer: p.coinsOffer,
          ligaCashOffer: p.ligaCashOffer,
          message: p.message ?? null,
          status: String(p.status),
          createdAt: p.createdAt,
          proposer: p.proposer,
          itemsOffer: Array.isArray(p.itemsOffer)
            ? (p.itemsOffer as unknown as ProposalOfferedItem[])
            : null,
          loanRequested: p.loanRequested,
        })),
        auctionBids: (raw.auctionBids ?? []).map(b => ({
          id: b.id, amount: b.amount, createdAt: b.createdAt, player: b.player,
        })),
        _count: { favorites: raw._count.favorites },
        minBidCoins: raw.minBidCoins,
        auctionCurrency: raw.auctionCurrency,
        currentBidCoins: raw.currentBidCoins,
        currentBidPlayerId: raw.currentBidPlayerId,
        auctionEndsAt: raw.auctionEndsAt,
      });
      setLastRefreshedAt(new Date());
    }).finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    reloadListing();
    fetch("/api/bazar/player-id")
      .then(r => r.ok ? r.json() : null)
      .then((d: { playerId?: string } | null) => { if (d?.playerId) setCurrentPlayerId(d.playerId); });
  }, [reloadListing]);

  useEffect(() => {
    if ((listing?.payload as Record<string, unknown> | undefined)?.directNegotiation !== true) return;
    // Uma mesa aberta precisa continuar sincronizada, mas abas em segundo plano
    // não precisam baixar repetidamente a proposta completa. Ao voltar para a
    // aba fazemos uma atualização imediata, preservando a experiência em tempo real.
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void reloadListing();
    };
    const timer = setInterval(refreshWhenVisible, 5000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", refreshWhenVisible);
    };
  }, [listing?.payload, reloadListing]);

  // Auto-finalizar leilão encerrado e countdown
  useEffect(() => {
    if (!listing || listing.listingType !== "AUCTION") return;
    const endsAt = listing.auctionEndsAt ? new Date(listing.auctionEndsAt) : null;
    if (!endsAt) return;

    const update = () => {
      const ms = endsAt.getTime() - Date.now();
      if (ms <= 0) {
        setAuctionTimeLeft("Encerrado");
        if (listing.status === "ACTIVE" && !finalizeRequestedRef.current) {
          // Trava só enquanto a requisição está em voo. Se o servidor ainda não
          // considerar o leilão encerrado (defasagem de relógio) ou der erro,
          // libera o ref para tentar de novo no próximo tick de 1s.
          finalizeRequestedRef.current = true;
          finalizeAuction(listing.id)
            .then((r) => {
              if (r?.finalized) {
                reloadListing();
              } else {
                finalizeRequestedRef.current = false;
              }
            })
            .catch(() => { finalizeRequestedRef.current = false; });
        }
      } else {
        const h = Math.floor(ms / 3_600_000);
        const m = Math.floor((ms % 3_600_000) / 60_000);
        const s = Math.floor((ms % 60_000) / 1_000);
        setAuctionTimeLeft(h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`);
      }
    };
    update();
    const iv = setInterval(update, 1000);
    return () => clearInterval(iv);
  }, [listing, reloadListing]);

  const handleBid = () => {
    const amount = parseInt(bidAmount);
    if (!amount || amount < 1) { toast.error("Lance inválido."); return; }
    startTransition(async () => {
      const r = await placeBid(id, amount);
      if (r.error) { toast.error(r.error); return; }
      toast.success("Lance registrado!");
      setBidAmount("");
      reloadListing();
    });
  };

  const handleManualRefresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    reloadListing().then(() => toast.success("Mesa atualizada.")).finally(() => setRefreshing(false));
  };

  const handleDirectRequest = () => startTransition(async () => {
    const r = await requestDirectNegotiation(id); if (r.error) { toast.error(r.error); return; }
    toast.success("Pedido enviado ao anunciante."); reloadListing();
  });
  const handleDirectAccept = (proposalId: string) => startTransition(async () => {
    const r = await acceptDirectNegotiationParticipant(proposalId); if (r.error) { toast.error(r.error); return; }
    toast.success("Participante aceito. A mesa está aberta."); reloadListing();
  });
  const handleDirectLock = (proposalId: string) => startTransition(async () => {
    const r = await updateDirectNegotiationOffer({ proposalId, coins: parseInt(directCoins) || 0, ligaCash: parseInt(directLigaCash) || 0, items: directItems, loan: directLoan, interestPct: parseInt(directInterest) || 0, lock: true });
    if (r.error) { toast.error(r.error); return; }
    toast.success("Oferta reservada e travada. Quando os dois travarem, confirmem o fechamento."); setDirectItems([]); setDirectReset((n) => n + 1); reloadListing();
  });
  const handleDirectUnlock = (proposalId: string) => startTransition(async () => {
    const r = await unlockDirectNegotiation(proposalId); if (r.error) { toast.error(r.error); return; }
    toast.success("Oferta destravada. Você pode editar e travar novamente."); reloadListing();
  });
  const handleDirectConfirm = (proposalId: string) => startTransition(async () => {
    const r = await confirmDirectNegotiation(proposalId); if (r.error) { toast.error(r.error); return; }
    toast.success(r.done ? "Negócio fechado! Ativos entregues aos dois lados." : "Confirmação registrada. Falta o outro lado confirmar."); reloadListing();
  });
  const handleDirectCancel = (proposalId: string) => startTransition(async () => {
    if (!confirm("Cancelar esta negociação? Os itens e ZC reservados dos dois lados voltam para os donos e a mesa reabre para outros jogadores (sem novo anúncio).")) return;
    const r = await cancelDirectNegotiation(proposalId); if (r.error) { toast.error(r.error); return; }
    toast.success("Negociação cancelada. A mesa foi reaberta."); setDirectItems([]); setDirectCoins(""); setDirectLigaCash(""); setDirectReset((n) => n + 1); reloadListing();
  });

  const handleBuy = (currency: "ZC" | "LC") => {
    const price = currency === "LC" ? listing?.priceLigaCash : listing?.priceCoins;
    if (!price) return;
    if (!confirm(`Comprar por ${price} ${currency}? A moeda escolhida não será substituída automaticamente.`)) return;
    startTransition(async () => {
      const r = await buyListing(id, currency);
      if (r.error) { toast.error(r.error); return; }
      toast.success("Compra realizada!");
      router.push("/mascotes");
    });
  };

  const handlePropose = () => {
    const coins = parseInt(proposalCoins) || 0;
    const liga = parseInt(proposalLigaCash) || 0;
    startTransition(async () => {
      const r = await createProposal(id, coins, proposalMsg || undefined, offeredItems.length > 0 ? offeredItems : undefined, false, liga);
      if (r.error) { toast.error(r.error); return; }
      toast.success("Proposta enviada!");
      setProposalCoins("");
      setProposalLigaCash("");
      setProposalMsg("");
      setOfferedItems([]);
      reloadListing();
    });
  };

  const handleLoanProposal = () => {
    if (!listing?.loanEnabled || !listing.loanAmountCoins) return;
    const total = Math.ceil(listing.loanAmountCoins * (100 + (listing.loanInterestPct ?? 0)) / 100);
    if (!confirm(`Solicitar empréstimo? Você receberá o item agora e reconhecerá uma dívida de ${total.toLocaleString("pt-BR")} ZC. O acordo é de boa-fé e não há cobrança automática.`)) return;
    startTransition(async () => {
      const r = await createProposal(id, 0, proposalMsg || undefined, undefined, true);
      if (r.error) { toast.error(r.error); return; }
      toast.success("Proposta de empréstimo enviada.");
      setProposalMsg("");
      reloadListing();
    });
  };

  const handleFavorite = () => {
    // Otimista: troca o coração na hora e desfaz se o servidor recusar.
    setFavorited(f => !f);
    startTransition(async () => {
      const r = await toggleFavorite(id).catch(() => ({ error: "Falha ao favoritar." }));
      if (r.error) setFavorited(f => !f);
    });
  };

  const handleAccept = (proposalId: string) => {
    const selected = listing?.proposals.find((proposal) => proposal.id === proposalId);
    if (selected?.loanRequested && !confirm("Aceitar transfere o item agora e registra a dívida. O sistema não garante nem força o pagamento. Continuar?")) return;
    startTransition(async () => {
      const r = await acceptProposal(proposalId);
      if (r.error) { toast.error(r.error); return; }
      toast.success("Proposta aceita!");
      reloadListing();
    });
  };

  const handleOpenEdit = () => {
    if (!listing) return;
    setEditPrice(listing.priceCoins != null ? String(listing.priceCoins) : "");
    setEditPriceLc(listing.priceLigaCash != null ? String(listing.priceLigaCash) : "");
    setEditDesc(listing.description ?? "");
    setEditWanted(listing.wantedDesc ?? "");
    setEditType(
      listing.listingType === "AUCTION" ? "AUCTION"
        : listing.listingType === "SALE" ? "SALE"
        : "SALE_OR_TRADE",
    );
    setEditMinBid(listing.minBidCoins != null ? String(listing.minBidCoins) : "");
    setEditAuctionDuration("1d");
    setEditRenewPremium(false);
    setEditMode(true);
  };

  const handleSaveEdit = () => {
    startTransition(async () => {
      const priceRaw = editPrice.trim();
      const priceCoins = priceRaw === "" ? null : parseInt(priceRaw);
      const priceLcRaw = editPriceLc.trim();
      const priceLigaCash = priceLcRaw === "" ? null : parseInt(priceLcRaw);
      const r = await editListing(id, {
        priceCoins,
        priceLigaCash,
        description: editDesc,
        wantedDesc: editWanted,
        listingType: editType,
        minBidCoins: editMinBid.trim() === "" ? null : parseInt(editMinBid),
        auctionDuration: editAuctionDuration,
        renewPremium: editRenewPremium,
      });
      if (r.error) { toast.error(r.error); return; }
      toast.success("Anúncio atualizado!");
      setEditMode(false);
      reloadListing();
    });
  };

  const handleReject = (proposalId: string) => {
    startTransition(async () => {
      const r = await rejectProposal(proposalId);
      if (r.error) { toast.error(r.error); return; }
      toast.success("Proposta recusada.");
      reloadListing();
    });
  };

  if (loading) {
    return <div className="p-12 text-center text-slate-500 text-sm">Carregando…</div>;
  }

  if (!listing) {
    return (
      <div className="p-12 text-center space-y-3">
        <p className="text-slate-400">Anúncio não encontrado.</p>
        <Link href="/bazar" className="text-[#FFCB05] text-sm underline">Voltar ao Bazar</Link>
      </div>
    );
  }

  const payload = listing.payload;
  const bundleItems = Array.isArray(payload.bundleItems) ? payload.bundleItems as ProposalOfferedItem[] : [];
  const bundleTitle = bundleItems.length === 1
    ? (bundleItems[0].quantity > 1 ? `${bundleItems[0].quantity}x ${bundleItems[0].displayName}` : bundleItems[0].displayName)
    : bundleItems.length > 1
      ? (bundleItems.every((item) => item.mascotId) ? `Pacote com ${bundleItems.length} mascotes`
        : bundleItems.every((item) => !item.mascotId) ? `Pacote com ${bundleItems.length} itens diferentes`
        : `Pacote misto com ${bundleItems.filter((item) => item.mascotId).length} mascote(s) e ${bundleItems.filter((item) => !item.mascotId).length} item(ns)`)
      : "";
  const isOwner = listing.playerId === currentPlayerId;
  const isPremium = Boolean(listing.premiumUntil && new Date(listing.premiumUntil).getTime() > Date.now());
  const isAuction = listing.listingType === "AUCTION";
  const isMascot = listing.category === "MASCOT";
  const isSale = !isAuction && (listing.listingType === "SALE" || listing.listingType === "SALE_OR_TRADE");
  const isTrade = !isAuction && (listing.listingType === "TRADE" || listing.listingType === "SALE_OR_TRADE");
  const isTopBidder = isAuction && listing.currentBidPlayerId === currentPlayerId;
  const auctionCur: "ZC" | "LC" = listing.auctionCurrency === "LC" ? "LC" : "ZC";
  const minNextBid = isAuction
    ? (listing.currentBidCoins ? listing.currentBidCoins + (auctionCur === "LC" ? 10 : 100) : (listing.minBidCoins ?? 1))
    : 0;
  const pokemonId = payload.pokemonId as number | undefined;
  const isShiny = payload.isShiny === true;
  const ivRating = isMascot && typeof payload.ivRating === "string" ? payload.ivRating : null;
  const ivScore = typeof payload.ivScore === "number" ? payload.ivScore as number : null;
  const pokemonName = (payload.pokemonName as string | undefined) || (pokemonId ? getPokemonName(pokemonId) : "");
  const eggOriginLabel = isMascot
    ? getHatchedEggLabel(payload.hatchedFromEggType as string | null, payload.hatchedFromEggOrigin as string | null)
    : getHatchedEggLabel((payload.eggType as string | undefined) ?? null, (payload.eggOrigin as string | undefined) ?? null);
  const mascotRarity = pokemonId ? getMascotRarity(pokemonId) : null;
  const mascotRarityLabel = mascotRarity ? (RARITY_LABEL[mascotRarity] || "Comum") : null;
  const nickname = payload.nickname as string | undefined;
  const mascotFullName = nickname && nickname.localeCompare(pokemonName, "pt-BR", { sensitivity: "base" }) !== 0
    ? `${pokemonName} (${nickname})`
    : pokemonName;
  const personality = payload.personality as string | undefined;
  const level = payload.level as number | undefined;
  const stats = payload.stats as Record<string, number> | undefined;
  const itemType = payload.itemType as string | undefined;
  const displayName = payload.displayName as string | undefined;

  const quantity = payload.quantity as number | undefined;
  const pendingProposals = listing.proposals.filter(p => p.status === "PENDING");
  const myProposals = currentPlayerId
    ? listing.proposals.filter(p => p.proposer.id === currentPlayerId)
    : [];

  const isDirectNegotiation = payload.directNegotiation === true;
  if (isDirectNegotiation) {
    const activeRoom = listing.proposals.find((proposal) => proposal.status === "ACCEPTED" && readDirectState(proposal.message)?.accepted);
    const roomState = activeRoom ? readDirectState(activeRoom.message) : null;
    const isParticipant = Boolean(activeRoom && activeRoom.proposer.id === currentPlayerId);
    const canEditRoom = Boolean(activeRoom && (isOwner || isParticipant) && listing.status === "RESERVED");
    const myReady = isOwner ? roomState?.ownerReady : roomState?.participantReady;
    const myConfirmed = isOwner ? roomState?.ownerConfirmed : roomState?.participantConfirmed;
    const bothReady = Boolean(roomState?.ownerReady && roomState?.participantReady);
    const pendingEntry = myProposals.some((proposal) => proposal.status === "PENDING");
    const ownerItems = roomState?.ownerItems ?? [];
    const participantItems = activeRoom?.itemsOffer ?? [];
    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <Link href="/bazar" className="rounded-lg border border-border p-2 text-slate-400 hover:text-white"><ArrowLeft size={16}/></Link>
          <div className="ml-auto flex items-center gap-2">
            {lastRefreshedAt && <span className="hidden text-[9px] text-slate-600 sm:inline">Atualizada às {lastRefreshedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>}
            <button type="button" onClick={handleManualRefresh} disabled={refreshing} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-slate-400 hover:text-white disabled:opacity-60"><RefreshCw size={13} className={refreshing ? "animate-spin" : ""}/> {refreshing ? "Atualizando…" : "Atualizar mesa"}</button>
          </div>
        </div>
        <div className="overflow-hidden rounded-3xl border border-cyan-400/30 bg-gradient-to-br from-cyan-500/10 via-slate-950 to-purple-500/10">
          <div className="flex flex-col gap-4 border-b border-cyan-400/20 p-6 sm:flex-row sm:items-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-400/30 bg-cyan-400/10 text-cyan-200"><Handshake size={36}/></div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-cyan-300">Mesa do Miauvadão</p>
              <h1 className="text-2xl font-black text-white">Negociação direta com {listing.player.displayName}</h1>
              <p className="mt-1 text-xs text-slate-400">Ativos são reservados ao salvar a oferta. Qualquer alteração remove os dois OKs; a entrega só acontece quando o anunciante finaliza.</p>
            </div>
            <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-[10px] font-bold uppercase text-cyan-200">{listing.status === "ACTIVE" ? "Aguardando participante" : listing.status === "RESERVED" ? "Em negociação" : "Encerrada"}</span>
          </div>

          <div className="space-y-5 p-5">
            {!isOwner && listing.status === "ACTIVE" && !pendingEntry && (
              <button disabled={pending} onClick={handleDirectRequest} className="w-full rounded-xl bg-cyan-400 py-3 text-sm font-black text-slate-950 disabled:opacity-50">Pedir para entrar na negociação</button>
            )}
            {!isOwner && pendingEntry && <div className="rounded-xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm text-amber-200">Seu pedido foi enviado. Aguardando {listing.player.displayName} aceitar.</div>}

            {isOwner && listing.status === "ACTIVE" && pendingProposals.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-sm font-bold text-white">Jogadores querendo entrar</h2>
                {pendingProposals.map((proposal) => <div key={proposal.id} className="flex items-center justify-between rounded-xl border border-border bg-slate-950/60 p-3"><span className="text-sm font-semibold text-slate-200">{proposal.proposer.displayName}</span><div className="flex gap-2"><button disabled={pending} onClick={() => handleDirectAccept(proposal.id)} className="rounded-lg bg-green-500/15 px-3 py-2 text-xs font-bold text-green-300">Aceitar</button><button disabled={pending} onClick={() => handleReject(proposal.id)} className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-bold text-red-300">Recusar</button></div></div>)}
              </div>
            )}

            {activeRoom && roomState && (isOwner || isParticipant) && (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  {[
                    { title: listing.player.displayName, ready: roomState.ownerReady, confirmed: Boolean(roomState.ownerConfirmed), coins: roomState.ownerCoins, ligaCash: roomState.ownerLigaCash ?? 0, loan: roomState.ownerLoan, interest: roomState.ownerInterestPct, items: ownerItems },
                    { title: activeRoom.proposer.displayName, ready: roomState.participantReady, confirmed: Boolean(roomState.participantConfirmed), coins: activeRoom.coinsOffer, ligaCash: activeRoom.ligaCashOffer ?? 0, loan: roomState.participantLoan, interest: roomState.participantInterestPct, items: participantItems },
                  ].map((side) => <div key={side.title} className={`rounded-2xl border p-4 ${side.confirmed ? "border-[#FFCB05]/50 bg-[#FFCB05]/5" : side.ready ? "border-green-400/40 bg-green-400/5" : "border-border bg-slate-950/50"}`}><div className="flex items-center justify-between gap-2"><h3 className="font-bold text-white">Oferta de {side.title}</h3><span className={`rounded-full px-2 py-1 text-[9px] font-black uppercase ${side.confirmed ? "bg-[#FFCB05]/20 text-[#FFCB05]" : side.ready ? "bg-green-500/15 text-green-300" : "bg-slate-800 text-slate-500"}`}>{side.confirmed ? "✓ Confirmado" : side.ready ? "🔒 Travado" : "Editando"}</span></div>{side.coins > 0 && <p className="mt-3 flex items-center gap-1 text-sm font-bold text-[#FFCB05]"><Coins size={13}/>{side.coins.toLocaleString("pt-BR")} ZC {side.loan && <span className="ml-1 text-[10px] font-semibold text-cyan-300">emprestando ao outro lado · {side.interest}% juros</span>}</p>}{side.ligaCash > 0 && <p className="mt-1 flex items-center gap-1 text-sm font-bold text-cyan-300"><Coins size={13}/>{side.ligaCash.toLocaleString("pt-BR")} LC</p>}<div className="mt-3">{side.items.length ? <ProposalItemsInline items={side.items}/> : <p className="text-xs text-slate-600">Nenhum item ou mascote reservado.</p>}</div></div>)}
                </div>

                {canEditRoom && (
                  <div className="rounded-2xl border border-blue-500/25 bg-blue-500/5 p-4 space-y-3">
                    <div>
                      <h2 className="font-bold text-blue-200">Sua oferta</h2>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        <span className="font-semibold text-green-300">1) Travar</span>: monte seus itens/ZC e trave num clique (os ativos ficam reservados). Quando <span className="font-semibold text-slate-300">os dois</span> estiverem travados, <span className="font-semibold text-[#FFCB05]">2) Confirmar</span>: cada um confirma o fechamento — quando <span className="font-semibold text-slate-300">os dois</span> confirmarem, a troca é concluída.
                      </p>
                    </div>
                    {myReady ? (
                      <div className="space-y-3">
                        <div className={`rounded-xl border p-3 text-xs ${myConfirmed ? "border-[#FFCB05]/40 bg-[#FFCB05]/5 text-[#FFCB05]" : "border-green-400/30 bg-green-400/5 text-green-200"}`}>
                          Sua oferta está <span className="font-black">travada</span>{myConfirmed ? " e confirmada. Aguardando o outro lado confirmar." : bothReady ? ". Agora confirme o fechamento abaixo." : ". Aguardando o outro lado travar a oferta dele."}
                        </div>
                        <button disabled={pending || !bothReady || Boolean(myConfirmed)} onClick={() => handleDirectConfirm(activeRoom.id)} className="w-full rounded-xl bg-[#FFCB05] py-2.5 text-xs font-black text-slate-950 disabled:opacity-40">{myConfirmed ? "✓ Confirmado — aguardando o outro" : bothReady ? "2) Confirmar fechamento do negócio" : "Aguardando os dois travarem…"}</button>
                        {!myConfirmed && <button disabled={pending} onClick={() => handleDirectUnlock(activeRoom.id)} className="w-full rounded-xl bg-green-500 py-2.5 text-xs font-black text-slate-950 disabled:opacity-40">🔓 Destravar minha proposta</button>}
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2"><Coins size={14} className="text-[#FFCB05]"/><input value={directCoins} onChange={(event) => setDirectCoins(event.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="ZikaCoins (0 = nenhum)" className="w-full rounded-lg border border-border bg-slate-950 px-3 py-2 text-sm text-white outline-none"/></div>
                        <div className="flex items-center gap-2"><Coins size={14} className="text-cyan-300"/><input value={directLigaCash} onChange={(event) => setDirectLigaCash(event.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="LigaCash (0 = nenhum)" disabled={directLoan} className="w-full rounded-lg border border-cyan-500/25 bg-slate-950 px-3 py-2 text-sm text-cyan-200 outline-none disabled:opacity-40"/></div>
                        <p className="text-[10px] text-slate-500">Os ZC/LC que você colocar saem da sua carteira ao travar e vão para o outro lado quando o negócio fechar.</p>
                        <label className="flex items-start gap-2 text-xs text-slate-300"><input type="checkbox" checked={directLoan} onChange={(event) => setDirectLoan(event.target.checked)} className="mt-0.5 accent-cyan-400"/><span><strong className="text-cyan-300">Emprestar</strong> os ZC acima: você entrega o valor agora e o outro lado fica te devendo (acordo de boa-fé, sem cobrança automática). Empréstimos são só em ZC. Deixe desmarcado se for pagamento definitivo.</span></label>
                        {directLoan && <input value={directInterest} onChange={(event) => setDirectInterest(event.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" placeholder="Juros totais (%)" className="w-full rounded-lg border border-cyan-500/25 bg-slate-950 px-3 py-2 text-sm text-white outline-none"/>}
                        <OfferItemsPicker onItemsChange={setDirectItems} resetSignal={directReset}/>
                        <button disabled={pending} onClick={() => handleDirectLock(activeRoom.id)} className="w-full rounded-xl bg-green-500 py-2.5 text-xs font-black text-slate-950 disabled:opacity-50">🔒 1) Reservar e travar minha proposta</button>
                      </>
                    )}
                    <button disabled={pending} onClick={() => handleDirectCancel(activeRoom.id)} className="w-full rounded-xl border border-red-400/30 bg-red-500/5 py-2 text-[11px] font-bold text-red-300 disabled:opacity-40">Cancelar negociação e reabrir a mesa</button>
                  </div>
                )}
              </>
            )}
            {activeRoom && !isOwner && !isParticipant && listing.status === "RESERVED" && (
              <div className="rounded-xl border border-slate-700 bg-slate-950/50 p-5 text-center text-sm text-slate-400">Esta mesa já está ocupada por dois jogadores.</div>
            )}
            {listing.status === "SOLD" && <div className="rounded-xl border border-green-400/30 bg-green-400/10 p-4 text-center font-bold text-green-200">Negociação concluída. Os ativos já foram entregues aos dois jogadores.</div>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Nav */}
      <div className="flex items-center gap-3">
        <Link href="/bazar" className="rounded-lg border border-border p-2 text-slate-400 hover:text-slate-200">
          <ArrowLeft size={16}/>
        </Link>
        <h1 className="font-semibold text-slate-200">Detalhes do Anúncio</h1>
      </div>

      {isPremium && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-300/50 bg-gradient-to-r from-amber-400/15 via-yellow-500/5 to-purple-500/10 px-4 py-3 text-amber-100 shadow-[0_0_28px_rgba(250,204,21,0.12)]">
          <Crown size={20} className="shrink-0 text-amber-300" />
          <div>
            <p className="text-xs font-black uppercase tracking-wider">Oferta premium do Miauvadão</p>
            <p className="text-[10px] text-amber-100/65">Este anúncio está na vitrine especial e pode aparecer nos avisos do Professor Enguiça.</p>
            <PremiumCountdown until={listing.premiumUntil!} className="mt-1 text-[10px] font-semibold text-amber-200" />
          </div>
        </div>
      )}

      {/* Main card */}
      <div className={`rounded-2xl border bg-slate-950/60 overflow-hidden ${isPremium ? "border-amber-300/60 shadow-[0_0_30px_rgba(250,204,21,0.10)]" : "border-border"}`}>
        {/* Preview */}
        <div className="flex items-center justify-center bg-slate-900/80 h-48">
          {bundleItems.length > 0 ? (
            <div className="flex flex-col items-center gap-2 text-amber-200"><Gavel size={54}/><span className="text-sm font-black">{bundleTitle}</span><span className="text-xs text-slate-400">{bundleItems.reduce((sum, item) => sum + Math.max(1, item.quantity || 1), 0)} ativos no total</span></div>
          ) : isMascot && pokemonId ? (
            <div className="flex flex-col items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={isShiny ? getShinySprite(pokemonId, true) : getSpriteUrl(pokemonId, true)}
                alt={mascotFullName}
                className="h-32 object-contain"
                style={{ imageRendering: "pixelated" }}
                onError={e => {
                  const image = e.currentTarget;
                  image.onerror = null;
                  image.src = isShiny ? getShinySprite(pokemonId, false) : getSpriteUrl(pokemonId);
                }}
              />
              {payload.diseased === true && (
                <span className="rounded-full border border-lime-400/60 bg-lime-500/20 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-lime-200" title="Atributos 40% menores até receber um Antídoto.">
                  🤒 Doente
                </span>
              )}
              {isShiny && (
                <span className="rounded-full border border-amber-300/70 bg-amber-400/15 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.3)]">
                  ✨ SHINY
                </span>
              )}
              <p className="text-[#FFCB05] font-semibold">Nível {level}</p>
              {mascotRarity && mascotRarityLabel && (
                <span className={`rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-wide ${RARITY_COLOR[mascotRarity] || "border-slate-500/40 bg-slate-800/80 text-slate-300"}`}>
                  {mascotRarityLabel}
                </span>
              )}
              {ivRating && (
                <span className={`rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-wide ${DETAIL_IV_STYLE[ivRating] ?? "border-slate-500/40 bg-slate-800/80 text-slate-300"}`} title="Avaliação do Laboratório (IVs)">
                  🔬 Lab {ivRating}{ivScore != null ? ` · ${ivScore}` : ""}
                </span>
              )}
            </div>
          ) : (
            <span className="text-7xl">{getShopItemEmoji(itemType ?? "")}</span>
          )}
        </div>

        <div className="p-5 space-y-4">
          {/* Title + favorite */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                {bundleItems.length > 0 ? bundleTitle : isMascot ? mascotFullName : (displayName ?? itemType ?? "Item")}
                {!isMascot && quantity && quantity > 1 && (
                  <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-300">×{quantity}</span>
                )}
              </h2>
              {isMascot && pokemonId && (
                <p className="text-sm text-slate-400">
                  {pokemonName} · #{pokemonId}
                  {personality ? ` · ${PERSONALITY_LABEL[personality] ?? personality}` : ""}
                  {payload.mascotId ? <span className="ml-1 font-mono text-xs text-[#FFCB05]">· #{shortMascotCode(payload.mascotId as string)}</span> : null}
                </p>
              )}
              {eggOriginLabel && (
                <p className="mt-1 inline-flex rounded-full border border-cyan-400/25 bg-cyan-400/5 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
                  🥚 Origem: {eggOriginLabel}
                </p>
              )}
              {bundleItems.length > 0 && <div className="mt-3"><ProposalItemsInline items={bundleItems}/></div>}
            </div>
            <button
              onClick={handleFavorite}
              disabled={pending || isOwner}
              className={`rounded-lg border p-2 transition-colors ${favorited ? "border-red-500/40 bg-red-500/10 text-red-400" : "border-border text-slate-500 hover:text-slate-300"}`}
            >
              <Heart size={14} className={favorited ? "fill-red-400" : ""}/>
            </button>
          </div>

          {/* Mascot stats */}
          {isMascot && stats && (
            <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-900/50 p-3">
              {Object.entries(stats).map(([k, v]) => (
                <div key={k} className="text-center">
                  <p className="text-[9px] text-slate-600 uppercase">{k.slice(0,3)}</p>
                  <p className="text-sm font-bold text-slate-200">{v}</p>
                </div>
              ))}
            </div>
          )}

          {/* Description */}
          {listing.description && (
            <p className="text-sm text-slate-400 border-l-2 border-slate-700 pl-3">{listing.description}</p>
          )}

          {/* Wanted */}
          {listing.wantedDesc && (
            <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 px-3 py-2">
              <p className="text-[10px] text-blue-400 uppercase tracking-wide font-semibold mb-0.5">Procuro</p>
              <p className="text-xs text-slate-300">{listing.wantedDesc}</p>
            </div>
          )}

          {/* Seller + meta */}
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="flex items-center gap-1">
              Vendedor:
              {isTrade ? (
                <button
                  type="button"
                  onClick={() => setSellerWishlistOpen((open) => !open)}
                  aria-expanded={sellerWishlistOpen}
                  className="inline-flex items-center gap-1 font-semibold text-slate-300 underline decoration-dotted underline-offset-4 transition-colors hover:text-[#FFCB05]"
                >
                  {listing.player.displayName}
                  <ChevronDown
                    size={12}
                    className={`transition-transform ${sellerWishlistOpen ? "rotate-180" : ""}`}
                  />
                </button>
              ) : (
                <strong className="text-slate-300">{listing.player.displayName}</strong>
              )}
            </span>
            <span>{listing._count.favorites} ♥ · {listing.proposals.length} propostas</span>
          </div>

          {isTrade && sellerWishlistOpen && (
            <div className="rounded-xl border border-[#FFCB05]/20 bg-[#FFCB05]/5 p-3">
              <div className="mb-3 flex items-center gap-2">
                <Heart size={13} className="fill-[#FFCB05] text-[#FFCB05]" />
                <div>
                  <p className="text-xs font-semibold text-slate-100">
                    Wishlist de {listing.player.displayName}
                  </p>
                  <p className="text-[10px] text-slate-500">Mascotes e itens que o vendedor procura receber.</p>
                </div>
              </div>
              {listing.player.pokemonWishlist.length + listing.player.itemWishlist.length > 0 ? (
                <div className="space-y-3">
                  {listing.player.pokemonWishlist.length > 0 && <div>
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">Mascotes</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {listing.player.pokemonWishlist.map(({ pokemonId }) => (
                    <div
                      key={pokemonId}
                      className="flex items-center gap-2 rounded-lg border border-border bg-slate-950/60 px-2 py-1.5"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img loading="lazy" decoding="async"
                        src={getStaticSpriteUrl(pokemonId)}
                        alt=""
                        className="h-8 w-8 shrink-0 object-contain"
                        style={{ imageRendering: "pixelated" }}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-[11px] font-semibold text-slate-200">
                          {getPokemonName(pokemonId)}
                        </span>
                        <span className="text-[9px] text-slate-500">#{pokemonId}</span>
                      </span>
                    </div>
                  ))}
                    </div>
                  </div>}
                  {listing.player.itemWishlist.length > 0 && <div>
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">Itens</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {listing.player.itemWishlist.map(({ itemId, item }) => (
                        <div key={itemId} className="flex items-center gap-2 rounded-lg border border-cyan-400/20 bg-slate-950/60 px-2 py-1.5" title={item.description ?? item.name}>
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden text-lg">
                            {item.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img loading="lazy" decoding="async" src={item.imageUrl} alt="" className="h-full w-full object-contain" />
                            ) : getShopItemEmoji(item.type)}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-[11px] font-semibold text-slate-200">{item.name}</span>
                            <span className="text-[9px] uppercase text-cyan-300/70">{item.rarity}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-slate-500">
                  Este jogador ainda não publicou uma wishlist.
                </p>
              )}
            </div>
          )}

          {/* Price (anúncios normais) */}
          {!isAuction && listing.priceCoins !== null && listing.priceCoins !== undefined && (
            <div className="flex items-center gap-2 rounded-xl bg-[#FFCB05]/10 border border-[#FFCB05]/30 px-4 py-3">
              <Coins size={18} className="text-[#FFCB05]"/>
              <span className="text-xl font-bold text-[#FFCB05]">
                {listing.priceCoins.toLocaleString("pt-BR")} ZC
              </span>
            </div>
          )}
          {!isAuction && listing.priceLigaCash !== null && listing.priceLigaCash !== undefined && (
            <div className="flex items-center gap-2 rounded-xl border border-cyan-400/30 bg-cyan-400/10 px-4 py-3">
              <Coins size={18} className="text-cyan-300"/>
              <span className="text-xl font-bold text-cyan-200">{listing.priceLigaCash.toLocaleString("pt-BR")} LC</span>
            </div>
          )}

          {/* Bloco de leilão */}
          {isAuction && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
                  <Gavel size={13}/> Leilão
                </p>
                <span className={`text-xs font-mono ${auctionTimeLeft === "Encerrado" ? "text-red-400" : "text-amber-300"}`}>
                  <Clock size={10} className="inline mr-0.5"/>
                  {auctionTimeLeft || "…"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-slate-900/60 px-3 py-2">
                  <p className="text-[9px] text-slate-500 uppercase">Lance mínimo</p>
                  <p className="text-sm font-bold text-slate-200">{(listing.minBidCoins ?? 0).toLocaleString("pt-BR")} {auctionCur}</p>
                </div>
                <div className="rounded-lg bg-slate-900/60 px-3 py-2">
                  <p className="text-[9px] text-slate-500 uppercase">Lance atual</p>
                  <p className="text-sm font-bold text-amber-400">
                    {listing.currentBidCoins ? `${listing.currentBidCoins.toLocaleString("pt-BR")} ${auctionCur}` : "Sem lances"}
                  </p>
                </div>
              </div>

              {isTopBidder && listing.status === "ACTIVE" && (
                <p className="text-xs text-green-400 text-center">✓ Você é o maior licitante!</p>
              )}

              {/* Form de lance — visitante, leilão ativo, não é o top bidder */}
              {listing.status === "ACTIVE" && !isOwner && !isTopBidder && (
                <div className="space-y-2 pt-1 border-t border-amber-500/20">
                  <p className="text-[10px] text-slate-500">Mínimo para novo lance: <strong className="text-amber-300">{minNextBid.toLocaleString("pt-BR")} {auctionCur}</strong></p>
                  <div className="flex gap-2">
                    <input
                      type="number" min={minNextBid} inputMode="numeric" pattern="[0-9]*"
                      value={bidAmount}
                      onChange={e => setBidAmount(e.target.value.replace(/\D/g, ""))}
                      placeholder={`${minNextBid} ${auctionCur} ou mais`}
                      className="flex-1 rounded-lg border border-amber-500/30 bg-slate-900 px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-amber-400/60"
                    />
                    <button
                      type="button" disabled={pending || !bidAmount || parseInt(bidAmount) < minNextBid}
                      onClick={handleBid}
                      className="rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-400 hover:bg-amber-500/20 disabled:opacity-40"
                    >
                      <Gavel size={12} className="inline mr-1"/>Dar Lance
                    </button>
                  </div>
                  <p className="text-[9px] text-slate-600">Os ZC são debitados ao dar lance e devolvidos se você for superado.</p>
                </div>
              )}

              {/* Histórico de lances */}
              {(listing.auctionBids ?? []).length > 0 && (
                <div className="space-y-1 pt-2 border-t border-amber-500/20">
                  <p className="text-[10px] text-slate-500 uppercase tracking-wide">Histórico de lances</p>
                  {(listing.auctionBids ?? []).map((b, i) => (
                    <div key={b.id} className={`flex items-center justify-between text-xs ${i === 0 ? "text-amber-300 font-semibold" : "text-slate-500"}`}>
                      <span>{b.player.displayName}</span>
                      <span>{b.amount.toLocaleString("pt-BR")} ZC</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Actions — visitor */}
          {listing.status === "ACTIVE" && !isOwner && (
            <div className="space-y-3">
              {isSale && listing.priceCoins && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => handleBuy("ZC")}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#FFCB05] py-3 text-sm font-bold text-[#1A1A2E] hover:bg-[#FFD700] disabled:opacity-50"
                >
                  <ShoppingCart size={15}/>
                  Comprar por {listing.priceCoins.toLocaleString("pt-BR")} ZC
                </button>
              )}
              {isSale && listing.priceLigaCash && (
                <button type="button" disabled={pending} onClick={() => handleBuy("LC")} className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-400 py-3 text-sm font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50">
                  <ShoppingCart size={15}/> Comprar por {listing.priceLigaCash.toLocaleString("pt-BR")} LC
                </button>
              )}

              {listing.loanEnabled && listing.loanAmountCoins && (
                <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4 space-y-3">
                  <div>
                    <p className="text-sm font-bold text-cyan-200">Solicitar por empréstimo</p>
                    <p className="mt-1 text-xs text-slate-300">
                      Principal: <strong>{listing.loanAmountCoins.toLocaleString("pt-BR")} ZC</strong> · Juros: <strong>{listing.loanInterestPct ?? 0}%</strong> · Total: <strong>{Math.ceil(listing.loanAmountCoins * (100 + (listing.loanInterestPct ?? 0)) / 100).toLocaleString("pt-BR")} ZC</strong>
                    </p>
                    <p className="mt-2 text-[10px] leading-relaxed text-orange-200">Acordo completamente de boa-fé. O sistema registra a dívida e os pagamentos, mas não cobra automaticamente nem garante o recebimento.</p>
                  </div>
                  <textarea value={proposalMsg} onChange={(event) => setProposalMsg(event.target.value)} placeholder="Mensagem ao vendedor (opcional)…" rows={2} className="w-full rounded-lg border border-cyan-500/20 bg-slate-950 px-3 py-2 text-xs text-white outline-none" />
                  <button type="button" disabled={pending} onClick={handleLoanProposal} className="w-full rounded-lg border border-cyan-500/40 bg-cyan-500/10 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-40">
                    Enviar proposta de empréstimo
                  </button>
                </div>
              )}

              {isTrade && (
                <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 space-y-3">
                  <p className="text-sm font-semibold text-blue-400 flex items-center gap-2">
                    <MessageSquare size={13}/> Enviar proposta
                  </p>
                  <div className="flex gap-2 items-center">
                    <Coins size={13} className="text-[#FFCB05] shrink-0"/>
                    <input
                      type="number" min={0} inputMode="numeric" pattern="[0-9]*"
                      value={proposalCoins}
                      onChange={e => setProposalCoins(e.target.value.replace(/\D/g, ""))}
                      placeholder="ZikaCoins (0 = sem ZC)"
                      className="flex-1 rounded-lg border border-border bg-slate-900 px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-blue-500/60"
                    />
                  </div>
                  <div className="flex gap-2 items-center">
                    <Coins size={13} className="text-cyan-300 shrink-0"/>
                    <input
                      type="number" min={0} inputMode="numeric" pattern="[0-9]*"
                      value={proposalLigaCash}
                      onChange={e => setProposalLigaCash(e.target.value.replace(/\D/g, ""))}
                      placeholder="LigaCash (0 = sem LC)"
                      className="flex-1 rounded-lg border border-cyan-500/30 bg-slate-900 px-2 py-1.5 text-xs text-cyan-200 outline-none focus:border-cyan-400/60"
                    />
                  </div>
                  <textarea
                    value={proposalMsg}
                    onChange={e => setProposalMsg(e.target.value)}
                    placeholder="Mensagem para o vendedor (opcional)…"
                    rows={2}
                    className="w-full rounded-lg border border-border bg-slate-900 px-2 py-1.5 text-xs text-slate-200 resize-none outline-none focus:border-blue-500/60 placeholder:text-slate-600"
                  />
                  {/* Items to offer */}
                  <OfferItemsPicker onItemsChange={setOfferedItems} />
                  <button
                    type="button"
                    disabled={pending}
                    onClick={handlePropose}
                    className="w-full rounded-xl border border-blue-500/30 bg-blue-500/10 py-2 text-xs font-semibold text-blue-400 hover:bg-blue-500/20 disabled:opacity-50"
                  >
                    Enviar Proposta
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Inactive badge */}
          {listing.status !== "ACTIVE" && (
            <div className="rounded-xl bg-slate-800/50 py-3 text-center text-sm text-slate-400">
              {listing.status === "SOLD"
                ? "Este item foi vendido."
                : listing.status === "EXPIRED"
                ? "Este anúncio expirou."
                : "Este anúncio foi cancelado."}
            </div>
          )}

          {!isOwner && myProposals.length > 0 && (
            <div className="space-y-2 border-t border-border/40 pt-3">
              <p className="text-sm font-semibold text-slate-200">Suas propostas neste anuncio</p>
              {myProposals.map(p => (
                <div key={p.id} className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">
                      {p.loanRequested
                        ? "Empréstimo solicitado"
                        : [p.coinsOffer > 0 ? `${p.coinsOffer.toLocaleString("pt-BR")} ZC` : "", (p.ligaCashOffer ?? 0) > 0 ? `${(p.ligaCashOffer ?? 0).toLocaleString("pt-BR")} LC` : ""].filter(Boolean).join(" + ") || "Sem moedas"}
                    </span>
                    <span className={`text-[10px] font-semibold ${PROPOSAL_STATUS_COLOR[p.status] ?? "text-slate-400"}`}>
                      {PROPOSAL_STATUS_LABEL[p.status] ?? p.status}
                    </span>
                  </div>
                  {p.itemsOffer && p.itemsOffer.length > 0 && (
                    <ProposalItemsInline items={p.itemsOffer} />
                  )}
                  {p.message && (
                    <p className="text-xs text-slate-400 italic">&quot;{p.message}&quot;</p>
                  )}
                  {p.status === "PENDING" && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-[10px] text-slate-500">
                        Itens e ZC desta proposta ficam reservados ate ela ser aceita, recusada ou cancelada.
                      </p>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => handleReject(p.id)}
                        className="shrink-0 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-[10px] font-semibold text-red-400 hover:bg-red-500/20 disabled:opacity-50"
                      >
                        Cancelar proposta
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Owner: proposals */}
          {isOwner && listing.proposals.length > 0 && (
            <div className="space-y-2 border-t border-border/40 pt-3">
              <p className="text-sm font-semibold text-slate-200">
                Propostas recebidas ({pendingProposals.length} pendentes)
              </p>
              {listing.proposals.map(p => (
                <div key={p.id} className="rounded-xl border border-border bg-slate-900/50 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-300">{p.proposer.displayName}</p>
                    <span className={`text-[10px] font-semibold ${PROPOSAL_STATUS_COLOR[p.status] ?? "text-slate-400"}`}>
                      {PROPOSAL_STATUS_LABEL[p.status] ?? p.status}
                    </span>
                  </div>
                  {p.coinsOffer > 0 && (
                    <p className="text-sm text-[#FFCB05] flex items-center gap-1">
                      <Coins size={12}/>{p.coinsOffer.toLocaleString("pt-BR")} ZC
                    </p>
                  )}
                  {(p.ligaCashOffer ?? 0) > 0 && (
                    <p className="text-sm text-cyan-300 flex items-center gap-1">
                      <Coins size={12}/>{(p.ligaCashOffer ?? 0).toLocaleString("pt-BR")} LC
                    </p>
                  )}
                  {p.loanRequested && (
                    <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100">
                      Empréstimo de {(listing.loanAmountCoins ?? 0).toLocaleString("pt-BR")} ZC a {listing.loanInterestPct ?? 0}% · total devido {Math.ceil((listing.loanAmountCoins ?? 0) * (100 + (listing.loanInterestPct ?? 0)) / 100).toLocaleString("pt-BR")} ZC.
                      <p className="mt-1 text-[10px] text-orange-200">Ao aceitar, o item é transferido sem pagamento imediato. Cobrança não automática.</p>
                    </div>
                  )}
                  {p.itemsOffer && p.itemsOffer.length > 0 && (
                    <ProposalItemsInline items={p.itemsOffer} />
                  )}
                  {p.message && (
                    <p className="text-xs text-slate-400 italic">&quot;{p.message}&quot;</p>
                  )}
                  {p.status === "PENDING" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => handleAccept(p.id)}
                        className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-green-500/10 border border-green-500/30 py-1.5 text-xs font-semibold text-green-400 hover:bg-green-500/20 disabled:opacity-50"
                      >
                        <Check size={11}/> Aceitar
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => handleReject(p.id)}
                        className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-red-500/10 border border-red-500/30 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <X size={11}/> Recusar
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Owner: edit + manage */}
          {isOwner && listing.status === "ACTIVE" && (
            <div className="border-t border-border/40 pt-3 space-y-3">
              {!editMode ? (
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handleOpenEdit}
                    className="rounded-lg border border-[#FFCB05]/30 bg-[#FFCB05]/10 px-3 py-1.5 text-xs font-semibold text-[#FFCB05] hover:bg-[#FFCB05]/20"
                  >
                    ✏️ Editar anúncio
                  </button>
                  <Link href="/bazar/meu-bazar" className="text-xs text-slate-500 hover:text-slate-300 underline">
                    Meus anúncios →
                  </Link>
                </div>
              ) : (
                <div className="rounded-xl border border-[#FFCB05]/20 bg-[#FFCB05]/5 p-4 space-y-3">
                  <p className="text-xs font-semibold text-[#FFCB05]">✏️ Editar anúncio</p>

                  <label className="flex items-start gap-2 rounded-xl border border-amber-300/25 bg-amber-400/5 p-3 text-xs text-amber-100">
                    <input type="checkbox" checked={editRenewPremium} onChange={(event) => setEditRenewPremium(event.target.checked)} className="mt-0.5 accent-amber-400"/>
                    <span><strong>Destacar novamente por 6 horas</strong><span className="mt-0.5 block text-[10px] text-amber-100/65">Custa 100 ZC e reinicia o período do destaque a partir de agora.</span></span>
                  </label>

                  {/* Tipo de anúncio */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400 uppercase tracking-wide">Tipo de anúncio</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([["SALE", "Venda"], ["SALE_OR_TRADE", "Venda/Troca"], ["AUCTION", "Leilão"]] as const).map(([value, label]) => {
                        const active = editType === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            disabled={Boolean(listing.currentBidPlayerId)}
                            onClick={() => setEditType(value)}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                              active ? "border-[#FFCB05]/60 bg-[#FFCB05]/15 text-[#FFCB05]" : "border-border bg-slate-900 text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    {Boolean(listing.currentBidPlayerId) && (
                      <p className="text-[10px] text-amber-400">Este leilão já recebeu lances e não pode mudar de tipo.</p>
                    )}
                  </div>

                  {editType === "AUCTION" ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wide">Lance mínimo (ZC)</label>
                        <input
                          type="number" min={1} inputMode="numeric" pattern="[0-9]*"
                          value={editMinBid}
                          disabled={Boolean(listing.currentBidPlayerId)}
                          onChange={e => setEditMinBid(e.target.value.replace(/\D/g, ""))}
                          placeholder="Ex.: 500"
                          className="w-full rounded-lg border border-border bg-slate-900 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-[#FFCB05]/60 disabled:opacity-40"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wide">Duração</label>
                        <select
                          value={editAuctionDuration}
                          onChange={e => setEditAuctionDuration(e.target.value as "12h" | "1d")}
                          className="w-full rounded-lg border border-border bg-slate-900 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-[#FFCB05]/60"
                        >
                          <option value="12h">12 horas</option>
                          <option value="1d">1 dia</option>
                        </select>
                      </div>
                      <p className="col-span-2 text-[10px] text-slate-500">Ao converter para leilão, o prazo recomeça a partir de agora.</p>
                    </div>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wide">Preço em ZC</label>
                        <input
                          type="number" min={0} inputMode="numeric" pattern="[0-9]*"
                          value={editPrice}
                          onChange={e => setEditPrice(e.target.value.replace(/\D/g, ""))}
                          placeholder="Ex: 2500"
                          className="w-full rounded-lg border border-border bg-slate-900 px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-[#FFCB05]/60"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-slate-400 uppercase tracking-wide">Preço em LC</label>
                        <input
                          type="number" min={0} inputMode="numeric" pattern="[0-9]*"
                          value={editPriceLc}
                          onChange={e => setEditPriceLc(e.target.value.replace(/\D/g, ""))}
                          placeholder="Ex: 250"
                          className="w-full rounded-lg border border-cyan-500/30 bg-slate-900 px-3 py-1.5 text-xs text-cyan-200 outline-none focus:border-cyan-400/60"
                        />
                      </div>
                      <p className="sm:col-span-2 text-[10px] text-slate-500">{editType === "SALE" ? "Preencha ao menos uma moeda; o comprador escolhe como pagar." : "Deixe ambos vazios para somente troca. O comprador escolhe a moeda quando houver preço."}</p>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400 uppercase tracking-wide">Descrição</label>
                    <textarea
                      value={editDesc}
                      onChange={e => setEditDesc(e.target.value)}
                      rows={2}
                      placeholder="Descreva seu anúncio…"
                      className="w-full rounded-lg border border-border bg-slate-900 px-3 py-1.5 text-xs text-slate-200 resize-none outline-none focus:border-[#FFCB05]/60 placeholder:text-slate-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400 uppercase tracking-wide">Procuro (troca)</label>
                    <textarea
                      value={editWanted}
                      onChange={e => setEditWanted(e.target.value)}
                      rows={2}
                      placeholder="O que você aceita em troca…"
                      className="w-full rounded-lg border border-border bg-slate-900 px-3 py-1.5 text-xs text-slate-200 resize-none outline-none focus:border-[#FFCB05]/60 placeholder:text-slate-600"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={handleSaveEdit}
                      className="flex-1 rounded-lg bg-[#FFCB05] py-2 text-xs font-bold text-[#1A1A2E] hover:bg-[#FFD700] disabled:opacity-50"
                    >
                      Salvar alterações
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditMode(false)}
                      className="rounded-lg border border-border px-4 py-2 text-xs text-slate-400 hover:text-slate-200"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── OfferItemsPicker (itens + mascotes) ──────────────────────────────────────

interface InventoryShopItem {
  inventoryId: string; shopItemId: string; type: string;
  name: string; description: string | null; imageUrl: string | null;
  rarity: string; shopPrice: number; quantity: number; equipped: boolean;
}
// Chave de seleção única por oferta: mascote pelo id; ovo por tipo + bônus de
// raridade (para distinguir "ovo com chance aumentada" de "ovo sem nada");
// demais itens pelo tipo.
function offerItemKey(i: ProposalOfferedItem) {
  return directOfferItemKey(i);
}

interface InventoryData {
  eggs: Array<{type: string; count: number; bonus: number; season: number}>;
  foods: Array<{type: string; quantity: number}>;
  mascots: Array<{
    id: string;
    pokemonId: number;
    isShiny: boolean;
    nickname: string | null;
    level: number;
    bazarListed: boolean;
    isEquipped: boolean;
    arenaState: string;
    personality?: string | null;
    statForce: number;
    statAgility: number;
    statCharisma: number;
    statInstinct: number;
    statVitality: number;
    battleWins: number;
  }>;
  inventoryItems: InventoryShopItem[];
}

type OfferCategory = "ALL" | "MASCOT" | "EGG" | "FOOD" | "ITEM";

function OfferItemsPicker({ onItemsChange, resetSignal = 0 }: { onItemsChange: (items: ProposalOfferedItem[]) => void; resetSignal?: number }) {
  const [inventory, setInventory] = useState<InventoryData | null>(null);
  const [selected, setSelected] = useState<ProposalOfferedItem[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<OfferCategory>("ALL");

  const TRADEABLE = new Set<string>(CONSUMABLE_SHOP_ITEM_TYPES);

  const loadInventory = useCallback(async () => {
    const res = await fetch("/api/bazar/inventory", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json() as { eggs?: Array<{type: string; hatchRarityBonusPct?: number; season: number}>; foods?: Array<{type: string; quantity: number}>; mascots?: InventoryData["mascots"]; inventoryItems?: InventoryShopItem[] };
      const eggGroups: Record<string, { type: string; bonus: number; season: number; count: number }> = {};
      for (const egg of (data.eggs ?? [])) {
        const bonus = egg.hatchRarityBonusPct ?? 0;
        const key = `${egg.type}#${bonus}#${egg.season}`;
        if (!eggGroups[key]) eggGroups[key] = { type: egg.type, bonus, season: egg.season, count: 0 };
        eggGroups[key].count += 1;
      }
      setInventory({
        eggs: Object.values(eggGroups).sort((a, b) => a.type.localeCompare(b.type) || b.bonus - a.bonus || a.season - b.season),
        foods: data.foods ?? [],
        mascots: (data.mascots ?? []).filter(m => !m.bazarListed && !m.isEquipped && m.arenaState === "FREE"),
        inventoryItems: (data.inventoryItems ?? []).filter(i => TRADEABLE.has(i.type)),
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-carrega o inventário na primeira montagem do editor.
  useEffect(() => { loadInventory(); }, [loadInventory]);

  // Limpa a seleção quando o pai sinaliza (após salvar/cancelar).
  useEffect(() => {
    if (resetSignal === 0) return;
    setSelected([]);
    onItemsChange([]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  const toggleItem = (item: ProposalOfferedItem) => {
    const key = offerItemKey(item);
    setSelected(prev => {
      const exists = prev.find(i => offerItemKey(i) === key);
      const next = exists ? prev.filter(i => offerItemKey(i) !== key) : [...prev, item];
      onItemsChange(next);
      return next;
    });
  };

  const updateQty = (key: string, qty: number) => {
    setSelected(prev => {
      const next = prev.map(i => offerItemKey(i) === key && !i.mascotId ? { ...i, quantity: Math.max(1, qty) } : i);
      onItemsChange(next);
      return next;
    });
  };

  const EGG_LABELS: Record<string, string> = {
    COMMON:"Ovo Comum",RARE:"Ovo Raro",SPECIAL:"Ovo Especial",EVENT:"Ovo de Evento",CELESTIAL:"Ovo Celestial",
    EGG_GEN1:"Ovo Gen 1",EGG_GEN2:"Ovo Gen 2",EGG_GEN3:"Ovo Gen 3",EGG_GEN4:"Ovo Gen 4",
    EGG_GEN5:"Ovo Gen 5",EGG_GEN6:"Ovo Gen 6",EGG_GEN7:"Ovo Gen 7",EGG_GEN8:"Ovo Gen 8",EGG_GEN9:"Ovo Gen 9",
  };

  const selectedKeys = new Set(selected.map(offerItemKey));
  const query = search.trim().toLowerCase();
  const matches = (text: string) => !query || text.toLowerCase().includes(query);
  const showCat = (cat: OfferCategory) => category === "ALL" || category === cat;
  const visibleMascots = (inventory?.mascots ?? []).filter((m) => {
    if (!query) return true;
    const pokeName = getPokemonName(m.pokemonId);
    const name = m.nickname ?? pokeName;
    return (
      name.toLowerCase().includes(query) ||
      pokeName.toLowerCase().includes(query) ||
      String(m.pokemonId).includes(query) ||
      shortMascotCode(m.id).toLowerCase().includes(query)
    );
  });
  const EGG_LABELS_FILTER: Record<string, string> = {
    COMMON:"Ovo Comum",RARE:"Ovo Raro",SPECIAL:"Ovo Especial",EVENT:"Ovo de Evento",CELESTIAL:"Ovo Celestial",
    EGG_GEN1:"Ovo Gen 1",EGG_GEN2:"Ovo Gen 2",EGG_GEN3:"Ovo Gen 3",EGG_GEN4:"Ovo Gen 4",
    EGG_GEN5:"Ovo Gen 5",EGG_GEN6:"Ovo Gen 6",EGG_GEN7:"Ovo Gen 7",EGG_GEN8:"Ovo Gen 8",EGG_GEN9:"Ovo Gen 9",
  };
  const visibleEggs = (inventory?.eggs ?? []).filter((e) => matches(EGG_LABELS_FILTER[e.type] ?? e.type));
  const visibleFoods = (inventory?.foods ?? []).filter((f) => f.quantity > 0 && matches(f.type === "FOOD" ? "Comida de Mascote" : "Doce de Mascote"));
  const visibleItems = (inventory?.inventoryItems ?? []).filter((i) => matches(i.name) || matches(i.type));

  const CATEGORIES: Array<{ key: OfferCategory; label: string; count: number }> = [
    { key: "ALL", label: "Tudo", count: visibleMascots.length + visibleEggs.length + visibleFoods.length + visibleItems.length },
    { key: "MASCOT", label: "🐾 Mascotes", count: visibleMascots.length },
    { key: "EGG", label: "🥚 Ovos", count: visibleEggs.length },
    { key: "FOOD", label: "🍖 Comida", count: visibleFoods.length },
    { key: "ITEM", label: "✨ Itens", count: visibleItems.length },
  ];

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs text-slate-400">Também ofereço (opcional):</label>
        {selected.length > 0 && (
          <button type="button" onClick={() => { setSelected([]); onItemsChange([]); }} className="text-[10px] text-red-300 underline">Limpar seleção</button>
        )}
      </div>

      {inventory && (
        <>
          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar item, mascote, apelido ou número..."
              className="w-full rounded-lg border border-border bg-slate-950 py-1.5 pl-7 pr-2 text-[11px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-[#FFCB05]/50"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button key={c.key} type="button" onClick={() => setCategory(c.key)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors ${category === c.key ? "bg-[#FFCB05] text-slate-950" : "border border-border bg-slate-950/60 text-slate-400 hover:text-white"}`}>
                {c.label} <span className="opacity-70">{c.count}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {inventory && (
        <div className="rounded-xl border border-border/40 bg-slate-900/50 p-2 space-y-3 max-h-64 overflow-y-auto">

          {/* Mascotes disponíveis */}
          {showCat("MASCOT") && inventory.mascots.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">🐾 Mascotes</p>
                <span className="text-[9px] text-slate-600">{visibleMascots.length}/{inventory.mascots.length}</span>
              </div>
              {visibleMascots.map(m => {
                const pokeName = getPokemonName(m.pokemonId);
                const name = m.nickname ?? pokeName;
                const label = `${name} Nv.${m.level}`;
                const sel = selectedKeys.has(m.id);
                return (
                  <button key={m.id} type="button"
                    onClick={() => toggleItem({
                      type: "MASCOT_OFFER", quantity: 1,
                      displayName: label,
                      mascotId: m.id,
                      pokemonId: m.pokemonId,
                      level: m.level,
                      personality: m.personality,
                      statForce: m.statForce,
                      statAgility: m.statAgility,
                      statCharisma: m.statCharisma,
                      statInstinct: m.statInstinct,
                      statVitality: m.statVitality,
                    })}
                    className={`w-full text-left text-[11px] rounded-lg px-2 py-2 transition-colors flex items-center gap-2 ${sel ? "bg-[#FFCB05]/20 text-[#FFCB05]" : "text-slate-400 hover:bg-slate-800"}`}>
                    {/* Static sprite — no GIF */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img loading="lazy" decoding="async" src={mascotThumb(m)} alt="" className="h-6 w-6 object-contain shrink-0" style={{ imageRendering: "pixelated" }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{label}<span className="ml-1 font-mono text-[9px] text-[#FFCB05]">#{shortMascotCode(m.id)}</span></span>
                      <span className="mt-0.5 block truncate text-[9px] text-slate-500">
                        For {m.statForce} · Agi {m.statAgility} · Vit {m.statVitality} · Ins {m.statInstinct} · Car {m.statCharisma}
                      </span>
                      <span className="block text-[9px] text-slate-600">
                        Vitorias: {m.battleWins}{m.personality ? ` · ${PERSONALITY_LABEL[m.personality] ?? m.personality}` : ""}
                      </span>
                    </span>
                    {sel && <span className="ml-auto text-[9px]">✓ selecionado</span>}
                  </button>
                );
              })}
              {visibleMascots.length === 0 && (
                <p className="rounded-lg border border-border/40 bg-slate-950/50 px-2 py-2 text-center text-[11px] text-slate-600">
                  Nenhum mascote encontrado nessa busca.
                </p>
              )}
            </div>
          )}

          {/* Ovos */}
          {showCat("EGG") && visibleEggs.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide px-1">🥚 Ovos</p>
              {visibleEggs.map(egg => {
                const baseLabel = EGG_LABELS[egg.type] ?? egg.type;
                const label = `${baseLabel} T${egg.season}${egg.bonus > 0 ? ` ★+${egg.bonus}% raridade` : ""}`;
                const key = directOfferItemKey({ type: egg.type, eggBonusPct: egg.bonus, eggSeason: egg.season });
                const sel = selected.find(i => offerItemKey(i) === key && !i.mascotId);
                return (
                  <div key={key} className="flex items-center gap-2">
                    <button type="button"
                      onClick={() => toggleItem({ type: egg.type, quantity: 1, displayName: label, eggBonusPct: egg.bonus, eggSeason: egg.season })}
                      className={`flex-1 text-left text-[11px] rounded-lg px-2 py-1 transition-colors ${sel ? "bg-[#FFCB05]/20 text-[#FFCB05]" : "text-slate-400 hover:bg-slate-800"}`}>
                      🥚 {baseLabel} <SeasonTag season={egg.season} />{egg.bonus > 0 && <span className="ml-1 text-amber-300 font-black">★+{egg.bonus}%</span>} ({egg.count})
                    </button>
                    {sel && (
                      <input type="number" min={1} max={egg.count} inputMode="numeric" pattern="[0-9]*"
                        value={sel.quantity}
                        onChange={e => updateQty(key, parseInt(e.target.value.replace(/\D/g, ""))||1)}
                        className="w-14 rounded border border-border bg-slate-950 px-1.5 py-0.5 text-[11px] text-center text-slate-200 outline-none" />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Comida/Doces */}
          {showCat("FOOD") && visibleFoods.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide px-1">🍖 Comida</p>
              {visibleFoods.map(food => {
                const label = food.type === "FOOD" ? "Comida de Mascote" : "Doce de Mascote";
                const foodKey = `${food.type}#0`;
                const sel = selected.find(i => i.type === food.type && !i.mascotId);
                return (
                  <div key={food.type} className="flex items-center gap-2">
                    <button type="button"
                      onClick={() => toggleItem({ type: food.type, quantity: 1, displayName: label })}
                      className={`flex-1 text-left text-[11px] rounded-lg px-2 py-1 transition-colors ${sel ? "bg-[#FFCB05]/20 text-[#FFCB05]" : "text-slate-400 hover:bg-slate-800"}`}>
                      {food.type === "FOOD" ? "🍖" : "🍬"} {label} ({food.quantity})
                    </button>
                    {sel && (
                      <input type="number" min={1} max={food.quantity} inputMode="numeric" pattern="[0-9]*"
                        value={sel.quantity}
                        onChange={e => updateQty(foodKey, parseInt(e.target.value.replace(/\D/g, ""))||1)}
                        className="w-14 rounded border border-border bg-slate-950 px-1.5 py-0.5 text-[11px] text-center text-slate-200 outline-none" />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Itens do inventário com dados do shop (buffs, tickets) */}
          {showCat("ITEM") && visibleItems.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide px-1">✨ Itens Especiais</p>
              {visibleItems.map(item => {
                const key = directOfferItemKey(item);
                const sel = selectedKeys.has(key);
                const emoji = getShopItemEmoji(item.type);
                return (
                  <div key={key} className="flex items-center gap-2">
                    <button type="button"
                      onClick={() => toggleItem(toDirectInventoryOffer(item))}
                      className={`flex-1 text-left text-[11px] rounded-lg px-2 py-1.5 transition-colors flex items-center gap-2 ${sel ? "bg-[#FFCB05]/20 text-[#FFCB05]" : "text-slate-400 hover:bg-slate-800"}`}>
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img loading="lazy" decoding="async" src={item.imageUrl} alt="" className="h-5 w-5 object-contain shrink-0" />
                      ) : (
                        <span>{emoji}</span>
                      )}
                      <span className="truncate">{item.name}</span>
                      <span className="ml-auto text-[9px] text-slate-500 shrink-0">×{item.quantity}</span>
                    </button>
                    {sel && (
                      <input type="number" min={1} max={item.quantity} inputMode="numeric" pattern="[0-9]*"
                        value={selected.find(i => offerItemKey(i) === key)?.quantity ?? 1}
                        onChange={e => updateQty(key, parseInt(e.target.value.replace(/\D/g, ""))||1)}
                        className="w-14 rounded border border-border bg-slate-950 px-1.5 py-0.5 text-[11px] text-center text-slate-200 outline-none" />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {visibleMascots.length === 0 && visibleEggs.length === 0 && visibleFoods.length === 0 && visibleItems.length === 0 && (
            <p className="text-center text-[11px] text-slate-600 py-2">{query || category !== "ALL" ? "Nada encontrado com esse filtro/busca." : "Nenhum item disponível para oferecer."}</p>
          )}
        </div>
      )}

      {selected.length > 0 && (
        <p className="text-[10px] text-slate-500">
          Oferecendo: {selected.map(i => i.displayName).join(", ")}
        </p>
      )}
    </div>
  );
}
