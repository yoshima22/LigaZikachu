import { playerSeasonFilter } from "@/lib/season-mode-server";
import Link from "next/link";
import { MatchStatus } from "@prisma/client";
import { BookOpen, CheckCircle2, ExternalLink, Sparkles, Star, Swords, Trophy } from "lucide-react";
import { POKEMON_TYPE_LABELS, POKEMON_TYPE_COLORS, POKEMON_TYPE_EMOJIS } from "@/lib/pokemon-types-data";
import { getAppSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getCachedGlobalRanking } from "@/lib/ranking-cache";
import { isDeckRegistrationLocked } from "@/lib/decks";
import { isAdmin } from "@/lib/auth/permissions";
import { loadTrainers } from "@/lib/trainer-creator/store";
import { DEFAULT_TRAINER } from "@/lib/trainer-creator/trainer";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { StatusBadge } from "@/components/ui/status-badge";
import { EditProfileForm } from "./_components/edit-profile-form";
import { SiteThemeSettings } from "@/components/site-theme-settings";
import { InviteCodeCard } from "./_components/invite-code-card";
import { BirthdayCard } from "./_components/birthday-card";
import { RetrospectivaButton } from "./_components/retrospectiva-button";
import { recapYear } from "@/lib/player-recap";
import { NotificationSettingsCard } from "./_components/notification-settings-card";
import { ReplayStyleCard } from "./_components/replay-style-card";
import { ensurePlayerInviteCode } from "@/lib/invite-code";
import { TutorialManager } from "@/components/tutorial/tutorial-manager";
import { getPokemonName, getSpriteUrl, getWishlistPokemonOptions } from "@/lib/mascot-data";
import { PokemonWishlist } from "@/components/profile/pokemon-wishlist";
import { ProfileCollectionProgressPanel } from "@/components/profile/collection-progress";
import { ProfileHero } from "@/components/profile/profile-hero";
import { getProfileCollectionProgress } from "@/lib/profile-collection-progress";
import { getStandbyUntilFromNotes } from "@/lib/account-standby";
import { getActiveRaidSabotages, getOrderPasswordStampForUser } from "@/lib/raid-event";
import { ADMIN_LAB_RAINBOW_FEATHER_ID } from "@/lib/admin-lab-feather";


type ProfileMascot = {
  id: string;
  pokemonId: number;
  nickname: string | null;
  level: number;
  happiness: number;
  mood: string;
  isEquipped: boolean;
  isFavorite: boolean;
  isShiny: boolean;
  lastFedAt: Date | null;
  events: { emoji: string; description: string; createdAt: Date }[];
};

function MiniProfileMascot({ mascot, label }: { mascot: ProfileMascot; label?: string }) {
  const name = mascot.nickname ?? getPokemonName(mascot.pokemonId);
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-slate-950/60 p-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={getSpriteUrl(mascot.pokemonId, true)}
        alt={name}
        className="h-12 w-12 object-contain"
        style={{ imageRendering: "pixelated" }}
      />
      <div className="min-w-0 flex-1">
        {label && <p className="text-[9px] font-semibold uppercase tracking-widest text-[#FFCB05]">{label}</p>}
        <p className="truncate text-sm font-semibold text-slate-100">{name}{mascot.isShiny ? " ✨" : ""}</p>
        <p className="text-[10px] text-slate-500">Nv.{mascot.level} · Felicidade {mascot.happiness}/100</p>
      </div>
    </div>
  );
}

