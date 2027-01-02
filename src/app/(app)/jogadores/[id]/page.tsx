import { playerSeasonFilter } from "@/lib/season-mode-server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getAppSession } from "@/lib/session";
import { RetrospectivaButton } from "../../perfil/_components/retrospectiva-button";
import { recapYear } from "@/lib/player-recap";
import { prisma } from "@/lib/prisma";
import { isStaff } from "@/lib/auth/permissions";
import { loadTrainers } from "@/lib/trainer-creator/store";
import { DEFAULT_TRAINER } from "@/lib/trainer-creator/trainer";
import { getCachedPlayerRanking } from "@/lib/ranking-cache";
import type { computePlayerRanking } from "@/lib/ranking";
import { StatCard } from "@/components/ui/stat-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardTitle } from "@/components/ui/card";
import { Trophy, Swords, CheckCircle2, Package, BookOpen, User, ChevronLeft, Coins, MessageSquare, Cake } from "lucide-react";
import { POKEMON_TYPE_LABELS, POKEMON_TYPE_COLORS, POKEMON_TYPE_EMOJIS } from "@/lib/pokemon-types-data";
import { MatchStatus, SeasonStatus } from "@prisma/client";
import { PlayerBadgeAdminActions } from "./_components/player-badge-admin-actions";
import { AdminResetPanel } from "./_components/admin-reset-panel";
import { GrantItemPanel } from "./_components/grant-item-panel";
import { AdminEggFoodPanel } from "./_components/admin-egg-food-panel";
import { AdminCasualModePanel } from "./_components/admin-casual-mode-panel";
import { AdminAccountStatusPanel } from "./_components/admin-account-status-panel";
import { RarityShimmer } from "@/components/ui/rarity-shimmer";
import { TitleDisplay } from "@/components/ui/title-display";
import type { TitleRarity, TitleTheme } from "@/components/ui/title-display";
import { CopyDeckButton } from "@/components/ui/copy-deck-button";
import { getPokemonName, mascotPrimaryType, MOOD_EMOJI, getWishlistPokemonOptions } from "@/lib/mascot-data";
import { getPreferredSpriteUrl } from "@/lib/sprite-preferences";
import { isEggShopItemType } from "@/lib/shop-config";
import { ensureSyncChallengeItems } from "@/lib/sync-challenge";
import { ensureAdminLabRainbowFeather } from "@/lib/admin-lab-feather";
import { PokemonWishlist } from "@/components/profile/pokemon-wishlist";
import { ProfileCollectionProgressPanel } from "@/components/profile/collection-progress";
import { ProfileHero } from "@/components/profile/profile-hero";
import { getProfileCollectionProgress } from "@/lib/profile-collection-progress";
import { getActiveRaidSabotages, getOrderPasswordStampForUser } from "@/lib/raid-event";
import { getStandbyUntilFromNotes } from "@/lib/account-standby";
import { ADMIN_LAB_RAINBOW_FEATHER_ID } from "@/lib/admin-lab-feather";
import { TYPE_LABELS_PT } from "@/lib/mascot-data";
import { lastActiveLabel } from "@/lib/last-active";

