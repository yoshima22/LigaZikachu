import { redirect } from "next/navigation";
import Link from "next/link";
import { Gift, Ticket } from "lucide-react";
import { GiftStatus, GiftType, type ShopItemType } from "@prisma/client";
import { getAppSession } from "@/lib/session";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge, type BadgeVariant } from "@/components/ui/status-badge";
import { prisma } from "@/lib/prisma";
import { GiftClaimButton, ClaimAllGiftsButton } from "./_components/GiftClaimButton";
import { JohtoPrizeSection, type JohtoGiftView } from "./_components/johto-prize-section";
import { WeeklyBoxSection } from "./_components/weekly-box-section";
import type { WeeklyBoxView } from "@/lib/weekly-box-popup";
import { isJohtoBoxTier } from "@/lib/johto-reward-boxes";
import { WEEKLY_BOX_KIND } from "@/lib/weekly-league-prizes";

export const dynamic = "force-dynamic";

const giftStatusMap: Record<GiftStatus, { label: string; variant: BadgeVariant }> = {
  UNCLAIMED: { label: "Disponivel", variant: "pending" },
  CLAIMED: { label: "Recebido", variant: "success" },
  EXPIRED: { label: "Expirado", variant: "warning" }
};

const giftTypeLabels: Record<GiftType, string> = {
  BOOSTER_CODE: "Codigo de booster",
  BADGE: "Insignia",
  ACHIEVEMENT: "Conquista",
  CUSTOM: "Presente",
  STICKER: "Figurinha"
};

interface BoosterPayload {
  rewardKind?: string;
  senderName?: string;
  code?: string;
  boosterCodeId?: string;
  distributionId?: string | null;
  seasonId?: string | null;
  rewardLabel?: string | null;
  sourceBatch?: string | null;
  reason?: string;
  reasonDetail?: string | null;
  buffType?: string | null;
}

