import { playerSeasonFilter } from "@/lib/season-mode-server";
import { NextResponse } from "next/server";
import { getAppSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getOrCreateWallet } from "@/lib/zikacoins";
import { getMiauvadaoConfig } from "@/app/(app)/bazar/actions";
import { cleanupExpiredArenaResting, syncDefeatedArenaTeams } from "@/lib/arena-z";
import { getWeeklyLeagueLockedMascotIds } from "@/lib/weekly-league-locks";
import { ADMIN_LAB_RAINBOW_FEATHER_ID } from "@/lib/admin-lab-feather";
import { MAX_ACTIVE_PREMIUM_LISTINGS, PREMIUM_LISTING_FEE } from "@/lib/bazar-premium";

const HIDDEN_BAZAR_ITEM_TYPES = [
  "SYNC_TICKET_FIRE_LEFT",
  "SYNC_TICKET_WATER_RIGHT",
  "SYNC_TICKET_COMPLETE",
  "TRACE_MAP_SHORT",
  "TRACE_MAP_MEDIUM",
  "TRACE_MAP_LONG",
  "TRACE_MAP_WEEKLY",
  "TRACE_HUNT_TICKET",
  "TRACE_SIGNAL_FLARE",
  "TRACE_DECOY",
  "TRACE_SILENCE_POTION",
  "TRACE_ARMOR_VEST",
  "TRACE_MIST_SHIELD",
  "TRACE_INSTINCT_BOOST",
  "TRACE_GOLDEN_TICKET",
  "TRACE_SPECIAL_MAP",
] as const;

export async function GET() {
  try {
    const session = await getAppSession();
    if (!session?.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

    const player = await prisma.player.findUnique({ where: { userId: session.user.id }, select: { id: true } });
    if (!player) return NextResponse.json({ error: "Perfil não encontrado" }, { status: 404 });

    await Promise.all([
      cleanupExpiredArenaResting(player.id),
      syncDefeatedArenaTeams(player.id),
    ]).catch(() => null);

    const weeklyLeagueLockedIds = await getWeeklyLeagueLockedMascotIds(prisma, player.id);

    const seasonWhere = await playerSeasonFilter(player.id);
    const boundEggCount = await prisma.mascotEgg.count({ where: { playerId: player.id, accountBound: true, incubation: null } });
    const [mascots, eggs, foods, inventoryItems, wallet, config, premiumCounts] = await Promise.all([
      // Mascotes disponíveis (não feridos, não em expedição, não no bazar, não em equipe de arena)
      prisma.mascot.findMany({
        where: {
          playerId: player.id,
          ...seasonWhere,
          bazarListed: false,
          operationsLocked: false,
          isEquipped: false,
          arenaState: "FREE",
          id: { notIn: [...weeklyLeagueLockedIds] },
          expeditions: { none: { status: "ACTIVE" } },
          arenaTeamMembers: { none: { team: { status: "ACTIVE" } } },
        },
        select: {
          id: true, season: true, pokemonId: true, isShiny: true, nickname: true, level: true,
          personality: true, isEquipped: true, bazarListed: true,
          arenaState: true,
          statForce: true, statAgility: true, statCharisma: true,
          statInstinct: true, statVitality: true, battleWins: true,
        },
        orderBy: [{ isEquipped: "desc" }, { level: "desc" }],
      }),
      // Ovos — excluindo os em incubação ou em escrow do bazar
      prisma.mascotEgg.findMany({
        where: {
          playerId: player.id,
          ...seasonWhere,
          incubation: null,
          // Ovos vinculados à conta (Rebote do Miauvadão) não podem ser negociados.
          accountBound: false,
          NOT: { origin: { startsWith: "bazar:" } }
        },
        select: { id: true, type: true, hatchRarityBonusPct: true, origin: true, season: true },
        orderBy: [{ type: "asc" }, { hatchRarityBonusPct: "desc" }],
      }),
      // Comida e doces
      prisma.mascotFoodItem.findMany({ where: { playerId: player.id } }),
      // TODOS os itens do PlayerInventory com dados completos do shop
      // (buffs, tickets, cosméticos, etc.)
      prisma.playerInventory.findMany({
        where: {
          playerId: player.id,
          itemId: { not: ADMIN_LAB_RAINBOW_FEATHER_ID },
          quantity: { gt: 0 },
          item: { type: { notIn: [...HIDDEN_BAZAR_ITEM_TYPES] as never[] } },
        },
        include: {
          item: {
            select: {
              id: true, name: true, type: true, rarity: true,
              price: true, description: true, imageUrl: true,
            }
          }
        },
        orderBy: [{ item: { type: "asc" } }, { item: { name: "asc" } }],
      }),
      getOrCreateWallet(player.id),
      getMiauvadaoConfig(),
      Promise.all([
        prisma.bazarListing.count({ where: { status: { in: ["ACTIVE", "RESERVED"] }, premiumUntil: { gt: new Date() } } }),
        prisma.bazarListing.count({ where: { playerId: player.id, status: { in: ["ACTIVE", "RESERVED"] }, premiumUntil: { gt: new Date() } } }),
      ]),
    ]);

    return NextResponse.json({
      mascots,
      eggs,
      // Doce Raro fora: nao e negociavel no Bazar (so troca no Laboratorio).
      foods: foods
        .filter(f => f.type !== "RARE_SWEET")
        .map(f => ({ type: f.type, quantity: f.quantity - f.boundQuantity }))
        .filter(f => f.quantity > 0),
      // Todos os itens do inventário com info completa do shop
      inventoryItems: inventoryItems.filter(inv => inv.quantity - inv.boundQuantity > 0).map(inv => ({
        inventoryId: inv.id,
        shopItemId: inv.itemId,
        type: inv.item.type,
        name: inv.item.name,
        description: inv.item.description ?? null,
        imageUrl: inv.item.imageUrl ?? null,
        rarity: inv.item.rarity,
        shopPrice: inv.item.price,
        // Só a parte negociável: unidades vinculadas à conta ficam de fora.
        quantity: inv.quantity - inv.boundQuantity,
        equipped: inv.equipped,
      })),
      // Unidades vinculadas à conta (não aparecem acima): usado só para avisar o jogador.
      boundCount: inventoryItems.reduce((sum, inv) => sum + inv.boundQuantity, 0)
        + foods.reduce((sum, food) => sum + food.boundQuantity, 0)
        + boundEggCount,
      balance: wallet.balance,
      listingFee: config?.listingFee ?? 10,
      premiumFee: PREMIUM_LISTING_FEE,
      premiumActiveCount: premiumCounts[0],
      premiumSlots: MAX_ACTIVE_PREMIUM_LISTINGS,
      hasActivePremium: premiumCounts[1] > 0,
    }, {
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