export default async function PlayerDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id: playerId }, session] = await Promise.all([params, getAppSession()]);
  if (!session?.user) return null;

  const player = await prisma.player.findUnique({
    where: { id: playerId },
    include: {
      user: {
        select: { id: true, email: true, image: true, status: true, role: true, name: true }
      },
      seasonEntries: {
        where: { isActive: true },
        include: { season: { select: { id: true, name: true, status: true } } }
      },
      deckSubmissions: {
        orderBy: { submittedAt: "desc" },
        take: 10,
        select: {
          id: true, deckName: true, status: true, submittedAt: true, isLate: true,
          tournament: { select: { name: true, slug: true, status: true } },
          tournamentWeek: { select: { weekNumber: true, status: true, deckLockAt: true, lockAt: true, endDate: true } }
        }
      },
      playerAchievements: {
        include: { achievement: { select: { name: true, description: true, icon: true } } }
      },
      playerBadges: {
        include: {
          badge: {
            include: {
              tournament: {
                select: {
                  name: true,
                  season: { select: { name: true } }
                }
              }
            }
          }
        },
        orderBy: { awardedAt: "desc" }
      },
      invitedPlayers: {
        select: { id: true, displayName: true },
        orderBy: { createdAt: "asc" },
        take: 200,
      }
    }
  });

  if (!player) notFound();
  const viewerPlayer = await prisma.player.findUnique({
    where: { userId: session.user.id },
    select: { mascotSpritePreference: true, megaSpritePreference: true, disableProfileIntro: true },
  }).catch(() => null);
  const viewerDisableIntro = Boolean(viewerPlayer?.disableProfileIntro);
  const spritePreferences = viewerPlayer
    ? {
        mascotSpritePreference: viewerPlayer.mascotSpritePreference,
        megaSpritePreference: viewerPlayer.megaSpritePreference,
      }
    : null;

  const activeSeason = player.seasonEntries.find((sp) => sp.season.status === SeasonStatus.ACTIVE);
  const isSelf = session.user.id === player.userId;
  // Staff (admin ou gamemaster) tem os poderes de perfil (enviar/remover itens, etc.).
  const isAdminUser = isStaff(session.user.role);
  if (isAdminUser) {
    await Promise.all([
      prisma.$transaction((tx) => ensureSyncChallengeItems(tx)),
      ensureAdminLabRainbowFeather(),
    ]);
  }

  const [ranking, recentMatches, codesCount, allPlayers, collectionProgress, equippedItems, highlightedAchievements, publicDecks, shopItems, ownedInventory, wishlistRows, itemWishlistRows, wishlistItemOptionRows, trainers] = await Promise.all([
    activeSeason ? getCachedPlayerRanking(activeSeason.seasonId) : [],
    prisma.match.findMany({
      where: {
        OR: [{ playerAId: playerId }, { playerBId: playerId }],
        status: MatchStatus.CONFIRMED,
        tournamentWeek: { tournament: { status: { not: "DRAFT" } } }
      },
      orderBy: [
        { confirmedAt: { sort: "desc", nulls: "last" } },
        { reportedAt: { sort: "desc", nulls: "last" } },
        { playedAt: { sort: "desc", nulls: "last" } },
        { scheduledAt: { sort: "desc", nulls: "last" } },
        { createdAt: "desc" },
      ],
      take: 10,
      include: {
        playerA: { select: { id: true, displayName: true } },
        playerB: { select: { id: true, displayName: true } },
        tournamentWeek: {
          select: {
            weekNumber: true,
            tournament: { select: { name: true, slug: true } }
          }
        }
      }
    }),
    isSelf || isAdminUser
      ? prisma.codeDistribution.count({
          where: {
            playerId,
            ...(activeSeason ? { seasonId: activeSeason.seasonId } : {}),
            status: { not: "REVOKED" }
          }
        })
      : 0,
    isAdminUser
      ? prisma.player.findMany({
          select: { id: true, displayName: true },
          orderBy: { displayName: "asc" }
        })
      : [],
    getProfileCollectionProgress(playerId),
    prisma.playerInventory.findMany({
      where: { playerId, equipped: true },
      include: { item: { select: { type: true, name: true, imageUrl: true, metadata: true, rarity: true, theme: true, flavorText: true, entranceEffect: true } } }
    }).catch(() => [] as { id: string; item: { type: string; name: string; imageUrl: string | null; metadata: unknown; rarity: string; theme: string; flavorText: string | null; entranceEffect: string | null } }[]),
    prisma.playerAchievement.findMany({
      where: { playerId, isHighlighted: true },
      include: { achievement: { select: { name: true, rarity: true, iconUrl: true, description: true } } },
      orderBy: { awardedAt: "desc" }
    }).catch(() => [] as Array<{ id: string; achievement: { name: string; rarity: string; iconUrl: string | null; description: string | null } }>),
    prisma.savedDeck.findMany({
      where: { playerId, isPublic: true },
      select: { id: true, name: true, archetype: true, deckList: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 6,
    }).catch(() => [] as { id: string; name: string; archetype: string | null; deckList: string; updatedAt: Date }[]),
    isAdminUser
      ? prisma.shopItem.findMany({
          // Admin vê todos os itens (ativos e desabilitados) para poder conceder
          select: { id: true, name: true, type: true, rarity: true, active: true },
          orderBy: [{ type: "asc" }, { active: "desc" }, { sortOrder: "asc" }, { rarity: "asc" }, { name: "asc" }]
        })
      : [],
    isAdminUser
      ? prisma.playerInventory.findMany({
          where: { playerId, quantity: { gt: 0 } },
          select: { itemId: true, quantity: true, item: { select: { name: true, type: true, rarity: true } } },
        })
      : [],
    prisma.playerPokemonWishlist.findMany({
      where: { playerId },
      select: { pokemonId: true, eggRarities: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }).catch(() => [] as { pokemonId: number; eggRarities: string[] }[]),
    prisma.playerItemWishlist.findMany({
      where: { playerId },
      select: { itemId: true, item: { select: { name: true, type: true, rarity: true, imageUrl: true, description: true } } },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    isSelf
      ? prisma.shopItem.findMany({
          where: {
            inventoryEnabled: true,
            id: { not: ADMIN_LAB_RAINBOW_FEATHER_ID },
            type: { notIn: ["SYNC_TICKET_FIRE_LEFT", "SYNC_TICKET_WATER_RIGHT", "SYNC_TICKET_COMPLETE"] as never[] },
          },
          select: { id: true, name: true, type: true, rarity: true, imageUrl: true, description: true },
          orderBy: [{ active: "desc" }, { rarity: "desc" }, { name: "asc" }],
        })
      : [],
    loadTrainers([playerId]),
  ]);
  const wishlist = wishlistRows.map((entry) => ({
    pokemonId: entry.pokemonId,
    name: getPokemonName(entry.pokemonId),
    eggRarities: entry.eggRarities ?? [],
  }));
  const pokemonOptions = isSelf ? getWishlistPokemonOptions() : [];
  const itemWishlist = itemWishlistRows.map((entry) => ({
    itemId: entry.itemId,
    name: entry.item.name,
    type: String(entry.item.type),
    rarity: String(entry.item.rarity),
    imageUrl: entry.item.imageUrl,
    description: entry.item.description,
  }));
  const seenWishlistItemNames = new Set<string>();
  const itemOptions = wishlistItemOptionRows
    .filter((item) => {
      const key = `${item.type}:${item.name.toLocaleLowerCase("pt-BR")}`;
      if (seenWishlistItemNames.has(key)) return false;
      seenWishlistItemNames.add(key);
      return true;
    })
    .map((item) => ({ itemId: item.id, name: item.name, type: String(item.type), rarity: String(item.rarity), imageUrl: item.imageUrl, description: item.description }));

  // Sync tickets (admin only) — busca em tabelas dedicadas
  const syncOwnedItems: { id: string; name: string; type: string; rarity: string; quantity: number }[] = [];
  if (isAdminUser) {
    const [halfLeftCount, halfRightCount, completeCount] = await Promise.all([
      prisma.syncTicketHalf.count({ where: { ownerId: playerId, side: "LEFT", status: { in: ["AVAILABLE", "SENT"] } } }),
      prisma.syncTicketHalf.count({ where: { ownerId: playerId, side: "RIGHT", status: { in: ["AVAILABLE", "SENT"] } } }),
      prisma.syncTicket.count({ where: { ownerId: playerId, status: { in: ["AVAILABLE", "RESERVED"] } } }),
    ]);
    if (halfLeftCount > 0)   syncOwnedItems.push({ id: "SYNC_TICKET_FIRE_LEFT",   name: "Metade Esquerda (Fogo)",  type: "SYNC_TICKET_FIRE_LEFT",   rarity: "EPIC",      quantity: halfLeftCount });
    if (halfRightCount > 0)  syncOwnedItems.push({ id: "SYNC_TICKET_WATER_RIGHT", name: "Metade Direita (Água)",  type: "SYNC_TICKET_WATER_RIGHT", rarity: "EPIC",      quantity: halfRightCount });
    if (completeCount > 0)   syncOwnedItems.push({ id: "SYNC_TICKET_COMPLETE",    name: "Ticket Completo",        type: "SYNC_TICKET_COMPLETE",    rarity: "LEGENDARY", quantity: completeCount });
  }
  const typedShopItems = shopItems as { id: string; name: string; type: string; rarity: string; active: boolean }[];
  const uniqueShopItems = typedShopItems.filter((item, index, list) =>
    list.findIndex((entry) => entry.id === item.id) === index
  );

  // Time principal — apenas os 6 favoritos, campos mínimos para o grid simplificado
  const favoriteMascots = await prisma.mascot.findMany({
    where: { playerId, isFavorite: true, ...(await playerSeasonFilter(playerId)) },
    select: {
      id: true, pokemonId: true, nickname: true, level: true,
      mood: true, isEquipped: true, isShiny: true,
      primaryTypeOverride: true, secondaryTypeOverride: true,
    },
    orderBy: { level: "desc" },
    take: 6,
  }).catch(() => [] as Array<never>);

  const equippedBanner = equippedItems.find((i) => i.item.type === "BANNER");
  const equippedFrame  = equippedItems.find((i) => i.item.type === "FRAME");
  const equippedTitle  = equippedItems.find((i) => i.item.type === "TITLE");

  const myEntry = (ranking as Awaited<ReturnType<typeof computePlayerRanking>>).find(
    (r) => r.playerId === playerId
  );

  const winRate =
    myEntry && myEntry.wins + myEntry.losses + myEntry.draws > 0
      ? Math.round((myEntry.wins / (myEntry.wins + myEntry.losses + myEntry.draws)) * 100)
      : null;

  function statusBadge() {
    const map = {
      ACTIVE: { variant: "active" as const, label: "Ativo" },
      PENDING_APPROVAL: { variant: "pending" as const, label: "Pendente" },
      SUSPENDED: { variant: "suspended" as const, label: "Suspenso" },
      REJECTED: { variant: "rejected" as const, label: "Rejeitado" }
    };
    return map[player!.user.status] ?? { variant: "draft" as const, label: player!.user.status };
  }

  const badge = statusBadge();
  const playerStandbyUntil = getStandbyUntilFromNotes(player.notes);
  const playerStandbyActive = !!playerStandbyUntil && playerStandbyUntil > new Date();
  const profileGraffiti = (await getActiveRaidSabotages("PROFILE")).find((s) => s.sabotageType === "PROFILE_GRAFFITI");
  const orderPasswordStamp = await getOrderPasswordStampForUser(player.userId);

  return (
    <div className="space-y-8">
      {/* Back */}
      <Link
        href="/jogadores"
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
      >
        <ChevronLeft size={16} /> Jogadores
      </Link>

      {/* ── Header do perfil ─────────────────────────────────────────────────────
           Estrutura em 3 camadas para molduras funcionarem sem clipping:
           1. Outer card: position:relative, SEM overflow — frame pode extravasar
           2. Banner: overflow-hidden apenas para a imagem de fundo
           3. Avatar+Frame: absolutamente posicionado NO CARD EXTERNO (fora do overflow-hidden)
      */}
      <ProfileHero
        player={{ displayName: player.displayName, ptcglNick: player.ptcglNick, avatarUrl: player.user.image }}
        banner={equippedBanner?.item}
        frame={equippedFrame?.item}
        title={equippedTitle?.item}
        status={badge}
        role={player.user.role}
        seasonName={activeSeason?.season.name}
        orderStamp={orderPasswordStamp}
        disableIntro={viewerDisableIntro}
        graffiti={Boolean(profileGraffiti)}
        actionHref={isSelf ? "/perfil" : `/mensagens/${player.id}`}
        actionLabel={isSelf ? "Configurações" : "Enviar mensagem"}
        trainer={trainers[playerId] ?? DEFAULT_TRAINER}
        trainerHref={isSelf ? "/personagem" : undefined}
      />
      {isSelf && <RetrospectivaButton year={recapYear()} />}
      {process.env.NEXT_PUBLIC_SHOW_LEGACY_PROFILE_HERO === "1" && (
      (() => {
        const AVATAR = 80;
        const frameMeta = equippedFrame?.item.metadata as
          | { frameScale?: number; frameOffsetX?: number; frameOffsetY?: number }
          | null | undefined;
        const fScale   = frameMeta?.frameScale  ?? 2.0;
        const fOffsetX = frameMeta?.frameOffsetX ?? 0;
        const fOffsetY = frameMeta?.frameOffsetY ?? 0;
        const frameSize  = AVATAR * fScale;
        const anchorLeft = AVATAR / 2 + fOffsetX;
        const anchorTop  = AVATAR / 2 + fOffsetY;
        // Avatar posicionado: left=20px, bottom=44px (altura da barra de status)
        const AVATAR_LEFT   = 20;
        const STATUS_HEIGHT = 44;

        return (
          <div data-tutorial="profile-avatar" className="relative rounded-2xl border border-border bg-slate-950">
            {profileGraffiti && !orderPasswordStamp && (
              <div className="pointer-events-none absolute right-4 top-4 z-30 rotate-6 rounded-xl border-2 border-purple-400/60 bg-purple-950/80 px-4 py-2 text-center shadow-[0_0_24px_rgba(168,85,247,0.35)]">
                <p className="text-[10px] uppercase tracking-[0.2em] text-purple-200">Ordem da Trapaça</p>
                <p className="font-pixel text-lg text-[#FFCB05]">TRAPACEADO</p>
              </div>
            )}

            {/* ── Banner ── */}
            {/* No mobile usa altura fixa (180px). Em telas maiores usa aspect-ratio 4:1.
                clamp garante mínimo de 180px e máximo de 280px em qualquer tela. */}
            {orderPasswordStamp && (
              <div className="absolute right-4 top-4 z-40 rotate-3 rounded-2xl border-2 border-[#FFCB05]/60 bg-slate-950/90 px-4 py-3 text-center shadow-[0_0_28px_rgba(255,203,5,0.28)]">
                <p className="text-[10px] uppercase tracking-[0.24em] text-purple-200">Ordem da Trapaça</p>
                <p className="font-pixel text-lg leading-none text-[#FFCB05]">TRAPACEADO</p>
                <div className="mt-2 flex items-center justify-center gap-1 font-pixel text-xl">
                  {orderPasswordStamp.displayedCode.split("").map((digit, index) => (
                    <span
                      key={`${digit}-${index}`}
                      className="text-[#FFCB05]"
                      style={index === orderPasswordStamp.greenIndex ? { WebkitTextStroke: "1px #FFF4A3", textShadow: "0 0 8px rgba(255,203,5,0.65)" } : undefined}
                    >
                      {digit}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="relative overflow-hidden rounded-2xl"
              style={{
                height: equippedBanner?.item.imageUrl
                  ? "clamp(180px, 25vw, 280px)"
                  : 160,
              }}>
              {equippedBanner?.item.imageUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img loading="lazy" decoding="async" src={equippedBanner.item.imageUrl} alt="Banner"
                    className="absolute inset-0 h-full w-full object-cover"
                    style={{
                      filter: `brightness(${Math.min(300, Math.max(50,
                        (equippedBanner.item.metadata as { brightnessPct?: number } | null)?.brightnessPct ?? 115
                      )) / 100})`,
                      objectPosition: (() => {
                        const m = equippedBanner.item.metadata as { focusX?: number; focusY?: number } | null | undefined;
                        return `${m?.focusX ?? 50}% ${m?.focusY ?? 50}%`;
                      })()
                    }} />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#0f0f1a]/85 via-[#0f0f1a]/40 to-transparent" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0f0f1a]/80 via-transparent to-transparent" />
                  {/* Brilho para banners raros/épicos/lendários */}
                  {["RARE","EPIC","LEGENDARY"].includes(equippedBanner.item.rarity) && (
                    <RarityShimmer rarity={equippedBanner.item.rarity} className="absolute inset-0" />
                  )}
                </>
              ) : (
                <div className="absolute inset-0 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900" />
              )}

              {/* Texto de identidade — margem esquerda reserva espaço do avatar */}
              <div className="absolute bottom-0 left-0 right-0 p-5"
                style={{ paddingLeft: AVATAR_LEFT + AVATAR + 20 }}>
                <h1 className="text-2xl font-bold leading-tight text-white drop-shadow-lg">
                  {player.displayName}
                </h1>
{/* mascote aparece no card abaixo */}
                {equippedTitle && (
                  <div className="mt-0.5">
                    <TitleDisplay
                      name={equippedTitle.item.name}
                      rarity={equippedTitle.item.rarity as TitleRarity}
                      theme={(equippedTitle.item.theme ?? "NEUTRAL") as TitleTheme}
                      flavorText={equippedTitle.item.flavorText}
                      context="profile"
                      entranceEffect={equippedTitle.item.entranceEffect ?? "NONE"}
                    />
                  </div>
                )}
                {player.ptcglNick && (
                  <p className="text-sm text-slate-300/80 drop-shadow">@{player.ptcglNick}</p>
                )}
                <p className="text-xs text-slate-300/80 drop-shadow">Última atividade: {lastActiveLabel(player.lastActiveAt)}</p>
              </div>
            </div>

            {/* ── Avatar + Frame — FORA do overflow-hidden, livre para extravasar ── */}
            <div
              className="absolute z-20"
              style={{ left: AVATAR_LEFT, bottom: STATUS_HEIGHT }}
            >
              <div className="relative" style={{ width: AVATAR, height: AVATAR }}>
                {/* Avatar photo */}
                <div
                  className="overflow-hidden rounded-2xl border-2 border-[#0f0f1a]/80 bg-slate-700 shadow-xl"
                  style={{ width: AVATAR, height: AVATAR }}
                >
                  {player.user.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={player.user.image} alt={player.displayName} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <User size={32} className="text-slate-400" />
                    </div>
                  )}
                </div>
                {/* Frame — ancorado no centro do avatar, extravasamento livre */}
                {equippedFrame?.item.imageUrl && (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={equippedFrame.item.imageUrl}
                      alt="Moldura"
                      className="pointer-events-none absolute z-10 object-contain"
                      style={{
                        left: anchorLeft,
                        top:  anchorTop,
                        width: frameSize,
                        height: frameSize,
                        maxWidth: "none",
                        maxHeight: "none",
                        transform: "translate(-50%, -50%)",
                      }}
                    />
                    {/* Brilho sobre molduras raras/épicas/lendárias */}
                    {["RARE","EPIC","LEGENDARY"].includes(equippedFrame.item.rarity) && (
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute z-20 ${
                          equippedFrame.item.rarity === "LEGENDARY" ? "glint-legendary" :
                          equippedFrame.item.rarity === "EPIC"      ? "glint-epic"      :
                          "glint-rare"
                        }`}
                        style={{
                          left: anchorLeft,
                          top:  anchorTop,
                          width: frameSize,
                          height: frameSize,
                          maxWidth: "none",
                          maxHeight: "none",
                          transform: "translate(-50%, -50%)",
                          background: equippedFrame.item.rarity === "LEGENDARY"
                            ? "linear-gradient(105deg, transparent 25%, rgba(253,224,71,0.25) 42%, rgba(255,255,255,0.65) 50%, rgba(253,224,71,0.25) 58%, transparent 75%)"
                            : equippedFrame.item.rarity === "EPIC"
                            ? "linear-gradient(105deg, transparent 25%, rgba(192,132,252,0.22) 42%, rgba(255,255,255,0.55) 50%, rgba(192,132,252,0.22) 58%, transparent 75%)"
                            : "linear-gradient(105deg, transparent 25%, rgba(147,197,253,0.20) 42%, rgba(255,255,255,0.55) 50%, rgba(147,197,253,0.20) 58%, transparent 75%)",
                          borderRadius: "inherit",
                        }}
                      />
                    )}
                  </>
                )}
                {equippedFrame && !equippedFrame.item.imageUrl && (
                  <div className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-[#FFCB05]" />
                )}
              </div>
            </div>

            {/* ── Barra de status — padding-left reserva espaço do avatar ── */}
            <div
              className="border-t border-border/40 flex flex-wrap items-center justify-between gap-2 bg-slate-950/60"
              style={{ height: STATUS_HEIGHT, paddingLeft: AVATAR_LEFT + AVATAR + 16, paddingRight: 20 }}
            >
              <div className="flex flex-wrap gap-2">
                <StatusBadge variant={badge.variant} label={badge.label} />
                {player.user.role !== "PLAYER" && (
                  <StatusBadge variant="info" label={player.user.role} />
                )}
                {activeSeason && (
                  <StatusBadge variant="draft" label={activeSeason.season.name} />
                )}
              </div>
              {isSelf && (
                <Link
                  href="/perfil"
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-400 hover:border-[#FFCB05]/40 hover:text-[#FFCB05] transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>
                  Configurações
                </Link>
              )}
              {!isSelf && (
                <Link
                  href={`/mensagens/${player.id}`}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-400 hover:border-[#FFCB05]/40 hover:text-[#FFCB05] transition-colors"
                >
                  <MessageSquare size={12} />
                  Enviar mensagem
                </Link>
              )}
            </div>
          </div>
        );
      })()
      )}

      {/* Conquistas removidas daqui — exibidas abaixo (seção única) */}

      <ProfileCollectionProgressPanel progress={collectionProgress} ownerName={player.displayName} />

      {(wishlist.length > 0 || itemWishlist.length > 0 || isSelf) && (
        <PokemonWishlist
          initialWishlist={wishlist}
          pokemonOptions={pokemonOptions}
          initialItemWishlist={itemWishlist}
          itemOptions={itemOptions}
          editable={isSelf}
          ownerName={player.displayName}
        />
      )}

      {/* Stats da temporada ativa */}
      {activeSeason && (
        <div>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-slate-400">
            Temporada atual · {activeSeason.season.name}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Posição"
              value={myEntry ? `#${myEntry.position}` : "—"}
              icon={<Trophy size={20} />}
              highlight={myEntry?.position === 1}
            />
            <StatCard
              label="Pontos"
              value={myEntry?.points ?? 0}
              icon={<CheckCircle2 size={20} />}
            />
            <StatCard
              label="V / E / D"
              value={
                myEntry
                  ? `${myEntry.wins} / ${myEntry.draws} / ${myEntry.losses}`
                  : "0 / 0 / 0"
              }
              icon={<Swords size={20} />}
            />
            <StatCard
              label="Taxa de vitória"
              value={winRate !== null ? `${winRate}%` : "—"}
              icon={<Trophy size={20} />}
            />
          </div>
        </div>
      )}

      {/* Decks Públicos — apenas nome + tipos, clicáveis para ver a lista */}
      {publicDecks.length > 0 && (
        <Card data-tutorial="profile-decks">
          <div className="mb-4 flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <BookOpen size={18} className="text-primary" /> Meus Decks
            </CardTitle>
            {publicDecks.length > 3 && (
              <span className="text-xs text-slate-500">{publicDecks.length} decks públicos</span>
            )}
          </div>
          <div className="space-y-2">
            {publicDecks.slice(0, 6).map((d) => {
              const typeValues = d.archetype
                ? d.archetype.split(",").map((t) => t.trim()).filter(Boolean)
                : [];
              // Deck list encoded for query param
              const deckParam = encodeURIComponent(d.deckList.slice(0, 2000));
              return (
                <details key={d.id} className="group rounded-lg border border-border bg-slate-900/40 overflow-hidden">
                  <summary className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 hover:bg-slate-800/40 transition-colors list-none">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-semibold text-slate-200 text-sm truncate">{d.name}</span>
                      {typeValues.map((tv) => (
                        <span key={tv} className={`flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-semibold shrink-0 ${POKEMON_TYPE_COLORS[tv] ?? "bg-slate-700 text-slate-200"}`}>
                          {POKEMON_TYPE_EMOJIS[tv] ?? "●"} {POKEMON_TYPE_LABELS[tv] ?? tv}
                        </span>
                      ))}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <CopyDeckButton deckList={d.deckList} />
                      <span className="text-xs text-slate-500 group-open:hidden">Ver ↓</span>
                      <span className="text-xs text-slate-500 hidden group-open:inline">Fechar ↑</span>
                    </div>
                  </summary>
                  <div className="border-t border-border">
                    <pre className="max-h-64 overflow-auto px-3 py-3 font-mono text-xs text-slate-300 leading-relaxed">
                      {d.deckList}
                    </pre>
                  </div>
                </details>
              );
            })}
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Histórico de partidas */}
        <Card data-tutorial="profile-matches">
          <CardTitle className="mb-4 flex items-center gap-2">
            <Swords size={18} className="text-primary" /> Últimas partidas
          </CardTitle>
          {recentMatches.length === 0 ? (
            <EmptyState message="Nenhuma partida confirmada." icon={<Swords size={24} />} />
          ) : (
            <ul className="divide-y divide-border">
              {recentMatches.map((match) => {
                const isA = match.playerAId === playerId;
                const opp = isA ? match.playerB : match.playerA;
                const won = match.winnerPlayerId === playerId;
                const lost = match.loserPlayerId === playerId;
                const matchHref = match.tournamentWeek?.tournament?.slug && match.tournamentWeek?.weekNumber
                  ? `/torneios/${match.tournamentWeek.tournament.slug}/semanas/${match.tournamentWeek.weekNumber}/partidas`
                  : null;
                const matchDate = match.playedAt ?? match.confirmedAt ?? match.reportedAt ?? match.scheduledAt;
                const prizes = won ? match.winnerDefendedPrizes : null;
                const inner = (
                  <li key={match.id} className={`flex items-center justify-between gap-3 py-3 text-sm ${matchHref ? "cursor-pointer hover:bg-slate-800/40 rounded-lg px-2 -mx-2 transition-colors" : ""}`}>
                    <div className="min-w-0">
                      <span className="text-white font-medium">
                        vs {opp?.displayName ?? "BYE"}
                      </span>
                      {match.tournamentWeek && (
                        <span className="ml-2 text-xs text-slate-500">
                          S{match.tournamentWeek.weekNumber}
                          {match.tournamentWeek.tournament && ` · ${match.tournamentWeek.tournament.name}`}
                        </span>
                      )}
                      {matchDate && (
                        <span className="ml-2 text-xs text-slate-600">
                          {new Date(matchDate).toLocaleString("pt-BR", { day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit" })}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {prizes != null && prizes > 0 && (
                        <span className="text-xs text-slate-500">{prizes} prêmios</span>
                      )}
                      <StatusBadge
                        variant={won ? "success" : lost ? "danger" : "info"}
                        label={won ? "Vitória" : lost ? "Derrota" : "Empate"}
                      />
                    </div>
                  </li>
                );
                return matchHref
                  ? <Link key={match.id} href={matchHref}>{inner}</Link>
                  : inner;
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          {/* Decks enviados */}
          <Card>
            <CardTitle className="mb-4 flex items-center gap-2">
              <BookOpen size={18} className="text-primary" /> Decks enviados
            </CardTitle>
            {(() => {
              const validDecks = player.deckSubmissions.filter(
                (d) =>
                  d.tournament &&
                  d.tournamentWeek &&
                  !["DRAFT"].includes(d.tournament.status) &&
                  d.deckName &&
                  d.deckName.trim().length > 0
              );
              return validDecks.length === 0 ? (
                <EmptyState message="Nenhum deck enviado." icon={<BookOpen size={24} />} />
              ) : (
              <ul className="divide-y divide-border">
                {validDecks.map((deck) => {
                  const tournSlug = deck.tournament?.slug;
                  const weekNum = deck.tournamentWeek?.weekNumber;
                  const href = tournSlug && weekNum
                    ? `/torneios/${tournSlug}/semanas/${weekNum}`
                    : null;
                  return (
                  <li key={deck.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    {href ? (
                      <Link href={href} className="text-white hover:text-[#FFCB05] transition-colors flex items-center gap-1.5">
                        {deck.deckName}
                        {deck.tournament?.name && (
                          <span className="text-[10px] text-slate-500">· {deck.tournament.name}</span>
                        )}
                      </Link>
                    ) : (
                      <span className="text-slate-400">{deck.deckName}</span>
                    )}
                    <div className="flex items-center gap-2">
                      {deck.isLate && <StatusBadge variant="warning" label="Atrasado" />}
                      <StatusBadge
                        variant={deck.status === "APPROVED" ? "success" : deck.status === "REJECTED" ? "danger" : "info"}
                        label={deck.status === "APPROVED" ? "Aprovado" : deck.status === "REJECTED" ? "Rejeitado" : "Enviado"}
                      />
                    </div>
                  </li>
                  );
                })}
              </ul>
              );
            })()}
          </Card>

          {/* Conquistas */}
          {player.playerBadges.length > 0 && (
            <Card>
              <CardTitle className="mb-4 flex items-center gap-2">
                <Trophy size={18} className="text-primary" /> Insignias
              </CardTitle>
              <div className="grid gap-3 sm:grid-cols-2">
                {player.playerBadges.map((playerBadge) => (
                  <div
                    key={playerBadge.id}
                    className="flex items-center gap-3 rounded-xl border border-[#FFCB05]/20 bg-[#FFCB05]/10 p-3"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img loading="lazy" decoding="async"
                      src={playerBadge.badge.imageUrl}
                      alt={playerBadge.badge.name}
                      className="h-12 w-12 rounded-lg object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{playerBadge.badge.name}</p>
                      <p className="truncate text-xs text-slate-400">{playerBadge.badge.tournament.name}</p>
                      <p className="text-xs text-[#FFCB05]">+3 pontos</p>
                      {isAdminUser && (
                        <PlayerBadgeAdminActions
                          badgeId={playerBadge.badgeId}
                          currentPlayerId={player.id}
                          players={allPlayers}
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Conquistas — max 10 destacadas + "E X Outras" */}
          {(highlightedAchievements.length > 0 || player.playerAchievements.length > 0) && (
            <Card data-tutorial="profile-achievements">
              <CardTitle className="mb-4 flex items-center gap-2">
                <Trophy size={18} className="text-primary" /> Conquistas
              </CardTitle>
              <div className="flex flex-wrap gap-2">
                {/* Até 10 conquistas em destaque */}
                {highlightedAchievements.slice(0, 10).map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center gap-1.5 rounded-full border border-[#FFCB05]/30 bg-[#FFCB05]/5 px-2.5 py-1"
                  >
                    {a.achievement.iconUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img loading="lazy" decoding="async" src={a.achievement.iconUrl} alt="" className="h-4 w-4 object-contain" />
                    )}
                    <span className="text-xs font-semibold text-slate-200">{a.achievement.name}</span>
                  </div>
                ))}
                {/* Tag "E X Outras" — sempre presente se houver conquistas além das exibidas */}
                {(() => {
                  const totalAchs = player.playerAchievements.length;
                  const shown = Math.min(highlightedAchievements.length, 10);
                  const remaining = totalAchs - shown;
                  if (remaining <= 0) return null;
                  return (
                    <div className="flex items-center rounded-full border border-slate-700 bg-slate-800/50 px-2.5 py-1">
                      <span className="text-xs text-slate-400">E {remaining} outra{remaining !== 1 ? "s" : ""}</span>
                    </div>
                  );
                })()}
                {/* Se não tem destaque mas tem conquistas, mostra contagem */}
                {highlightedAchievements.length === 0 && player.playerAchievements.length > 0 && (
                  <p className="text-xs text-slate-500">
                    {player.playerAchievements.length} conquista{player.playerAchievements.length !== 1 ? "s" : ""} — destaque algumas na aba de Conquistas.
                  </p>
                )}
              </div>
            </Card>
          )}

          {/* Códigos recebidos (só para si ou admin) */}
          {(isSelf || isAdminUser) && (
            <Card>
              <CardTitle className="mb-2 flex items-center gap-2">
                <Package size={18} className="text-primary" /> Códigos recebidos
              </CardTitle>
              <p className="text-2xl font-bold text-white">{codesCount}</p>
              <p className="mt-1 text-xs text-slate-400">
                {activeSeason ? `nesta temporada (excl. revogados)` : "em todas as temporadas"}
              </p>
            </Card>
          )}
          {isAdminUser && (
            <Link href={`/carteira?playerId=${player.id}`}>
              <Card className="transition-colors hover:border-[#FFCB05]/50 hover:bg-[#FFCB05]/5">
                <CardTitle className="mb-2 flex items-center gap-2">
                  <Coins size={18} className="text-primary" /> Carteira
                </CardTitle>
                <p className="text-sm font-semibold text-slate-200">Ver relatorio financeiro</p>
                <p className="mt-1 text-xs text-slate-400">Saldo e historico de ZikaCoins deste jogador.</p>
              </Card>
            </Link>
          )}
        </div>
      </div>

      {/* ⭐ Time Principal — grid simplificado com os 6 favoritos */}
      {favoriteMascots.length > 0 && (
        <Card className="p-5">
          <CardTitle className="mb-4 flex items-center gap-2">⭐ Time Principal</CardTitle>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {(favoriteMascots as Array<{
              id: string; pokemonId: number; nickname: string | null;
              level: number; mood: string; isEquipped: boolean; isShiny: boolean;
              primaryTypeOverride: string | null; secondaryTypeOverride: string | null;
            }>).map((m) => {
              const element = mascotPrimaryType(m);
              const name = m.nickname ?? getPokemonName(m.pokemonId);
              const TYPE_LABELS: Record<string, string> = TYPE_LABELS_PT;
              return (
                <div key={m.id} className="flex flex-col items-center gap-1.5 rounded-xl border border-border/60 bg-slate-900/50 p-2.5 text-center">
                  {/* Static sprite — sem GIF */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={getPreferredSpriteUrl(m.pokemonId, spritePreferences, { shiny: m.isShiny })}
                    alt={name}
                    className="h-12 w-12 object-contain"
                    style={{ imageRendering: "pixelated" }}
                    loading="lazy"
                  />
                  <p className="w-full truncate text-[11px] font-semibold text-slate-200 leading-tight">{name}</p>
                  <p className="text-[10px] text-slate-500">Nv.{m.level}</p>
                  <p className="text-[10px] text-slate-600">{TYPE_LABELS[element] ?? element}</p>
                  <p className="text-[10px]">{MOOD_EMOJI[m.mood] ?? ""}</p>
                  {m.isEquipped && (
                    <span className="rounded-full bg-[#FFCB05]/15 px-1.5 py-0.5 text-[9px] font-bold text-[#FFCB05]">★</span>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {player.invitedPlayers.length > 0 && (
        <details className="rounded-xl border border-border/50 bg-slate-950/40 px-4 py-2 text-slate-400">
          <summary className="cursor-pointer list-none text-[11px] text-slate-500 hover:text-slate-300">
            Convidados por {player.displayName} ({player.invitedPlayers.length})
          </summary>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {player.invitedPlayers.map((invited) => (
              <Link
                key={invited.id}
                href={`/jogadores/${invited.id}`}
                className="rounded-md border border-border/60 bg-slate-900/50 px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
              >
                {invited.displayName}
              </Link>
            ))}
          </div>
        </details>
      )}

      {isAdminUser && (
        <div className="space-y-4">
          <Card>
            <CardTitle className="mb-2 flex items-center gap-2">
              <Cake size={18} className="text-primary" /> Data de nascimento
            </CardTitle>
            {player.birthDate ? (
              <p className="text-sm font-semibold text-slate-100">
                {new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(player.birthDate))}
              </p>
            ) : (
              <p className="text-sm text-slate-500">Não informada</p>
            )}
            <p className="mt-1 text-xs text-slate-500">Visível apenas para a administração.</p>
          </Card>
          {(player.user.status === "SUSPENDED" || playerStandbyActive) && (
            <AdminAccountStatusPanel
              playerId={playerId}
              displayName={player.displayName}
              standbyUntil={playerStandbyActive ? playerStandbyUntil.toISOString() : null}
              suspended={player.user.status === "SUSPENDED"}
            />
          )}
          <AdminEggFoodPanel
            playerId={playerId}
            eggs={await prisma.mascotEgg.findMany({
              where: { playerId },
              select: { id: true, type: true, obtainedAt: true, origin: true, hatchRarityBonusPct: true, season: true },
              orderBy: { obtainedAt: "desc" },
            }).then(eggs => eggs.map(e => ({ ...e, obtainedAt: e.obtainedAt.toISOString() })))}
            foods={await prisma.mascotFoodItem.findMany({
              where: { playerId },
              select: { type: true, quantity: true },
            })}
          />
          <GrantItemPanel
            playerId={playerId}
            shopItems={uniqueShopItems}
            ownedItemIds={new Set(
              (ownedInventory as { itemId: string; item: { type: string } }[])
                .filter((i) => !isEggShopItemType(i.item.type))
                .map((i) => i.itemId)
            )}
            ownedItems={[
              ...(ownedInventory as { itemId: string; quantity: number; item: { name: string; type: string; rarity: string } }[])
                .filter((i) => !isEggShopItemType(i.item.type))
                .map((i) => ({ id: i.itemId, name: i.item.name, type: i.item.type, rarity: i.item.rarity, quantity: i.quantity })),
              ...syncOwnedItems,
            ]}
          />
          <AdminCasualModePanel playerId={playerId} casualMode={player.casualMode} />
          <AdminResetPanel playerId={playerId} userId={player.user.id} />
          <Link
            href={`/arena-z?tab=historico&viewAs=${playerId}`}
            className="flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-sm font-semibold text-amber-300 hover:bg-amber-500/10 transition-colors"
          >
            📜 Ver histórico de combates na Arena Z
          </Link>
        </div>
      )}
    </div>
  );
}
