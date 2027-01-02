import Link from "next/link";
import { GlobalResetPanel } from "./_components/global-reset-panel";
import { BirthdayRouletteDebug } from "./_components/birthday-roulette-debug";
import { WelcomeScreenPreview } from "./_components/welcome-screen-preview";
import { WelcomeBackPreview } from "./_components/welcome-back-preview";
import { RetrospectivaAdmin } from "./_components/retrospectiva-admin";
import { DeckReminderPanel } from "./_components/deck-reminder-panel";
import { BulkSendPanel } from "./_components/bulk-send-panel";
import { MascotSocialPanel } from "./_components/mascot-social-panel";
import { AdminExpeditionPanel } from "./_components/admin-expedition-panel";
import { AdminMascotPanel } from "./_components/admin-mascot-panel";
import { UserAccountPanel } from "./_components/user-account-panel";
import { MigrateImagesPanel } from "./_components/migrate-images-panel";
import { VipSchedulePanel } from "./_components/vip-schedule-panel";
import { AdminCommunicationPanel } from "./_components/admin-communication-panel";
import { RunawayRevertPanel } from "./_components/runaway-revert-panel";
import { GamemasterPanel } from "./_components/gamemaster-panel";
import { TimedGameBonusPanel } from "./_components/timed-game-bonus-panel";
import { CombatTestPanel } from "./_components/combat-test-panel";
import { TrainingMilestonesLab } from "./_components/training-milestones-lab";
import { JohtoAdminControls } from "../combates/raid-johto/_components/johto-admin-controls";
import { getJohtoAdminSummary } from "@/lib/johto-raid";
import { getJohtoInvitationPreviewCandidates } from "@/lib/johto-invitation";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calendar,
  Gift,
  Package,
  ShieldCheck,
  ScrollText,
  Swords,
  Trophy,
  Dna,
  Users
} from "lucide-react";
import { MatchStatus, TournamentStatus, UserStatus } from "@prisma/client";
import { isAdmin, requireAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { getGlobalNotice, getAckNotice, getPatchNotes, getServerCostGoal } from "@/lib/app-settings";
import { ensureSyncChallengeItems } from "@/lib/sync-challenge";
import { adminListActiveVips, adminGetSchedule, adminListScheduleLabels } from "@/app/(app)/passe-apoiador/actions";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { Button } from "@/components/ui/button";
import { getTimedGameBonusEvents } from "@/lib/timed-game-bonuses";
import { getSantaSettingFresh } from "@/lib/papai-noel";
import { SantaPanel } from "./_components/santa-panel";
import { listManagedForms } from "./actions";
import { FormsPoolManager } from "./_components/forms-pool-manager";
import { EvolutionDebug } from "./_components/evolution-debug";
import { MascotSpriteViewer } from "./_components/mascot-sprite-viewer";
import { AdminTabs } from "./_components/admin-tabs";
import { AbilityFeedbackPanel } from "./_components/ability-feedback-panel";
import { Season2SurveyPanel } from "./_components/season2-survey-panel";
import { LigaCashPanel } from "./_components/liga-cash-panel";
import { TrainingJourneyAdminPanel } from "./_components/training-journey-admin-panel";

const adminCards = [
  {
    href: "/admin/ocorrencias",
    title: "Ocorrências misteriosas",
    description: "Afastar mascotes por um tempo com avisos misteriosos, acompanhar ativas e retornar.",
    icon: AlertTriangle
  },
  {
    href: "/admin/mascotes",
    title: "Catálogo de mascotes",
    description: "Editar mascotes por jogador, corrigir tipos e cadastrar espécies customizadas.",
    icon: Dna
  },
  {
    href: "/admin/logs",
    title: "Logs e auditoria",
    description: "Consultar jogadores, EXP, itens, ovos, expedições, ZC, presentes e bazar.",
    icon: ScrollText
  },
  {
    href: "/torneios",
    title: "Gerenciar torneios",
    description: "Criar torneios, publicar, iniciar, editar dias e acessar resultados.",
    icon: Trophy
  },
  {
    href: "/jogadores",
    title: "Gerenciar jogadores",
    description: "Aprovar contas, editar perfis, resetar senhas e acompanhar status.",
    icon: Users
  },
  {
    href: "/codigos",
    title: "Códigos TCG",
    description: "Importar, enviar, revogar e revisar codigos de booster.",
    icon: Package
  },
  {
    href: "/admin/codigos-resgate",
    title: "Códigos de resgate",
    description: "Criar códigos que dão ovos, itens, pedras e itens de liga, com data de expiração.",
    icon: Gift
  },
  {
    href: "/caixa-de-presentes",
    title: "Presentes",
    description: "Verificar o fluxo de presentes e resgates dos jogadores.",
    icon: Gift
  },
  {
    href: "/ranking",
    title: "Ranking geral",
    description: "Conferir pontuacao global e filtros por temporada.",
    icon: BarChart3
  },
  {
    href: "/temporadas",
    title: "Temporadas",
    description: "Organizar grupos de campeonatos por temporada.",
    icon: Calendar
  }
];

export default async function AdminPage() {
  const currentUser = await requireAdmin();

  const [
    pendingUsers,
    activeTournaments,
    draftTournaments,
    pendingMatches,
    disputedMatches,
    availableCodes,
    invalidCodes,
    pendingDecks,
    recentAuditLogs,
    globalNotice,
    gamemasters,
    timedGameBonusEvents,
    santaSetting,
  ] = await Promise.all([
    prisma.user.count({ where: { status: UserStatus.PENDING_APPROVAL } }),
    prisma.tournament.count({ where: { status: { in: [TournamentStatus.REGISTRATION_OPEN, TournamentStatus.IN_PROGRESS] } } }),
    prisma.tournament.count({ where: { status: TournamentStatus.DRAFT } }),
    prisma.match.count({ where: { status: MatchStatus.PENDING_CONFIRMATION } }),
    prisma.match.count({ where: { status: MatchStatus.DISPUTED } }),
    prisma.boosterCode.count({ where: { status: "AVAILABLE" } }),
    prisma.boosterCode.count({ where: { status: "INVALIDATED" } }),
    prisma.deckSubmission.count({ where: { status: "SUBMITTED" } }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { actor: { select: { name: true, email: true } } }
    }),
    getGlobalNotice(),
    isAdmin(currentUser.role)
      ? prisma.player.findMany({
          where: { user: { role: "GAMEMASTER" } },
          orderBy: { displayName: "asc" },
          select: { id: true, displayName: true, ptcglNick: true },
        })
      : Promise.resolve([]),
    getTimedGameBonusEvents(),
    getSantaSettingFresh().catch(() => ({ enabled: true, ignoreWindow: false, prizes: {}, extraSlots: [] })),
  ]);

  // Lote 2 (independentes) — tudo que era sequencial agora roda em paralelo.
  // A página admin re-renderiza inteira após CADA Server Action (padrão do
  // App Router); manter tudo paralelo evita que salvar um aviso espere ~11
  // idas-e-voltas ao banco.
  const [
    , // ensureSyncChallengeItems (idempotente; só precisa completar)
    vipsResult,
    scheduleLabels,
    allShopItems,
    managedForms,
    johtoSummary,
    ackNotice,
    patchNotes,
    serverCostGoal,
    paidPassOrders,
  ] = await Promise.all([
    prisma.$transaction((tx) => ensureSyncChallengeItems(tx)),
    adminListActiveVips(),
    adminListScheduleLabels(),
    prisma.shopItem.findMany({
      orderBy: [{ type: "asc" }, { active: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, type: true, rarity: true, active: true },
    }),
    // Catálogo de formas é exclusivo do admin de plataforma (a action redireciona
    // Gamemasters), por isso só chamamos quando isAdmin.
    isAdmin(currentUser.role) ? listManagedForms() : Promise.resolve([]),
    isAdmin(currentUser.role) ? getJohtoAdminSummary() : Promise.resolve(null),
    getAckNotice(),
    getPatchNotes(),
    getServerCostGoal(),
    prisma.ligaCashOrder.findMany({
      where: { status: "PAID", productType: "SUPPORTER_PASS", fulfilledAt: null },
      orderBy: { paidAt: "asc" },
      take: 100,
    }),
  ]);

  // Lote 3 — dependem dos resultados do lote 2.
  const [allSchedules, johtoPreviewCandidates, johtoTestMascots, paidPassPlayers, nextPassConfig] = await Promise.all([
    Promise.all(scheduleLabels.map(label => adminGetSchedule(label).then(r => ({
      label: r.label,
      schedule: r.schedule,
      isCustom: r.isCustom,
      allowRetroactiveClaims: r.allowRetroactiveClaims,
      displayTitle: r.displayTitle,
      description: r.description,
      flavorText: r.flavorText,
      isCurrentStorePass: r.isCurrentStorePass,
      isNextStorePass: r.isNextStorePass,
    })))),
    johtoSummary ? getJohtoInvitationPreviewCandidates() : Promise.resolve([]),
    johtoSummary
      ? prisma.mascot.findMany({
          where: { player: { userId: currentUser.id }, arenaState: "FREE", expeditions: { none: { status: "ACTIVE" } } },
          select: { id: true, pokemonId: true, isShiny: true, nickname: true, level: true, statForce: true, statAgility: true, statInstinct: true, statVitality: true, statCharisma: true },
          orderBy: { level: "desc" }, take: 250,
        })
      : Promise.resolve([]),
    paidPassOrders.length ? prisma.player.findMany({ where: { id: { in: paidPassOrders.map(order => order.playerId) } }, select: { id: true, displayName: true } }) : Promise.resolve([]),
    prisma.passScheduleConfig.findFirst({ where: { isNextStorePass: true }, select: { id: true, displayTitle: true, allowRetroactiveClaims: true, storeActivationAt: true, storeActivationRetroactive: true } }),
  ]);
  const paidPassNames = new Map(paidPassPlayers.map(player => [player.id, player.displayName]));
  // Calendário do próximo passe + lista de reservados (para a inclusão em massa).
  const nextReservations = nextPassConfig
    ? paidPassOrders.filter(o => o.passOfferSlot === "NEXT" && (o.passScheduleKey === nextPassConfig.id || o.passScheduleKey === null))
        .map(o => ({ id: o.id, playerName: paidPassNames.get(o.playerId) ?? "Jogador removido", paidAt: o.paidAt?.toISOString() ?? null, manual: o.provider === "ADMIN_MANUAL" }))
    : [];

  const tabs = [
    { id: "geral", label: "Visão geral", content: (
      <>
      <div className="rounded-2xl border border-[#FFCB05]/20 bg-gradient-to-r from-[#1A1A2E] via-[#201d38] to-[#1A1A2E] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-500">Liga Zikachu</p>
            <h1 className="font-pixel text-base text-[#FFCB05]">Painel Admin</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-400">
              Central para operar torneios, jogadores, resultados, codigos, rankings e auditoria.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/mundo">
              <Button variant="outline" className="border-sky-400/40 text-sky-200 hover:bg-sky-500/10">
                Painel do World Mode
              </Button>
            </Link>
            <Link href="/admin/criador-personagem/pecas">
              <Button variant="outline" className="border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/10">
                Peças do personagem
              </Button>
            </Link>
            <Link href="/admin/replay-lab">
              <Button variant="outline" className="border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/10">
                Lab de Replay
              </Button>
            </Link>
            <Link href="/torneios/novo">
              <Button className="bg-[#FFCB05] text-[#1A1A2E] hover:bg-[#FFD700]">
                Criar torneio
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Ações prioritárias — itens que precisam de atenção do admin */}
      {(pendingUsers > 0 || pendingMatches > 0 || disputedMatches > 0 || pendingDecks > 0) && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-amber-400">Ações pendentes</p>
          <div className="flex flex-wrap gap-2">
            {pendingUsers > 0 && (
              <Link href="/jogadores?status=PENDING_APPROVAL">
                <button className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors">
                  <ShieldCheck size={16} /> {pendingUsers} conta{pendingUsers > 1 ? "s" : ""} aguardando aprovação
                </button>
              </Link>
            )}
            {pendingMatches > 0 && (
              <Link href="/torneios">
                <button className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors">
                  <Swords size={16} /> {pendingMatches} partida{pendingMatches > 1 ? "s" : ""} aguardando confirmação
                </button>
              </Link>
            )}
            {disputedMatches > 0 && (
              <Link href="/torneios">
                <button className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/20 transition-colors">
                  <AlertTriangle size={16} /> {disputedMatches} resultado{disputedMatches > 1 ? "s" : ""} disputado{disputedMatches > 1 ? "s" : ""}
                </button>
              </Link>
            )}
            {pendingDecks > 0 && (
              <Link href="/torneios">
                <button className="flex items-center gap-2 rounded-lg border border-[#FFCB05]/30 bg-[#FFCB05]/5 px-3 py-2 text-sm font-semibold text-[#FFCB05] hover:bg-[#FFCB05]/10 transition-colors">
                  <BookOpen size={16} /> {pendingDecks} deck{pendingDecks > 1 ? "s" : ""} enviado{pendingDecks > 1 ? "s" : ""} para revisar
                </button>
              </Link>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/jogadores?status=PENDING_APPROVAL">
          <StatCard label="Contas pendentes" value={pendingUsers} icon={<ShieldCheck size={22} />} highlight={pendingUsers > 0} className="cursor-pointer transition-colors hover:border-[#FFCB05]/30" />
        </Link>
        <Link href="/torneios">
          <StatCard label="Torneios ativos" value={activeTournaments} icon={<Trophy size={22} />} className="cursor-pointer transition-colors hover:border-[#FFCB05]/30" />
        </Link>
        <Link href="/torneios">
          <StatCard label="Partidas p/ confirmar" value={pendingMatches} icon={<Swords size={22} />} highlight={pendingMatches > 0} className="cursor-pointer transition-colors hover:border-[#FFCB05]/30" />
        </Link>
        <Link href="/torneios">
          <StatCard label="Resultados disputados" value={disputedMatches} icon={<AlertTriangle size={22} />} highlight={disputedMatches > 0} className="cursor-pointer transition-colors hover:border-[#FFCB05]/30" />
        </Link>
        <Link href="/torneios">
          <StatCard label="Rascunhos" value={draftTournaments} icon={<BookOpen size={22} />} className="cursor-pointer transition-colors hover:border-[#FFCB05]/30" />
        </Link>
        <Link href="/torneios">
          <StatCard label="Decks p/ revisar" value={pendingDecks} icon={<BookOpen size={22} />} highlight={pendingDecks > 0} className="cursor-pointer transition-colors hover:border-[#FFCB05]/30" />
        </Link>
        <Link href="/codigos">
          <StatCard label="Codigos disponiveis" value={availableCodes} icon={<Package size={22} />} className="cursor-pointer transition-colors hover:border-[#FFCB05]/30" />
        </Link>
        <Link href="/codigos">
          <StatCard label="Codigos invalidos" value={invalidCodes} icon={<AlertTriangle size={22} />} highlight={invalidCodes > 0} className="cursor-pointer transition-colors hover:border-[#FFCB05]/30" />
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {adminCards.map(({ href, title, description, icon: Icon }) => (
          <Link key={href} href={href}>
            <Card className="h-full transition-colors hover:border-[#FFCB05]/30 hover:bg-slate-900/80">
              <Icon size={22} className="mb-3 text-[#FFCB05]" />
              <CardTitle className="text-base">{title}</CardTitle>
              <CardDescription className="mt-2">{description}</CardDescription>
            </Card>
          </Link>
        ))}
      </div>

      <Card>
        <CardTitle className="mb-4 text-base">Ultimas acoes registradas</CardTitle>
        {recentAuditLogs.length === 0 ? (
          <p className="text-sm text-slate-400">Nenhuma acao registrada ainda.</p>
        ) : (
          <ul className="divide-y divide-border">
            {recentAuditLogs.map((log) => (
              <li key={log.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium text-white">{log.action}</p>
                  <p className="text-xs text-slate-500">
                    {log.entityType} - {log.actor?.name ?? log.actor?.email ?? "Sistema"}
                  </p>
                </div>
                <time className="text-xs text-slate-500">
                  {new Date(log.createdAt).toLocaleString("pt-BR")}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Card>

      </>
    ) },
    { id: "jogadores", label: "Jogadores e contas", content: (
      <>
      <UserAccountPanel />
      {isAdmin(currentUser.role) && <GamemasterPanel initialGamemasters={gamemasters} />}
      <RunawayRevertPanel />
      </>
    ) },
    { id: "comunicacao", label: "Comunicação", content: (
      <>
      <AdminCommunicationPanel initialNotice={globalNotice.message} initialAck={{ title: ackNotice.title, content: ackNotice.content, buttonText: ackNotice.buttonText, active: ackNotice.active, version: ackNotice.version }} initialPatchNotes={patchNotes.notes} initialServerCostGoal={serverCostGoal} />
      <BulkSendPanel items={allShopItems} />
      <DeckReminderPanel />
      </>
    ) },
    { id: "economia", label: "Economia e passes", content: (
      <>
      <LigaCashPanel
        orders={paidPassOrders.map(order => ({ id: order.id, playerName: paidPassNames.get(order.playerId) ?? "Jogador removido", paidAt: order.paidAt?.toISOString() ?? null, offerSlot:order.passOfferSlot, passLabel:order.productLabel }))}
        nextPass={nextPassConfig ? { label: nextPassConfig.displayTitle?.trim() || "Passe do mês seguinte", retroactive: nextPassConfig.storeActivationRetroactive, activationLocal: nextPassConfig.storeActivationAt ? nextPassConfig.storeActivationAt.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) : null } : null}
        nextReservations={nextReservations}
      />
      <TimedGameBonusPanel initialEvents={timedGameBonusEvents} />
      <SantaPanel initial={santaSetting} windowLabel="01/12/2026 00:00 a 26/12/2026 00:00 (BRT)" />
      <VipSchedulePanel
        allSchedules={allSchedules}
        activeVips={(vipsResult.passes ?? []).map(p => ({
          passId: p.id,
          displayName: p.player.displayName,
          passLabel: p.passLabel ?? "Passe Apoiador",
          expiresAt: p.expiresAt,
          totalDays: Math.max(1, Math.min(30, Math.ceil((new Date(p.expiresAt).getTime() - new Date(p.startsAt).getTime()) / 86400000))),
          daysRemaining: Math.max(0, Math.ceil((new Date(p.expiresAt).getTime() - Date.now()) / 86400000)),
          claimedDays: p.claimsCount,
          allowRetroactiveClaims: p.allowRetroactiveClaims,
        }))}
      />
      </>
    ) },
    { id: "mascotes", label: "Mascotes", content: (
      <>
      <MascotSocialPanel />
      <AdminExpeditionPanel />
      <AdminMascotPanel />
      <TrainingJourneyAdminPanel />
      {/* ── Formas de Pokémon: pools de ovo + visualizador ── */}
      {isAdmin(currentUser.role) && <div className="rounded-2xl border border-border bg-slate-950/50 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen size={16} className="text-[#FFCB05]" />
          <h3 className="font-semibold text-slate-200">Mascotes — liga/desliga nos drops de ovo</h3>
        </div>
        <p className="text-xs text-slate-500">
          Lista <strong className="text-slate-300">todos os mascotes</strong> (Pokédex 1–1025 + formas, megas e espécies custom). Marque para <strong className="text-slate-300">ligar</strong> no sorteio de ovos; desmarque para removê-lo do drop.
          As formas recém-adicionadas entram <strong className="text-slate-300">desligadas</strong>; as espécies que já estavam no jogo continuam ligadas.
          Desligar só tira o mascote de novos drops — <strong className="text-slate-300">nunca apaga</strong> mascotes que já têm dono.
        </p>
        <FormsPoolManager forms={managedForms} />
      </div>}

      {/* ── Visualizador de sprites de mascotes ── */}
      <div className="rounded-2xl border border-border bg-slate-950/50 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen size={16} className="text-[#FFCB05]" />
          <h3 className="font-semibold text-slate-200">Visualizador de mascotes</h3>
        </div>
        <p className="text-xs text-slate-500">Digite o nome ou o ID de um mascote para ver o sprite (inclui as novas formas).</p>
        <MascotSpriteViewer />
      </div>

      </>
    ) },
    ...(johtoSummary ? [{ id: "eventos", label: "Eventos", content: (
      <>
      <JohtoAdminControls summary={johtoSummary} testMascots={johtoTestMascots} invitationCandidates={johtoPreviewCandidates} />
      </>
    ) }] : []),
    { id: "testes", label: "Testes e simulações", content: (
      <>
      <CombatTestPanel />
      <TrainingMilestonesLab />
      <div className="rounded-2xl border border-border bg-slate-900/40 p-4 space-y-4">
        <div>
          <h2 className="mb-2 text-sm font-semibold text-slate-200">🎂 Aniversário</h2>
          <p className="mb-3 text-xs text-slate-500">Teste a roleta de presentes de aniversário (apenas simulação — nada é entregue).</p>
          <BirthdayRouletteDebug />
        </div>
        <div className="border-t border-border/60 pt-3">
          <h2 className="mb-2 text-sm font-semibold text-slate-200">✨ Evolução</h2>
          <p className="mb-3 text-xs text-slate-500">Escolha um Pokémon e veja a animação de evolução.</p>
          <EvolutionDebug />
        </div>
        <div className="border-t border-border/60 pt-3">
          <h2 className="mb-2 text-sm font-semibold text-slate-200">👋 Boas-vindas</h2>
          <p className="mb-3 text-xs text-slate-500">Visualize a tela de boas-vindas que aparece no primeiro login do jogador.</p>
          <WelcomeScreenPreview />
        </div>
        <div className="border-t border-border/60 pt-3">
          <h2 className="mb-2 text-sm font-semibold text-slate-200">🎁 Retorno de jogador ausente</h2>
          <p className="mb-3 text-xs text-slate-500">Veja o banner animado e o passe gratuito de 7 dias exibidos a quem volta após 35 dias (só simulação, nada é entregue).</p>
          <WelcomeBackPreview />
        </div>
        {isAdmin(currentUser.role) && <div className="border-t border-border/60 pt-3">
          <h2 className="mb-2 text-sm font-semibold text-slate-200">🎞️ Retrospectiva</h2>
          <p className="mb-3 text-xs text-slate-500">Veja a retrospectiva do ano com os dados reais de qualquer jogador (só leitura, com música). Ainda não é exibida aos jogadores.</p>
          <RetrospectivaAdmin />
        </div>}
      </div>
      </>
    ) },
    { id: "habilidades", label: "Habilidades", content: <AbilityFeedbackPanel /> },
    { id: "pesquisa", label: "Pesquisa T2", content: <Season2SurveyPanel /> },
    { id: "sistema", label: "Sistema", content: (
      <>
      <MigrateImagesPanel />
      <GlobalResetPanel />
      </>
    ) },
  ];

  return <AdminTabs tabs={tabs} />;
}
