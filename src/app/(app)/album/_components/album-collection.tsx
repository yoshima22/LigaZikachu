"use client";

import Image from "next/image";
import { Gift, Star, X } from "lucide-react";

function capitalize(str: string) {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1).replace(/-/g, " ");
}
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { toggleFavoriteSticker, sendStickerGift } from "../actions";

const RARITY_COLORS: Record<string, string> = {
  COMMON:    "border-slate-700",
  UNCOMMON:  "border-[#7AC74C]/50",
  RARE:      "border-[#6390F0]/50",
  EPIC:      "border-[#735797]/60",
  LEGENDARY: "border-[#FFCB05]/60"
};
const RARITY_GLOW: Record<string, string> = {
  COMMON:    "",
  UNCOMMON:  "",
  RARE:      "shadow-[0_0_12px_rgba(99,144,240,0.2)]",
  EPIC:      "shadow-[0_0_15px_rgba(115,87,151,0.3)]",
  LEGENDARY: "shadow-[0_0_20px_rgba(255,203,5,0.3)]"
};

interface Card {
  id: string;
  nationalId: number;
  displayName: string;
  imageUrl: string | null;
  rarity: string;
  generation: number;
  types: string[];
  hasMascot?: boolean;
}

interface OwnedInfo {
  cardId: string;
  quantity: number;
  isFavorite: boolean;
}

interface Props {
  cards: Card[];
  ownedMap: Record<string, OwnedInfo>;
  generations: number[];
  selectedGen: number | null;
  approvedPlayers?: { id: string; displayName: string }[];
  /** Quando definido, o álbum mostrado é de outro jogador (só leitura). */
  viewing?: { id: string; name: string } | null;
  /** Minhas repetidas (cardId → quantidade), usadas no modo de visualização. */
  myDuplicates?: Record<string, number>;
  /** Envios restantes no mês (null = sem limite). */
  giftsLeft?: number | null;
  giftLimit?: number;
}

