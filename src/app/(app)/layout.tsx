import { memoTtl } from "@/lib/memo-ttl";
import type { ReactNode } from "react";
import { isJohtoRaidVisibleToPlayers } from "@/lib/johto-raid";
import Link from "next/link";
import { redirect } from "next/navigation";
import { unstable_cache } from "next/cache";
import { signOut } from "@/auth";
import { getAppSession } from "@/lib/session";
import { isStaff, isAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { ZIKA_TV_LIVE_TAG } from "@/lib/spec/live-signal";
import {
  getManualSessionUser,
  MANUAL_SESSION_COOKIE,
} from "@/lib/manual-session";
import { getGlobalNotice, getAckNotice } from "@/lib/app-settings";
import { AcknowledgeNoticeModal } from "./_components/acknowledge-notice-modal";
import { GiftPopupModal } from "./_components/gift-popup-modal";
import { WeeklyBoxGate } from "./_components/weekly-box-gate";
import { getWeeklyBoxPopup } from "@/lib/weekly-box-popup";
import { HeaderMinimizeToggle } from "./_components/header-minimize-toggle";
import { getGiftPopup } from "@/lib/gift-popup";
import { Button } from "@/components/ui/button";
import { Download, Megaphone } from "lucide-react";
import { SITE_LOGO_URL } from "@/lib/site-theme-assets";
import { Toaster } from "sonner";
import { AppNav } from "./_components/app-nav";
import { FcmTokenRegistrar } from "@/components/fcm-token-registrar";
import { AchievementNotifier } from "@/components/achievement-notifier";
import { WelcomeScreen } from "@/components/tutorial/welcome-screen";
import { RouteTutorialHelpButton } from "@/components/tutorial/route-tutorial-help-button";
import { MaintenanceVisibilityGuard } from "@/components/maintenance-visibility-guard";
import { SessionPersistenceGuard } from "@/components/session-persistence-guard";
import { MobileTitleTooltips } from "@/components/mobile-title-tooltips";
import { isBirthdayGiftEligible } from "@/lib/birthday";
import { BirthdayRouletteLauncher } from "./_components/birthday-roulette-launcher";
import { LogoutButton } from "@/components/logout-button";
import {
  ORDER_EVENT_SLUG,
  ORDER_STEP_PUBLIC_REWARD_LABELS,
} from "@/lib/raid-event";
import { OrderEventIntroModal } from "./_components/order-event-intro-modal";
import { OrderEventRewardModal } from "./_components/order-event-reward-modal";
import {
  markOrderIntroSeenAction,
  markOrderRewardSeenAction,
} from "./_components/order-event-intro-actions";
import { getPendingLeagueTickerEvents } from "@/lib/league-ticker";
import { LeagueTicker } from "./_components/league-ticker";
import {
  canAccessLivePvp,
  getLivePvpAccessConfigForNav,
} from "@/lib/live-pvp-access";
import { getNavNotificationSnapshot } from "@/lib/nav-notifications";
import { DesktopChatDockLoader } from "./_components/desktop-chat-dock-loader";
import { AndroidUpdateBadge } from "@/components/android-update";
import { SpecMiniPlayer } from "@/components/spec/spec-mini-player";
import { SpecBroadcastControlDock } from "@/components/spec/spec-broadcast-control-dock";
import { AccountAccessObserver } from "@/components/account-access-observer";
import { getJohtoInvitationGateState } from "@/lib/johto-invitation";
import { JohtoInvitationGate } from "./_components/johto-invitation-gate";
import { OccurrenceNoticeGate } from "./_components/occurrence-notice-gate";
import { StanceCompleteGate } from "./_components/stance-complete-gate";
import { isSantaActive } from "@/lib/papai-noel";
import dynamic from "next/dynamic";

const PapaiNoelGate = dynamic(() => import("./_components/papai-noel-gate").then((m) => m.PapaiNoelGate));
import { AmigoOcultoInviteGate } from "./_components/amigo-oculto-invite-gate";
import { getAmigoInviteState } from "@/lib/amigo-oculto/invite";
import { BlackFridayInviteGate } from "./_components/black-friday-invite-gate";
import { SurveyInviteGate } from "./_components/survey-invite-gate";
import { surveyOpen } from "@/lib/season2-survey";
import { WelcomeBackGate } from "./_components/welcome-back-gate";
import { touchPlayerActivity } from "@/lib/welcome-back-service";
import { bfActive } from "@/lib/black-friday-core";
import { getOccurrenceNoticesForPlayer } from "@/lib/mascot-occurrences";

const ACCESS_OBSERVATION_USER_IDS = new Set([
  "cmpkvjuf2000ajx04uoi89ypa", // Shira
  "cmq7gfcnl0000l504c3pzmpaw", // Juninho
]);

// Cache por usuário — TTL 30s. Revalidado por tag "nav-{userId}" nas actions
// que alteram gift count, saldo ou DMs. Pior caso: 30s de dado levemente desatualizado
// no nav, o que é aceitável para evitar 4 queries a cada navegação de página.
const getNavData = (userId: string) =>
  unstable_cache(
    async () => {
      const player = await prisma.player.findUnique({
        where: { userId },
        select: { id: true, ptcglNick: true, avatarUrl: true },
      });

      if (!player)
        return {
          player: null,
          giftCount: 0,
          wallet: null,
          ligaWallet: null,
          unreadNews: 0,
        };

      const [giftCount, wallet, ligaWallet, latestNews] = await Promise.all([
        prisma.playerGift
        .count({ where: { playerId: player.id, status: "UNCLAIMED" } })
        .catch(() => 0),
        prisma.zikaCoinWallet
        .findUnique({
          where: { playerId: player.id },
          select: { balance: true },
        })
        .catch(() => null),
        prisma.ligaCoinWallet
        .findUnique({ where: { playerId: player.id }, select: { balance: true } })
        .catch(() => null),
        prisma.newsPost
        .findMany({
          where: { published: true },
          orderBy: { publishedAt: "desc" },
          take: 5,
          select: { id: true },
        })
        .catch(() => []),
      ]);
      const latestNewsIds = latestNews.map((news) => news.id);
      const readNews =
        latestNewsIds.length > 0
          ? await prisma.newsRead
              .count({
                where: { playerId: player.id, postId: { in: latestNewsIds } },
              })
              .catch(() => 0)
          : 0;
      const unreadNews = Math.max(0, latestNewsIds.length - readNews);

      return { player, giftCount, wallet, ligaWallet, unreadNews };
    },
    [`nav-data-v2-${userId}`],
    { revalidate: 60, tags: [`nav-${userId}`] },
  )();

// Lista de testers da Torre: global e quase estática; as actions do admin invalidam a tag.
const getTowerTesterSetting = memoTtl(
  () => prisma.appSetting.findUnique({ where: { key: "tower_rebels_tester_user_ids" }, select: { value: true } }), 30000);

// Um único sinal compartilhado por todos os usuários. O cache curto evita uma
// consulta por navegação e o corte por heartbeat impede que uma live abandonada
// mantenha o selo aceso indefinidamente.
const getZikaTvLiveStatus = memoTtl(
  async () => Boolean(await prisma.specStream.findFirst({
    where: {
      status: "LIVE",
      lastSeenAt: { gte: new Date(Date.now() - 3 * 60_000) },
    },
    select: { id: true },
  })), 10000);

export default async function AppLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const session = await getAppSession().catch(() => null);
  const user = session?.user ?? (await getManualSessionUser());
  if (!user) redirect("/login");

  const admin = isStaff(user.role);
  const isPlatformAdmin = isAdmin(user.role);

  // Lote 1 — tudo que depende só do usuário roda em paralelo. Antes eram ~12
  // etapas SEQUENCIAIS de banco a cada carregamento/router.refresh(); agora são
  // 2 lotes. Mesmas consultas, mesmos fallbacks de erro.
  const [
    towerAccessSetting,
    birthdayPlayer,
    ackNotice,
    navData,
    orderIntro,
    johtoRaidVisible,
    pendingOrderReward,
    globalNotice,
    livePvpConfig,
    zikaTvLive,
  ] = await Promise.all([
    !isPlatformAdmin
      ? getTowerTesterSetting().catch(() => null)
      : Promise.resolve(null),
    // Roleta de aniversário: elegível no dia (ou depois) do aniversário, uma vez por ano.
    prisma.player.findUnique({
      where: { userId: user.id },
      select: {
        id: true,
        birthDate: true,
        birthdayGiftYear: true,
        birthdayGiftPendingKit: true,
        birthdayGiftReplayKit: true,
        lastAckedNoticeVersion: true,
        lastActiveAt: true,
        welcomeBackAt: true,
      },
    }).catch(() => null),
    // Aviso com confirmação: aparece se houver aviso ativo com versão maior que a
    // última confirmada por este jogador.
    getAckNotice().catch(() => null),
    getNavData(user.id).catch((error) => {
      console.error("[Layout] nav data failed", { userId: user.id, error });
      return {
        player: null,
        giftCount: 0,
        wallet: null,
        ligaWallet: null,
        unreadNews: 0,
      };
    }),
    prisma.raidEvent
      .findUnique({
        where: { slug: ORDER_EVENT_SLUG },
        select: {
          active: true,
          phase: true,
          notifications: {
            where: { userId: user.id, notificationType: "ORDER_INTRO" },
            select: { seenAt: true },
            take: 1,
          },
        },
      })
      .catch(() => null),
    // Raid de Johto: oculta dos jogadores até o admin liberar no painel.
    isPlatformAdmin ? Promise.resolve(true) : isJohtoRaidVisibleToPlayers(),
    prisma.userRaidNotification
      .findFirst({
        where: {
          userId: user.id,
          seenAt: null,
          notificationType: {
            in: [
              "ORDER_REWARD_ZIKALOOT",
              "ORDER_REWARD_BAZAR",
              "ORDER_REWARD_LAB",
              "ORDER_REWARD_LEAGUE",
              "ORDER_REWARD_MASCOTS",
              "RAID_DEFEATED",
            ],
          },
        },
        select: { id: true, notificationType: true },
        orderBy: { createdAt: "asc" },
      })
      .catch(() => null),
    getGlobalNotice(),
    getLivePvpAccessConfigForNav().catch(() => ({
      enabledGlobally: false,
      allowedPlayerIds: [],
      biomeImages: {},
    })),
    getZikaTvLiveStatus().catch(() => false),
  ]);

  const towerTesterIds = Array.isArray(towerAccessSetting?.value)
    ? towerAccessSetting.value.filter((id): id is string => typeof id === "string")
    : [];
  // Atualmente a Torre é o único item com platformAdminOnly. Para contas de
  // teste, o menu aparece, mas todas as actions administrativas continuam
  // protegidas por requireTowerAdmin no servidor.
  const platformAdmin = isPlatformAdmin || towerTesterIds.includes(user.id);

  const showAckNotice = Boolean(
    ackNotice?.active && ackNotice.title.trim() &&
    ackNotice.version > (birthdayPlayer?.lastAckedNoticeVersion ?? 0),
  );
  const birthdayPendingKit = birthdayPlayer?.birthdayGiftPendingKit ?? null;
  const birthdayReplayKit = birthdayPlayer?.birthdayGiftReplayKit ?? null;
  const birthdayEligible = Boolean(birthdayPlayer) && (
    isBirthdayGiftEligible(birthdayPlayer!.birthDate, birthdayPlayer!.birthdayGiftYear) ||
    Boolean(birthdayPendingKit) ||
    Boolean(birthdayReplayKit)
  );
  const livePvpVisible = canAccessLivePvp(
    livePvpConfig,
    navData.player?.id,
    admin,
  );
  const shouldShowOrderIntro = Boolean(
    orderIntro?.active &&
    orderIntro.phase === "INVESTIGATION" &&
    !orderIntro.notifications.some((notification) => notification.seenAt),
  );
  const orderEventVisible = Boolean(
    orderIntro &&
    orderIntro.phase !== "ENDED" &&
    (orderIntro.active || orderIntro.phase === "RAID_DEFEATED"),
  );
  const { player, giftCount, wallet, ligaWallet, unreadNews } = navData;

  // Lote 2 — dependem do player/aviso do lote 1, também em paralelo.
  const [giftPopup, tickerEvents, notificationSnapshot, johtoInvitation, occurrenceNotices, weeklyBox] = await Promise.all([
    !showAckNotice && birthdayPlayer?.id ? getGiftPopup(birthdayPlayer.id).catch(() => null) : Promise.resolve(null),
    navData.player
      ? getPendingLeagueTickerEvents(navData.player.id).catch(() => [])
      : Promise.resolve([]),
    navData.player
      ? getNavNotificationSnapshot(navData.player.id).catch(() => ({
          messageCount: 0,
          bazarCount: 0,
          bondsCount: 0,
          mascotCount: 0,
          messageAlerts: [],
          bazarAlerts: [],
          bondsAlerts: [],
          mascotAlerts: [],
        }))
      : Promise.resolve({ messageCount: 0, bazarCount: 0, bondsCount: 0, mascotCount: 0, messageAlerts: [], bazarAlerts: [], bondsAlerts: [], mascotAlerts: [] }),
    !isPlatformAdmin && player?.id
      ? getJohtoInvitationGateState(player.id).catch((error) => {
          console.error("[Layout] Johto invitation unavailable", { playerId: player.id, error });
          return null;
        })
      : Promise.resolve(null),
    player?.id
      ? getOccurrenceNoticesForPlayer(player.id).catch(() => [])
      : Promise.resolve([]),
    player?.id && giftCount > 0 ? getWeeklyBoxPopup(player.id).catch(() => null) : Promise.resolve(null),
  ]);

  const amigoInvite = !isPlatformAdmin && player?.id ? await getAmigoInviteState(player.id).catch(() => null) : null;

  // Registra a atividade do dia. Volta após 35+ dias tem prioridade sobre os outros convites.
  const welcomeBack = birthdayPlayer ? Boolean(await touchPlayerActivity(birthdayPlayer)) : false;

  const santaOn = player?.id ? await isSantaActive().catch(() => false) : false;


  return (
    <>
      {welcomeBack && <WelcomeBackGate />}
      {!welcomeBack && amigoInvite && <AmigoOcultoInviteGate editionId={amigoInvite.editionId} />}
      {!welcomeBack && player?.id && bfActive() && <BlackFridayInviteGate />}
      {!welcomeBack && !isPlatformAdmin && player?.id && surveyOpen() && <SurveyInviteGate />}
      {!welcomeBack && johtoInvitation?.available && <JohtoInvitationGate initialState={johtoInvitation} />}
      <OccurrenceNoticeGate initialNotices={occurrenceNotices} />
      {player?.id && <StanceCompleteGate />}
      {santaOn && <PapaiNoelGate />}
      <Toaster
        position="top-right"
        theme="dark"
        toastOptions={{
          style: {
            background: "#0f172a",
            border: "1px solid #1e293b",
            color: "#f8fafc",
          },
        }}
      />
      <MaintenanceVisibilityGuard />
      {ACCESS_OBSERVATION_USER_IDS.has(user.id) && (
        <AccountAccessObserver userId={user.id} />
      )}
      <SessionPersistenceGuard />
      <MobileTitleTooltips />
      {birthdayEligible && (
        <BirthdayRouletteLauncher
          pendingKitId={birthdayPendingKit}
          replayKitId={birthdayReplayKit}
        />
      )}
      {showAckNotice && ackNotice && (
        <AcknowledgeNoticeModal
          version={ackNotice.version}
          title={ackNotice.title}
          content={ackNotice.content}
          buttonText={ackNotice.buttonText}
        />
      )}
      {player?.id && <WeeklyBoxGate box={welcomeBack || giftPopup ? null : weeklyBox} />}
      {!welcomeBack && giftPopup && <GiftPopupModal key={giftPopup.id} gift={giftPopup} />}
      {shouldShowOrderIntro && (
        <OrderEventIntroModal onSeen={markOrderIntroSeenAction} />
      )}
      {pendingOrderReward && (
        <OrderEventRewardModal
          notificationId={pendingOrderReward.id}
          title={
            pendingOrderReward.notificationType === "RAID_DEFEATED"
              ? "Capitao Trambique derrotado"
              : (ORDER_STEP_PUBLIC_REWARD_LABELS[
                  pendingOrderReward.notificationType
                ] ?? "Travessura da Ordem")
          }
          onSeen={markOrderRewardSeenAction}
        />
      )}
      <div className="site-shell min-h-screen w-full max-w-full overflow-x-clip bg-[#0f0f1a]">
        {/* Header Pokemon Style */}
        <header className="site-header sticky top-0 z-40 border-b border-[#FFCB05]/20 bg-gradient-to-r from-[#1A1A2E] via-[#1e1e3a] to-[#1A1A2E] pt-[env(safe-area-inset-top)] backdrop-blur-md">
          {/* Top bar with glow effect */}
          <div className="h-0.5 bg-gradient-to-r from-transparent via-[#FFCB05] to-transparent opacity-60"></div>

          <div className="hdr-row mx-auto flex max-w-[1536px] items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
            {/* Logo - Pokemon style */}
            <Link href="/dashboard" className="hdr-logo group flex min-w-0 items-center gap-2 sm:gap-3 md:ml-4 lg:ml-24">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="site-brand-logo" src={SITE_LOGO_URL} alt="Liga Zikachu — início" width={600} height={200} fetchPriority="high" />
            </Link>

            <AppNav
              admin={admin}
              platformAdmin={platformAdmin}
              variant="desktop"
              giftCount={giftCount}
              initialNotifications={notificationSnapshot}
              unreadNews={unreadNews}
              playerId={player?.id}
              orderEventVisible={orderEventVisible}
              johtoRaidVisible={johtoRaidVisible}
              livePvpVisible={livePvpVisible}
              zikaTvLive={zikaTvLive}
            />

            {/* User + logout */}
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <Link
                href={player ? `/jogadores/${player.id}` : "/perfil"}
                className="hdr-user hidden min-w-0 max-w-[9.5rem] items-center gap-1.5 transition-opacity hover:opacity-80 sm:flex xl:max-w-[11.5rem]"
              >
                {/* Texto à esquerda */}
                <div className="hdr-userinfo min-w-0 flex-1 text-right">
                  <p
                    className="truncate text-xs font-medium leading-tight text-slate-200"
                    title={user.name ?? user.email ?? undefined}
                  >
                    {user.name ?? user.email}
                  </p>
                  {wallet != null && (
                    <span className="hdr-wallet mt-0.5 flex flex-col items-end gap-0.5 text-[10px] font-semibold leading-tight whitespace-nowrap">
                      <span className="text-[#FFCB05]">🪙 {wallet.balance.toLocaleString("pt-BR")} ZC</span>
                      <span className="text-cyan-300">◉ {ligaWallet?.balance.toLocaleString("pt-BR") ?? "0"} LC</span>
                    </span>
                  )}
                  {player?.ptcglNick && (
                    <span
                      className="hdr-nick block truncate text-[10px] leading-tight text-slate-500"
                      title={`@${player.ptcglNick}`}
                    >
                      @{player.ptcglNick}
                    </span>
                  )}
                </div>
                {/* Avatar à direita */}
                <div className="hdr-avatar h-8 w-8 shrink-0 overflow-hidden rounded-xl border border-border bg-slate-800">
                  {player?.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={player.avatarUrl}
                      alt="avatar"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[10px] font-bold text-slate-400">
                      {(user.name ?? user.email ?? "?")[0].toUpperCase()}
                    </div>
                  )}
                </div>
              </Link>
              {/* Logout — form POST evita prefetch do Next.js (que causava logout automático) */}
              {/* ZikaCoins — visible on mobile only (desktop shows in user card) */}
              {wallet != null && (
                <span className="flex flex-col items-end text-[9px] font-semibold leading-tight whitespace-nowrap sm:hidden">
                  <span className="text-[#FFCB05]">🪙 {wallet.balance.toLocaleString("pt-BR")}</span>
                  <span className="text-cyan-300">◉ {ligaWallet?.balance.toLocaleString("pt-BR") ?? "0"} LC</span>
                </span>
              )}
              <HeaderMinimizeToggle placement="top" />
              <LogoutButton />
              <RouteTutorialHelpButton />
              <Link
                href="/downloads"
                prefetch={false}
                aria-label="Download"
                title="Download"
                className="hdr-download relative flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg border border-[#FFCB05]/30 bg-[#FFCB05]/10 px-2 text-[9px] font-bold leading-none text-[#FFCB05] transition-colors hover:bg-[#FFCB05] hover:text-slate-950 sm:text-[10px]"
              >
                <Download size={13} className="shrink-0" />
                <span className="hidden whitespace-nowrap lg:inline">Download</span>
                <AndroidUpdateBadge />
              </Link>
            </div>
          </div>

          <div className="mx-auto flex max-w-[1536px] items-start">
            <div className="min-w-0 flex-1">
            <AppNav
              admin={admin}
              platformAdmin={platformAdmin}
              variant="mobile"
              giftCount={giftCount}
              initialNotifications={notificationSnapshot}
              unreadNews={unreadNews}
              playerId={player?.id}
              orderEventVisible={orderEventVisible}
              johtoRaidVisible={johtoRaidVisible}
              livePvpVisible={livePvpVisible}
              zikaTvLive={zikaTvLive}
            />
            </div>
            <HeaderMinimizeToggle placement="grid" />
          </div>
          {globalNotice.message && (
            <details className="group border-t border-[#FFCB05]/15 bg-[#FFCB05]/10">
              <summary className="mx-auto flex max-w-7xl cursor-pointer list-none items-center gap-2 px-4 py-2 text-xs font-semibold text-[#FFCB05] sm:px-6">
                <Megaphone size={14} />
                <span className="truncate">
                  Aviso da Liga: {globalNotice.message}
                </span>
                <span className="ml-auto text-[10px] text-[#FFCB05]/70 group-open:hidden">
                  abrir
                </span>
                <span className="ml-auto hidden text-[10px] text-[#FFCB05]/70 group-open:inline">
                  fechar
                </span>
              </summary>
              <div className="mx-auto max-w-7xl px-4 pb-3 text-sm leading-relaxed text-yellow-50 sm:px-6">
                {globalNotice.message}
              </div>
            </details>
          )}
          <LeagueTicker
            initialEvents={tickerEvents.map((event) => ({
              ...event,
              createdAt: event.createdAt.toISOString(),
            }))}
          />
        </header>

        {/* Main content */}
        <main
          data-tutorial="page-content"
          className="mx-auto min-w-0 max-w-7xl px-3 py-4 sm:px-6 sm:py-8"
        >
          {children}
        </main>
        <FcmTokenRegistrar userId={user.id} />
        <AchievementNotifier />
        <SpecMiniPlayer />
        <SpecBroadcastControlDock />
        {player && <DesktopChatDockLoader initialUnreadCount={notificationSnapshot.messageCount} />}
        {!admin && <WelcomeScreen />}
      </div>
    </>
  );
}