function MascotProfileOverview({ mascots }: { mascots: ProfileMascot[] }) {
  if (mascots.length === 0) return null;

  const companion = mascots.find((mascot) => mascot.isEquipped) ?? null;
  const favoriteTeam = mascots.filter((mascot) => mascot.isFavorite).slice(0, 6);
  const latestEvent = companion?.events?.[0] ?? mascots.flatMap((mascot) => mascot.events.map((event) => ({ ...event, mascot })))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0] ?? null;
  const shinyCount = mascots.filter((mascot) => mascot.isShiny).length;
  const highestLevel = mascots.reduce((max, mascot) => Math.max(max, mascot.level), 0);

  return (
    <Card className="p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Sparkles size={16} className="text-[#FFCB05]" /> Mascote Companheiro e Equipe Favorita
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            O companheiro representa seu perfil. A Equipe Favorita reúne até 6 mascotes para vitrine, cuidado diário e piqueniques.
          </p>
        </div>
        <Link href="/mascotes" className="rounded-xl border border-[#FFCB05]/30 bg-[#FFCB05]/10 px-3 py-2 text-xs font-semibold text-[#FFCB05] hover:bg-[#FFCB05]/20">
          Cuidar dos Mascotes
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1.5fr]">
        <div className="space-y-3">
          {companion ? (
            <MiniProfileMascot mascot={companion} label="Mascote Companheiro" />
          ) : (
            <div className="rounded-xl border border-dashed border-border p-4 text-sm text-slate-500">
              Nenhum mascote companheiro definido ainda.
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl border border-border/60 bg-slate-950/50 p-3">
              <p className="text-lg font-bold text-white">{mascots.length}</p>
              <p className="text-[10px] text-slate-500">coleção</p>
            </div>
            <div className="rounded-xl border border-border/60 bg-slate-950/50 p-3">
              <p className="text-lg font-bold text-white">{shinyCount}</p>
              <p className="text-[10px] text-slate-500">shinies</p>
            </div>
            <div className="rounded-xl border border-border/60 bg-slate-950/50 p-3">
              <p className="text-lg font-bold text-white">{highestLevel}</p>
              <p className="text-[10px] text-slate-500">maior nível</p>
            </div>
          </div>
          {latestEvent && (
            <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3 text-xs text-slate-400">
              <p className="mb-1 font-semibold text-blue-200">Último evento</p>
              <p><span className="mr-1">{latestEvent.emoji}</span>{latestEvent.description}</p>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#FFCB05]"><Star size={13} fill="currentColor" /> Equipe Favorita</p>
            <span className="text-[10px] text-slate-500">{favoriteTeam.length}/6</span>
          </div>
          {favoriteTeam.length > 0 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {favoriteTeam.map((mascot) => <MiniProfileMascot key={mascot.id} mascot={mascot} />)}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border p-4 text-sm text-slate-500">
              Favorite até 6 mascotes para montar sua Equipe Favorita.
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

async function MeusDecksPreview({ playerId }: { playerId: string }) {
  const decks = await prisma.savedDeck.findMany({
    where: { playerId },
    orderBy: { updatedAt: "desc" },
    take: 3,
    select: { id: true, name: true, archetype: true, isPublic: true }
  });
  const total = await prisma.savedDeck.count({ where: { playerId } });
  if (total === 0) return null;

  return (
    <Card className="p-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <BookOpen size={16} className="text-[#FFCB05]" /> Meus Decks
        </h2>
        <Link href="/perfil/meus-decks" className="flex items-center gap-1 text-xs text-[#FFCB05] hover:underline">
          Gerenciar todos ({total}) <ExternalLink size={11} />
        </Link>
      </div>
      <div className="space-y-2">
        {decks.map((d) => {
          const types = d.archetype ? d.archetype.split(",").map((t) => t.trim()).filter(Boolean) : [];
          return (
            <div key={d.id} className="flex items-center gap-3 rounded-lg border border-border bg-slate-900/40 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-200 flex items-center gap-1.5">
                  {d.name}
                  {!d.isPublic && <span className="text-[10px] text-slate-600">(privado)</span>}
                </p>
                {types.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {types.map((tv) => (
                      <span key={tv} className={`flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${POKEMON_TYPE_COLORS[tv] ?? "bg-slate-700 text-slate-200"}`}>
                        {POKEMON_TYPE_EMOJIS[tv] ?? "●"} {POKEMON_TYPE_LABELS[tv] ?? tv}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// Adaptar um GIF grande (server action do avatar) pode levar alguns segundos.
export const maxDuration = 60;

export default async function PerfilPage() {
  const session = await getAppSession();
  if (!session?.user) return null;
  const adminUser = isAdmin(session.user.role);

  const player = await prisma.player.findUnique({
    where: { userId: session.user.id },
    select: {
      id: true,
      displayName: true,
      ptcglNick: true,
      popId: true,
      avatarUrl: true,
      notes: true,
      nameChangeCount: true,
      disableProfileIntro: true,
      casualMode: true,
      seasonModeSince: true,
      replayStyle: true,
      mascotSpritePreference: true,
      megaSpritePreference: true,
      notificationSettings: true,
      inviteCode: true,
      birthDate: true,
      _count: { select: { invitedPlayers: true } },
      user: { select: { image: true, status: true, role: true } },
      seasonEntries: {
        where: { isActive: true },
        include: { season: { select: { name: true, status: true } } },
      },
      deckSubmissions: {
        orderBy: { submittedAt: "desc" },
        take: 20,
        select: {
          id: true,
          deckName: true,
          archetype: true,
          status: true,
          tournament: { select: { name: true, slug: true, status: true } },
          tournamentWeek: {
            select: {
              weekNumber: true,
              status: true,
              deckLockAt: true,
              lockAt: true,
              endDate: true
            }
          }
        }
      },
      playerBadges: {
        include: {
          badge: {
            include: {
              tournament: {
                select: {
                  name: true,
                  slug: true,
                  season: { select: { name: true } }
                }
              }
            }
          }
        },
        orderBy: { awardedAt: "desc" }
      }
    },
  });

  if (!player) {
    return (
      <div className="space-y-6">
        <h1 className="font-pixel text-base text-[#FFCB05]">Perfil</h1>
        <Card className="p-6">
          <p className="text-slate-400">Perfil de jogador nao encontrado.</p>
        </Card>
      </div>
    );
  }

  const [ranking, recentMatches, collectionProgress, equippedItems, profileMascots, wishlistRows, itemWishlistRows, itemOptionRows] = await Promise.all([
    getCachedGlobalRanking(),
    prisma.match.findMany({
      where: {
        OR: [{ playerAId: player.id }, { playerBId: player.id }],
        status: MatchStatus.CONFIRMED,
        // Apenas partidas de torneios reais (não rascunho)
        tournamentWeek: { tournament: { status: { not: "DRAFT" } } }
      },
      orderBy: [
        { confirmedAt: { sort: "desc", nulls: "last" } },
        { reportedAt: { sort: "desc", nulls: "last" } },
        { playedAt: { sort: "desc", nulls: "last" } },
        { scheduledAt: { sort: "desc", nulls: "last" } },
        { createdAt: "desc" },
      ],
      take: 5,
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
    getProfileCollectionProgress(player.id),
    prisma.playerInventory.findMany({
      where: { playerId: player.id, equipped: true },
      include: { item: { select: { type: true, name: true, imageUrl: true, metadata: true, rarity: true, theme: true, flavorText: true, entranceEffect: true } } }
    }),
    prisma.mascot.findMany({
      where: { playerId: player.id, ...(await playerSeasonFilter(player.id)) },
      select: {
        id: true, pokemonId: true, nickname: true, level: true, happiness: true, mood: true,
        isEquipped: true, isFavorite: true, isShiny: true, lastFedAt: true,
        events: { orderBy: { createdAt: "desc" }, take: 1, select: { emoji: true, description: true, createdAt: true } },
      },
      orderBy: [{ isEquipped: "desc" }, { isFavorite: "desc" }, { level: "desc" }, { hatchedAt: "desc" }],
      take: 500,
    }).catch(() => [] as ProfileMascot[]),
    prisma.playerPokemonWishlist.findMany({
      where: { playerId: player.id },
      select: { pokemonId: true, eggRarities: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }).catch(() => [] as { pokemonId: number; eggRarities: string[] }[]),
    prisma.playerItemWishlist.findMany({
      where: { playerId: player.id },
      select: { itemId: true, item: { select: { name: true, type: true, rarity: true, imageUrl: true, description: true } } },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.shopItem.findMany({
      where: {
        inventoryEnabled: true,
        id: { not: ADMIN_LAB_RAINBOW_FEATHER_ID },
        type: { notIn: ["SYNC_TICKET_FIRE_LEFT", "SYNC_TICKET_WATER_RIGHT", "SYNC_TICKET_COMPLETE"] as never[] },
      },
      select: { id: true, name: true, type: true, rarity: true, imageUrl: true, description: true },
      orderBy: [{ active: "desc" }, { rarity: "desc" }, { name: "asc" }],
    }),
  ]);

  const wishlist = wishlistRows.map((entry) => ({
    pokemonId: entry.pokemonId,
    name: getPokemonName(entry.pokemonId),
    eggRarities: entry.eggRarities ?? [],
  }));
  const pokemonOptions = getWishlistPokemonOptions();
  const itemWishlist = itemWishlistRows.map((entry) => ({
    itemId: entry.itemId,
    name: entry.item.name,
    type: String(entry.item.type),
    rarity: String(entry.item.rarity),
    imageUrl: entry.item.imageUrl,
    description: entry.item.description,
  }));
  const seenWishlistItemNames = new Set<string>();
  const itemOptions = itemOptionRows
    .filter((item) => {
      const key = `${item.type}:${item.name.toLocaleLowerCase("pt-BR")}`;
      if (seenWishlistItemNames.has(key)) return false;
      seenWishlistItemNames.add(key);
      return true;
    })
    .map((item) => ({ itemId: item.id, name: item.name, type: String(item.type), rarity: String(item.rarity), imageUrl: item.imageUrl, description: item.description }));
  const [trainers, orderPasswordStamp, profileGraffiti] = await Promise.all([
    loadTrainers([player.id]),
    getOrderPasswordStampForUser(session.user.id),
    getActiveRaidSabotages("PROFILE").then((entries) => entries.some((entry) => entry.sabotageType === "PROFILE_GRAFFITI")),
  ]);

  const equippedBanner = equippedItems.find((i) => i.item.type === "BANNER");
  const equippedFrame  = equippedItems.find((i) => i.item.type === "FRAME");
  const equippedTitle  = equippedItems.find((i) => i.item.type === "TITLE");
  const activeSeason = player.seasonEntries.find((entry) => entry.season.status === "ACTIVE");
  const profileStatus = ({
    ACTIVE: { variant: "active" as const, label: "Ativo" },
    PENDING_APPROVAL: { variant: "pending" as const, label: "Pendente" },
    SUSPENDED: { variant: "suspended" as const, label: "Suspenso" },
    REJECTED: { variant: "rejected" as const, label: "Rejeitado" },
  } as const)[player.user.status] ?? { variant: "draft" as const, label: player.user.status };

  const myRanking = ranking.find((entry) => entry.playerId === player.id);
  const totalGames = (myRanking?.wins ?? 0) + (myRanking?.draws ?? 0) + (myRanking?.losses ?? 0);
  const recentDecks = player.deckSubmissions
    .filter((deck) =>
      deck.tournamentWeek &&
      isDeckRegistrationLocked(deck.tournamentWeek) &&
      deck.tournament &&
      !["DRAFT"].includes(deck.tournament.status) &&
      deck.deckName &&
      deck.deckName.trim().length > 0
    )
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <TutorialManager pageId="perfil" isAdmin={adminUser} />
      <ProfileHero
        player={{
          displayName: player.displayName,
          ptcglNick: player.ptcglNick,
          avatarUrl: player.user.image ?? player.avatarUrl,
        }}
        banner={equippedBanner?.item}
        frame={equippedFrame?.item}
        title={equippedTitle?.item}
        disableIntro={Boolean(player.disableProfileIntro)}
        status={profileStatus}
        role={player.user.role}
        seasonName={activeSeason?.season.name}
        orderStamp={orderPasswordStamp}
        graffiti={profileGraffiti}
        actionHref={`/jogadores/${player.id}`}
        actionLabel="Ver perfil público"
        trainer={trainers[player.id] ?? DEFAULT_TRAINER}
        trainerHref="/personagem"
      />
      {process.env.NEXT_PUBLIC_SHOW_LEGACY_PROFILE_HERO === "1" && (
      <div data-tutorial="profile-avatar" className="overflow-hidden rounded-2xl border border-border bg-slate-950">
        {equippedBanner?.item.imageUrl ? (
          <div className="relative h-32 w-full overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={equippedBanner.item.imageUrl}
              alt="Banner"
              className="h-full w-full object-cover object-center"
              style={{
                filter: `brightness(${Math.min(300, Math.max(50,
                  (equippedBanner.item.metadata as { brightnessPct?: number } | null)?.brightnessPct ?? 115
                )) / 100})`,
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#0f0f1a]/80" />
          </div>
        ) : (
          <div className="h-16 w-full bg-gradient-to-r from-[#1A1A2E] via-[#201d38] to-[#1A1A2E]" />
        )}
        <div className="px-5 pb-5">
          <div className="flex items-end gap-4 -mt-8">
            {/* Avatar com moldura — overflow-visible permite moldura estender além */}
            <div className="relative shrink-0 overflow-visible">
              <div className="h-16 w-16 overflow-hidden rounded-2xl border-2 border-[#0f0f1a] bg-gradient-to-br from-[#FFCB05] to-[#FFD700] shadow-lg">
                {player.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={player.avatarUrl} alt={player.displayName} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xl font-bold text-[#1A1A2E]">
                    {player.displayName.charAt(0)}
                  </div>
                )}
              </div>
              {equippedFrame?.item.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={equippedFrame.item.imageUrl}
                  alt="Moldura"
                  className="pointer-events-none absolute z-10 object-contain"
                  style={{ inset: "-32px", width: "calc(100% + 64px)", height: "calc(100% + 64px)" }}
                />
              )}
              {equippedFrame && !equippedFrame.item.imageUrl && (
                <div className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-[#FFCB05]" />
              )}
            </div>
            {/* Card compacto de identidade */}
            <div className="mb-1 min-w-0 flex-1">
              <div className="inline-block rounded-xl border border-border/60 bg-slate-900/80 px-3 py-2 backdrop-blur-sm">
                <p className="text-[10px] uppercase tracking-widest text-slate-500">Meu perfil</p>
                <h1 className="font-pixel text-sm text-[#FFCB05] leading-tight">{player.displayName}</h1>
                {equippedTitle && (
                  <p className="text-[11px] font-semibold text-[#FFCB05]/80">{equippedTitle.item.name}</p>
                )}
                <p className="text-xs text-slate-400">{player.ptcglNick || "Sem nick"}</p>
              </div>
            </div>
            <div className="mb-1 shrink-0">
              <Link href={`/jogadores/${player.id}`}
                className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white">
                Ver público
              </Link>
            </div>
          </div>
        </div>
      </div>
      )}

      {process.env.NEXT_PUBLIC_SHOW_LEGACY_PROFILE_HERO === "1" && orderPasswordStamp && (
        <Card className="border-[#FFCB05]/30 bg-[#FFCB05]/5 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-purple-200">Ordem da Trapaça</p>
              <p className="font-pixel text-base text-[#FFCB05]">TRAPACEADO</p>
            </div>
            <div className="flex items-center justify-center gap-1 rounded-2xl border border-[#FFCB05]/40 bg-slate-950 px-4 py-3 font-pixel text-2xl">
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
        </Card>
      )}

      <RetrospectivaButton year={recapYear()} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Ranking Geral"
          value={myRanking ? `#${myRanking.position}` : "-"}
          icon={<Trophy size={20} />}
          highlight={myRanking?.position === 1}
        />
        <StatCard label="Pontos" value={myRanking?.points ?? 0} icon={<CheckCircle2 size={20} />} />
        <StatCard
          label="V / E / D"
          value={myRanking ? `${myRanking.wins} / ${myRanking.draws} / ${myRanking.losses}` : "0 / 0 / 0"}
          icon={<Swords size={20} />}
        />
        <StatCard label="Partidas" value={totalGames} icon={<BookOpen size={20} />} />
      </div>

      <Card className="p-6">
        <h2 className="mb-4 text-sm font-semibold text-white">Editar perfil e senha</h2>
        <EditProfileForm player={{ ...player, standbyUntil: getStandbyUntilFromNotes(player.notes), casualMode: player.casualMode, seasonMode: Boolean(player.seasonModeSince) }} />
      </Card>

      <SiteThemeSettings />
      <ReplayStyleCard initial={player.replayStyle} />
      <NotificationSettingsCard initial={player.notificationSettings} />

      <InviteCodeCard
        code={player.inviteCode ?? (await ensurePlayerInviteCode(prisma, player.id))}
        invitedCount={player._count.invitedPlayers}
      />

      <BirthdayCard birthDate={player.birthDate ? player.birthDate.toISOString() : null} />

      <PokemonWishlist
        initialWishlist={wishlist}
        pokemonOptions={pokemonOptions}
        initialItemWishlist={itemWishlist}
        itemOptions={itemOptions}
        editable
        ownerName={player.displayName}
      />

      <ProfileCollectionProgressPanel progress={collectionProgress} ownerName={player.displayName} />

      <Card className="p-6">
        <h2 className="mb-4 text-sm font-semibold text-white">Insignias</h2>
        {player.playerBadges.length === 0 ? (
          <p className="text-sm text-slate-400">Nenhuma insignia atribuida ainda.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {player.playerBadges.map((playerBadge) => (
              <div
                key={playerBadge.id}
                className="flex items-center gap-3 rounded-2xl border border-[#FFCB05]/20 bg-[#FFCB05]/10 p-3"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img loading="lazy" decoding="async"
                  src={playerBadge.badge.imageUrl}
                  alt={playerBadge.badge.name}
                  className="h-14 w-14 rounded-xl object-cover"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{playerBadge.badge.name}</p>
                  <p className="truncate text-xs text-slate-400">{playerBadge.badge.tournament?.name ?? "Liga Zikachu"}</p>
                  <p className="text-xs text-[#FFCB05]">+3 pontos</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
            <Swords size={18} className="text-[#FFCB05]" /> Ultimas partidas
          </h2>
          {recentMatches.length === 0 ? (
            <p className="text-sm text-slate-400">Nenhuma partida confirmada ainda.</p>
          ) : (
            <ul className="divide-y divide-border">
              {recentMatches.map((match) => {
                const opponent = match.playerAId === player.id ? match.playerB : match.playerA;
                const won = match.winnerPlayerId === player.id;
                const lost = match.loserPlayerId === player.id;
                const matchDate = match.playedAt ?? match.confirmedAt ?? match.reportedAt ?? match.scheduledAt;
                return (
                  <li key={match.id}>
                    <Link
                      href={
                        match.tournamentWeek
                          ? `/torneios/${match.tournamentWeek.tournament.slug}/semanas/${match.tournamentWeek.weekNumber}/partidas`
                          : "/ranking"
                      }
                      className="flex items-center justify-between gap-3 py-3 text-sm hover:bg-white/[0.02]"
                    >
                      <div>
                        <p className="text-white">vs {opponent?.displayName ?? "BYE"}</p>
                        <p className="text-xs text-slate-500">
                          {match.tournamentWeek?.tournament.name ?? "Liga Zikachu"}
                          {match.tournamentWeek ? ` - Semana ${match.tournamentWeek.weekNumber}` : ""}
                        </p>
                        {matchDate && <p className="mt-0.5 text-[10px] text-slate-600">{new Date(matchDate).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>}
                      </div>
                      <StatusBadge
                        variant={won ? "success" : lost ? "danger" : "info"}
                        label={won ? "Vitoria" : lost ? "Derrota" : "Empate"}
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <MeusDecksPreview playerId={player.id} />

        <Card className="p-6">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
            <BookOpen size={18} className="text-[#FFCB05]" /> Decks recentes
          </h2>
          {recentDecks.length === 0 ? (
            <p className="text-sm text-slate-400">Nenhum deck liberado para historico ainda.</p>
          ) : (
            <ul className="divide-y divide-border">
              {recentDecks.map((deck) => (
                <li key={deck.id}>
                  <Link
                    href={
                      deck.tournament && deck.tournamentWeek
                        ? `/torneios/${deck.tournament.slug}/semanas/${deck.tournamentWeek.weekNumber}`
                        : "/torneios"
                    }
                    className="flex items-center justify-between gap-3 py-3 text-sm hover:bg-white/[0.02]"
                  >
                    <div>
                      <p className="text-white">{deck.deckName}</p>
                      <p className="text-xs text-slate-500">
                        {deck.tournament?.name ?? "Torneio"}
                        {deck.tournamentWeek ? ` - Semana ${deck.tournamentWeek.weekNumber}` : ""}
                        {deck.archetype ? ` - ${deck.archetype}` : ""}
                      </p>
                    </div>
                    <StatusBadge variant="info" label={deck.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