export function AlbumCollection({ cards, ownedMap, selectedGen, approvedPlayers = [], viewing = null, myDuplicates = {}, giftsLeft = null, giftLimit = 10 }: Props) {
  const [pending, startTransition] = useTransition();
  const [favLoading, setFavLoading] = useState<string | null>(null);
  const [giftCard, setGiftCard] = useState<Card | null>(null);
  const [giftTargetId, setGiftTargetId] = useState("");
  const [sentHere, setSentHere] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ kind: "ok" | "limit"; card?: Card; to?: string } | null>(null);
  const sentCount = Object.values(sentHere).reduce((a, b) => a + b, 0);
  const left = giftsLeft === null ? null : Math.max(0, giftsLeft - sentCount);
  const openGift = (card: Card, targetId: string) => {
    if (left === 0) { setResult({ kind: "limit" }); return; }
    setGiftCard(card);
    setGiftTargetId(targetId);
  };
  const giftableMissing = viewing
    ? cards.filter((c) => !ownedMap[c.id] && (myDuplicates[c.id] ?? 0) >= 2 && !sentHere[c.id]).length
    : 0;

  const handleFavorite = (cardId: string) => {
    setFavLoading(cardId);
    startTransition(async () => {
      try {
        const result = await toggleFavoriteSticker(cardId);
        if (result.error) toast.error(result.error);
      } catch { toast.error("Erro ao atualizar favorito."); }
      finally { setFavLoading(null); }
    });
  };

  const handleSendGift = () => {
    if (!giftCard || !giftTargetId) { toast.error("Selecione um destinatário."); return; }
    startTransition(async () => {
      try {
        const result = await sendStickerGift(giftCard.id, giftTargetId);
        if (result.error) {
          if (result.error.startsWith("Limite")) { setGiftCard(null); setResult({ kind: "limit" }); }
          else toast.error(result.error);
          return;
        }
        const to = approvedPlayers.find((p) => p.id === giftTargetId)?.displayName ?? viewing?.name;
        setSentHere((prev) => ({ ...prev, [giftCard.id]: (prev[giftCard.id] ?? 0) + 1 }));
        setResult({ kind: "ok", card: giftCard, to });
        setGiftCard(null);
        setGiftTargetId("");
      } catch { toast.error("Erro ao enviar."); }
    });
  };

  return (
    <>
    {/* Modal de enviar figurinha */}
    {giftCard && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-white">Enviar figurinha</h3>
            <button type="button" onClick={() => setGiftCard(null)} className="text-slate-400 hover:text-white"><X size={18} /></button>
          </div>
          <p className="text-sm text-slate-400">
            Enviar <span className="font-semibold text-white">{giftCard.displayName}</span> para um colega via Caixa de Presentes.
          </p>
          <label className="space-y-1 text-xs text-slate-400 block">
            <span>Destinatário</span>
            <select value={giftTargetId} onChange={(e) => setGiftTargetId(e.target.value)}
              className="w-full rounded-lg border border-border bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-[#FFCB05]">
              <option value="">Selecione</option>
              {approvedPlayers.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
            </select>
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={!giftTargetId || pending} onClick={handleSendGift}
              className="flex-1 rounded-lg bg-[#FFCB05] py-2 text-sm font-semibold text-[#1A1A2E] hover:bg-[#FFD700] disabled:opacity-50">
              Enviar
            </button>
            <button type="button" onClick={() => setGiftCard(null)} className="flex-1 rounded-lg border border-border py-2 text-sm text-slate-300">
              Cancelar
            </button>
          </div>
        </div>
      </div>
    )}

    {result && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => setResult(null)}>
        <div className="w-full max-w-sm rounded-2xl border border-border bg-slate-900 p-6 text-center space-y-3" onClick={(e) => e.stopPropagation()}>
          {result.kind === "ok" ? (
            <>
              {result.card?.imageUrl && (
                <div className="relative mx-auto h-24 w-24 rounded-xl border border-[#FFCB05]/40 bg-[#FFCB05]/10">
                  <Image src={result.card.imageUrl} alt={result.card.displayName} fill className="object-contain p-2" sizes="96px" unoptimized />
                </div>
              )}
              <h3 className="font-semibold text-[#7AC74C]">Figurinha enviada! 🎉</h3>
              <p className="text-sm text-slate-300">
                <span className="font-semibold text-white">{capitalize(result.card?.displayName ?? "")}</span> foi para a Caixa de Presentes de{" "}
                <span className="font-semibold text-white">{result.to}</span>.
              </p>
              {left !== null && (
                <p className="text-xs text-slate-400">Envios restantes este mes: <span className="font-bold text-white">{left}/{giftLimit}</span></p>
              )}
            </>
          ) : (
            <>
              <h3 className="font-semibold text-red-300">Limite mensal atingido</h3>
              <p className="text-sm text-slate-300">
                Voce ja enviou as {giftLimit} figurinhas permitidas neste mes. O limite zera no dia 1.
              </p>
            </>
          )}
          <button type="button" onClick={() => setResult(null)} className="w-full rounded-lg bg-[#FFCB05] py-2 text-sm font-semibold text-[#1A1A2E] hover:bg-[#FFD700]">
            OK
          </button>
        </div>
      </div>
    )}

    <div className="space-y-4">
      {viewing && left === 0 && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          Voce ja enviou as {giftLimit} figurinhas do mes — novos envios liberam no dia 1.
        </div>
      )}
      {viewing && left !== 0 && giftableMissing > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#FFCB05]/40 bg-[#FFCB05]/10 px-4 py-3 text-sm text-[#FFE680]">
          <Gift size={16} className="shrink-0" />
          <span>
            Voce pode dar <span className="font-bold text-white">{giftableMissing}</span> figurinha(s) que faltam para {viewing.name} nesta pagina — toque em <b>Enviar</b> na carta.
            {left !== null && <span className="text-xs text-[#FFE680]/70"> ({left}/{giftLimit} envios restantes no mes)</span>}
          </span>
        </div>
      )}
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-200">
          {selectedGen ? `Geração ${selectedGen}` : "Todos os Pokémon"}
          <span className="ml-2 text-sm font-normal text-slate-500">
            ({Object.keys(ownedMap).filter((id) => cards.some((c) => c.id === id)).length}/{cards.length})
          </span>
        </h2>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10">
        {cards.map((card) => {
          const owned = ownedMap[card.id];
          const isDuplicate = !viewing && owned && owned.quantity > 1;
          // Modo visita: repetida minha que falta pra ele (descontando o que já enviei agora).
          const myDup = (myDuplicates[card.id] ?? 0) - (sentHere[card.id] ?? 0);
          const canGiftToViewed = Boolean(viewing && !owned && myDup >= 2 && !sentHere[card.id]);
          const discoveredByMascot = Boolean(card.hasMascot);
          const visible = Boolean(owned || discoveredByMascot || (viewing && (myDuplicates[card.id] ?? 0) > 0));

          return (
            <div
              key={card.id}
              className={`relative rounded-xl border bg-slate-950/60 overflow-hidden transition-all ${
                owned
                  ? `${RARITY_COLORS[card.rarity]} ${RARITY_GLOW[card.rarity]}`
                  : discoveredByMascot
                    ? "border-cyan-400/40 bg-cyan-950/10 opacity-85"
                    : canGiftToViewed
                      ? "border-dashed border-[#FFCB05]/60 bg-[#FFCB05]/5"
                      : viewing
                        ? "border-slate-700 bg-slate-900/80"
                        : "border-slate-800 opacity-40 grayscale"
              }`}
            >
              {/* Número da Pokédex */}
              <p className="px-1 pt-1 text-center text-[9px] font-semibold text-slate-500">
                #{String(card.nationalId).padStart(3, "0")}
              </p>

              <div className="aspect-square relative">
                {card.imageUrl ? (
                  <Image
                    src={card.imageUrl}
                    alt={visible ? card.displayName : "Pokémon não descoberto"}
                    fill
                    className={`object-contain p-1 ${visible ? "" : viewing ? "brightness-0 opacity-70 drop-shadow-[0_0_1px_rgba(148,163,184,0.8)]" : "brightness-0 invert opacity-40"}`}
                    sizes="120px"
                    unoptimized
                  />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <p className="font-pixel text-[10px] text-slate-600">?</p>
                  </div>
                )}

                {discoveredByMascot && !owned && (
                  <span className="absolute right-1 top-1 rounded-full border border-cyan-400/40 bg-cyan-400/15 px-1.5 py-0.5 text-[8px] font-bold uppercase text-cyan-200">
                    Mascote
                  </span>
                )}

                {canGiftToViewed && viewing && (
                  <button
                    type="button"
                    title={`Enviar para ${viewing.name} (voce tem ×${myDup})`}
                    onClick={() => openGift(card, viewing.id)}
                    className="absolute inset-0 flex items-end justify-center pb-1"
                  >
                    <span className="flex items-center gap-1 rounded-full border border-[#FFCB05]/50 bg-[#1A1A2E]/90 px-2 py-0.5 text-[9px] font-bold text-[#FFCB05]">
                      <Gift size={10} /> Enviar
                    </span>
                  </button>
                )}

                {viewing && sentHere[card.id] && !owned && (
                  <span className="absolute inset-x-0 bottom-1 mx-auto w-fit rounded-full bg-[#7AC74C]/20 px-2 py-0.5 text-[9px] font-bold text-[#7AC74C]">
                    Enviada ✓
                  </span>
                )}

                {owned && !viewing && (
                  <button
                    type="button"
                    disabled={pending && favLoading === card.id}
                    onClick={() => handleFavorite(card.id)}
                    className="absolute bottom-1 left-1 text-slate-600 hover:text-[#FFCB05] transition-colors"
                  >
                    <Star size={13} className={owned.isFavorite ? "fill-[#FFCB05] text-[#FFCB05]" : ""} />
                  </button>
                )}

                {isDuplicate && (
                  <button
                    type="button"
                    title={`Enviar duplicata (×${owned.quantity})`}
                    onClick={() => openGift(card, "")}
                    className="absolute bottom-1 right-1 flex items-center gap-0.5 rounded-full bg-[#FFCB05]/20 border border-[#FFCB05]/40 px-1.5 py-0.5 text-[9px] font-bold text-[#FFCB05] hover:bg-[#FFCB05]/40"
                  >
                    ×{owned.quantity} <Gift size={10} />
                  </button>
                )}
              </div>
              <div className="px-1 pb-1 text-center">
                <p className="truncate text-[9px] text-slate-300 leading-tight">
                  {visible || viewing ? capitalize(card.displayName) : "???"}
                </p>
                {viewing && !owned && (
                  <p className="mt-0.5 text-[8px] font-semibold uppercase text-red-300/80">Falta</p>
                )}
                {owned && discoveredByMascot && (
                  <p className="mt-0.5 truncate text-[8px] text-cyan-300">Figurinha + mascote</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
    </>
  );
}
