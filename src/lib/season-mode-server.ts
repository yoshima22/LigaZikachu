import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SEASON_MODE_BLOCKED, seasonFilter } from "@/lib/season-mode";

type Db = Pick<Prisma.TransactionClient, "player">;

/** Filtro de temporada do jogador para `where` de mascotes/ovos. */
export async function playerSeasonFilter(playerId: string, startedAt?: Date | null, db: Db = prisma) {
  const row = await db.player.findUnique({ where: { id: playerId }, select: { seasonModeSince: true } });
  return seasonFilter(row?.seasonModeSince, startedAt);
}

type OfferAsset = { mascotId?: unknown; escrowed_egg_ids?: unknown; eggSeason?: unknown; bundleItems?: OfferAsset[] };

/** Anúncios (inclusive pacotes) com mascote ou ovo de outra temporada. Ovo sem `eggSeason` é anterior à coluna: T1. */
export async function listingsOutsideSeason(listings: { id: string; payload: unknown }[], season: number) {
  const assets = listings.flatMap(({ id, payload }) => {
    const asset = (payload ?? {}) as OfferAsset;
    return [asset, ...(Array.isArray(asset.bundleItems) ? asset.bundleItems : [])].map((a) => ({ id, ...a, listingId: id }));
  });
  const mascotIds = assets.flatMap((a) => (typeof a.mascotId === "string" ? [a.mascotId] : []));
  const others = new Set(mascotIds.length
    ? (await prisma.mascot.findMany({ where: { id: { in: mascotIds }, season: { not: season } }, select: { id: true } })).map((m) => m.id)
    : []);
  return new Set(assets.filter((a) => others.has(a.mascotId as string) || (Array.isArray(a.escrowed_egg_ids) && Number(a.eggSeason ?? 1) !== season)).map((a) => a.listingId));
}

/** Impede quem está no modo temporada atual de negociar anúncio de outra temporada (link direto ou página antiga). */
export async function assertListingInSeason(playerId: string, listing: { id: string; payload: unknown }) {
  const { season } = await playerSeasonFilter(playerId);
  if (season && (await listingsOutsideSeason([listing], season)).size) throw new Error(SEASON_MODE_BLOCKED);
}