function formatDate(date: Date | null) {
  if (!date) return "-";
  return date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function getBoosterPayload(payload: unknown): BoosterPayload {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return {};
  return payload as BoosterPayload;
}

export default async function GiftBoxPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const session = await getAppSession();
  if (!session?.user) redirect("/login");

  const player = await prisma.player.findUnique({
    where: { userId: session.user.id },
    select: { id: true, displayName: true }
  });

  if (!player) {
    return (
      <Card>
        <EmptyState message="Crie seu perfil de jogador para receber presentes." icon={<Gift size={28} />} />
      </Card>
    );
  }

  const params = await searchParams;
  const pageSize = 24;
  // Johto e Liga Semanal têm seção própria (abertura com animação) e ficam fora
  // da lista comum e do "Receber todos".
  const animatedGifts = await prisma.$queryRaw<{ id: string; title: string; description: string | null; kind: string; tier: string | null; rank: number | null }[]>`
    SELECT id, title, description, payload->>'rewardKind' AS kind, payload->>'tier' AS tier, (payload->>'rank')::int AS rank FROM public.player_gifts
    WHERE "playerId" = ${player.id} AND status = 'UNCLAIMED' AND (payload->>'rewardKind' LIKE 'JOHTO%' OR payload->>'rewardKind' = ${WEEKLY_BOX_KIND})
    ORDER BY "createdAt" ASC, id ASC
  `;
  const animatedIds = animatedGifts.map((gift) => gift.id);
  const weeklyView: WeeklyBoxView[] = animatedGifts.filter((gift) => gift.kind === WEEKLY_BOX_KIND)
    .map((gift) => ({ id: gift.id, title: gift.title, message: gift.description ?? "", rank: gift.rank ?? 99 }));
  const johtoView: JohtoGiftView[] = animatedGifts.filter((gift) => gift.kind !== WEEKLY_BOX_KIND).map((gift) => ({
    id: gift.id, title: gift.title, message: gift.description ?? "",
    tier: isJohtoBoxTier(gift.tier) ? gift.tier : null,
  }));
  const unclaimedCount = await prisma.playerGift.count({ where: { playerId: player.id, status: GiftStatus.UNCLAIMED, id: { notIn: animatedIds } } });
  const pages = Math.max(1, Math.ceil(unclaimedCount / pageSize));
  const requested = Number(params.page ?? 1);
  const page = Number.isSafeInteger(requested) ? Math.min(pages, Math.max(1, requested)) : 1;
  const gifts = await prisma.playerGift.findMany({
    where: {
      playerId: player.id,
      status: GiftStatus.UNCLAIMED,
      id: { notIn: animatedIds },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: pageSize,
    skip: (page - 1) * pageSize,
  });
  const buffTypes = [...new Set(
    gifts
      .map((gift) => getBoosterPayload(gift.payload).buffType)
      .filter((type): type is string => !!type),
  )];
  const buffItems = buffTypes.length
    ? await prisma.shopItem.findMany({
        where: { type: { in: buffTypes as ShopItemType[] } },
        select: { type: true, name: true },
      })
    : [];
  const buffNameByType = new Map(buffItems.map((item) => [item.type, item.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-pixel text-base leading-snug text-[#FFCB05]">Caixa de presentes</h1>
          <p className="mt-1 text-sm text-slate-400">
            Presentes enviados para {player.displayName}. Codigos, insignias e titulos futuros chegam aqui antes de entrar na sua conta.
          </p>
        </div>

        {unclaimedCount > 0 && (
          <ClaimAllGiftsButton playerId={player.id} count={unclaimedCount} />
        )}
      </div>

      <WeeklyBoxSection gifts={weeklyView} />
      <JohtoPrizeSection gifts={johtoView} />

      {pages > 1 && <nav className="flex items-center gap-4 text-sm" aria-label="Páginas de presentes">
        {page > 1 && <Link prefetch={false} href={`/caixa-de-presentes?page=${page - 1}`}>Anterior</Link>}
        <span>Página {page} de {pages} · {unclaimedCount} presentes</span>
        {page < pages && <Link prefetch={false} href={`/caixa-de-presentes?page=${page + 1}`}>Próxima</Link>}
      </nav>}
      {gifts.length === 0 ? animatedGifts.length > 0 ? null : (
        <Card>
          <EmptyState message="Nenhum presente pendente. Presentes recebidos aparecem em suas areas correspondentes." icon={<Gift size={28} />} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {gifts.map((gift) => {
            const status = giftStatusMap[gift.status];
            const payload = getBoosterPayload(gift.payload);
            const playerCashGift = (payload.rewardKind === "LIGA_CASH" || payload.rewardKind === "SUPPORTER_PASS") && Boolean(payload.senderName);
            const registeredRewardName = payload.buffType
              ? buffNameByType.get(payload.buffType as ShopItemType)
              : null;
            const rewardDetail =
              registeredRewardName ?? payload.rewardLabel ?? payload.sourceBatch ?? payload.reasonDetail ?? gift.description;
            const title = registeredRewardName && gift.title.includes("Item Especial")
              ? gift.title.replace("Item Especial", registeredRewardName)
              : gift.title;

            return (
              <Card key={gift.id} className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-widest text-slate-500">{playerCashGift ? `${payload.rewardKind === "SUPPORTER_PASS" ? "Passe Apoiador" : "LigaCash"} de ${payload.senderName}` : giftTypeLabels[gift.type]}</p>
                    <h2 className="mt-1 text-base font-semibold text-white">{title}</h2>
                  </div>
                  <StatusBadge variant={status.variant} label={status.label} />
                </div>

                {gift.description && gift.description !== rewardDetail && (
                  <div className={playerCashGift ? "rounded-xl border border-cyan-300/20 bg-cyan-300/5 p-3" : ""}>
                    {playerCashGift && <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-cyan-200">Mensagem de {payload.senderName}</p>}
                    <p className="whitespace-pre-wrap break-words text-sm text-slate-300">{gift.description}</p>
                  </div>
                )}

                {rewardDetail && (
                  <div className="rounded-xl border border-[#FFCB05]/20 bg-[#FFCB05]/5 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-[#FFCB05]/80">
                      Recompensa
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-100">{rewardDetail}</p>
                  </div>
                )}

                {gift.type === GiftType.BOOSTER_CODE && (
                  <div className="rounded-xl border border-border bg-slate-900/60 p-3">
                    <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-slate-500">
                      <Ticket size={13} /> Codigo
                    </div>
                    <p className="text-sm text-slate-400">Receba este presente para enviar o codigo para Meus Codigos.</p>
                  </div>
                )}

                <dl className="grid gap-2 text-xs text-slate-500">
                  <div className="flex justify-between gap-3">
                    <dt>Recebido em</dt>
                    <dd className="text-slate-300">{formatDate(gift.createdAt)}</dd>
                  </div>
                  {gift.claimedAt && (
                    <div className="flex justify-between gap-3">
                      <dt>Resgatado em</dt>
                      <dd className="text-slate-300">{formatDate(gift.claimedAt)}</dd>
                    </div>
                  )}
                  {gift.expiresAt && (
                    <div className="flex justify-between gap-3">
                      <dt>Expira em</dt>
                      <dd className="text-slate-300">{formatDate(gift.expiresAt)}</dd>
                    </div>
                  )}
                </dl>

                {gift.status === GiftStatus.UNCLAIMED && (
                  <div className="mt-auto">
                    <GiftClaimButton giftId={gift.id} />
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
