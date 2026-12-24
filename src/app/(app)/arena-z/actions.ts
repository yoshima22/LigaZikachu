"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, isAdmin, requireAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import {
  addMascotToArenaTeam,
  adminSetMascotArenaState,
  adminRepairArenaStates,
  applyPassiveIncomeForPlayer,
  claimArenaTutorialBonus,
  createArenaTeam,
  deleteArenaTeam,
  getTeamTimeMultiplier,
  applyMultiplierToVault,
  healMascotSus,
  healMascotsSus,
  lockBotForTeam,
  purgeAdminArenaData,
  listAllArenaTeamsForAdmin,
  deleteAllArenaTeams,
  retireArenaTeam,
  runBotBattle,
  runOpportunisticAttack,
  runPvpBattle,
  setArenaTeamMemberCombatRole,
  markPvpDefenseSeenForTeam,
  useSusShield,
} from "@/lib/arena-z";
import type { ArenaDifficulty } from "@/lib/arena-z";
import { sendNotificationToUser } from "@/lib/notifications";
import { pilotEnabled } from "@/lib/companion/pilot";
import { arenaAttackEvent } from "@/lib/companion/events";
import { publishCompanionNotification } from "@/lib/companion/event-store";
import { trackGachaObjective } from "@/lib/gacha";
import { getPokemonTypes } from "@/lib/mascot-data";

type ArenaStaleNotice = {
  attackerName?: string | null;
  happenedAt?: string | null;
  battleId?: string | null;
  message: string;
};

async function getCurrentPlayerId() {
  const user = await getSessionUser();
  if (!user) throw new Error("Nao autenticado.");
  const player = await getSessionPlayer(user.id);
  if (!player) throw new Error("Perfil de jogador nao encontrado.");
  return player.id;
}

async function checkTeamStaleFromIncomingAttack(
  playerId: string,
  teamId: string,
  knownUpdatedAt?: string | null,
): Promise<ArenaStaleNotice | null> {
  if (!knownUpdatedAt) return null;
  const knownDate = new Date(knownUpdatedAt);
  if (Number.isNaN(knownDate.getTime())) return null;

  const team = await prisma.arenaTeam.findUnique({
    where: { id: teamId },
    select: { playerId: true, updatedAt: true, status: true },
  });
  if (!team || team.playerId !== playerId) return null;
  if (team.updatedAt <= knownDate) return null;

  const battle = await prisma.arenaBattle.findFirst({
    where: {
      type: "PVP",
      defenseTeamId: teamId,
      defenderPlayerId: playerId,
      createdAt: { gt: knownDate },
    },
    include: { attackerPlayer: { select: { displayName: true, ptcglNick: true } } },
    orderBy: { createdAt: "desc" },
  });

  if (!battle) {
    return {
      message: "Sua equipe mudou depois que esta tela foi carregada. Atualize a Arena antes de iniciar outro combate.",
    };
  }

  const attackerName = battle.attackerPlayer?.displayName ?? battle.attackerPlayer?.ptcglNick ?? "outro jogador";
  return {
    attackerName,
    happenedAt: battle.createdAt.toISOString(),
    battleId: battle.id,
    message: `${attackerName} atacou sua equipe antes desta acao. Atualize para ver o combate resolvido e o estado atual do cofre/mascotes.`,
  };
}

/** Grava a habilidade preferida (só as válidas para o mascote) e a prioridade da equipe. */
async function saveTeamAbilities(playerId: string, teamId: string, mascotIds: string[], picks?: Record<string, string>, order?: string[]) {
  const { availableAbilities } = await import("@/lib/abilities");
  const owned = await prisma.mascot.findMany({ where: { id: { in: mascotIds }, playerId }, select: { id: true, pokemonId: true, hiddenAbilityUnlocked: true } });
  for (const m of owned) {
    const slug = picks?.[m.id];
    if (slug && availableAbilities(m.pokemonId, m.hiddenAbilityUnlocked, "REAL").includes(slug)) {
      await prisma.mascot.update({ where: { id: m.id }, data: { abilityChoice: slug } });
    }
  }
  if (order) {
    const ids = new Set(mascotIds);
    await prisma.arenaTeam.update({ where: { id: teamId }, data: { abilityOrder: [...new Set(order)].filter((id) => ids.has(id)) } });
  }
}

export async function createArenaTeamAction(mascotIds: string[], name: string, roomLevel: number, combatRoles?: Record<string, string>, isTraining = false, abilityPicks?: Record<string, string>, abilityOrder?: string[]): Promise<{ error?: string }> {
  try {
    const playerId = await getCurrentPlayerId();
    const { ARENA_ROOMS } = await import("@/lib/arena-z");
    if (!isTraining && !ARENA_ROOMS.includes(roomLevel as typeof ARENA_ROOMS[number])) return { error: "Sala inválida." };
    const [{ getBattleModeDivision }, { validateBattleDivision }] = await Promise.all([import("@/lib/battle-division-settings"), import("@/lib/battle-divisions")]);
    const [division, mascots] = await Promise.all([getBattleModeDivision("ARENA_Z"), prisma.mascot.findMany({ where: { id: { in: mascotIds }, playerId }, select: { id: true, megaEvolvedAt: true, megaEvolvedFromPokemonId: true } })]);
    const divisionCheck = validateBattleDivision(mascots, division); if (!divisionCheck.valid) return { error: divisionCheck.message };
    const team = await createArenaTeam(playerId, name, mascotIds, roomLevel as typeof ARENA_ROOMS[number] | -1, combatRoles, isTraining);
    if (abilityPicks || abilityOrder) await saveTeamAbilities(playerId, team.id, mascotIds, abilityPicks, abilityOrder);
    revalidateTag("arena-active-teams");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao criar equipe." };
  }
}

/** Remonta as habilidades de uma equipe ativa: escolha por mascote e ordem de prioridade (independe do slot). */
export async function setArenaTeamAbilitiesAction(teamId: string, abilityPicks: Record<string, string>, abilityOrder: string[]): Promise<{ error?: string }> {
  try {
    const playerId = await getCurrentPlayerId();
    const team = await prisma.arenaTeam.findUnique({ where: { id: teamId }, select: { playerId: true, status: true, members: { select: { mascotId: true } } } });
    if (!team || team.playerId !== playerId) return { error: "Equipe não encontrada." };
    if (team.status !== "ACTIVE") return { error: "A equipe não está ativa." };
    await saveTeamAbilities(playerId, teamId, team.members.map((m) => m.mascotId), abilityPicks, abilityOrder);
    revalidateTag("arena-active-teams");
    revalidatePath("/arena-z");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao salvar as habilidades." };
  }
}

export async function addMascotToArenaTeamAction(teamId: string, mascotId: string): Promise<{ error?: string }> {
  try {
    const playerId = await getCurrentPlayerId();
    await addMascotToArenaTeam(playerId, teamId, mascotId);
    revalidateTag("arena-active-teams");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao adicionar mascote." };
  }
}

export async function setArenaTeamMemberCombatRoleAction(teamId: string, mascotId: string, combatRole: string): Promise<{ error?: string }> {
  try {
    const playerId = await getCurrentPlayerId();
    await setArenaTeamMemberCombatRole(playerId, teamId, mascotId, combatRole);
    revalidateTag("arena-active-teams");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao alterar postura." };
  }
}

export async function claimArenaTutorialBonusAction(): Promise<{ error?: string; claimed?: boolean }> {
  try {
    const playerId = await getCurrentPlayerId();
    return await claimArenaTutorialBonus(playerId);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro." };
  }
}

export async function runBotBattleAction(teamId: string, difficulty: ArenaDifficulty = "normal"): Promise<{ error?: string; stale?: ArenaStaleNotice; result?: Awaited<ReturnType<typeof runBotBattle>> }> {
  try {
    const playerId = await getCurrentPlayerId();
    // Nota: NÃO fazemos checkTeamStaleFromIncomingAttack aqui porque lockBotAction
    // já o fez E porque o próprio lockBot muda updatedAt, causando falso positivo.
    // O bloqueio por PvP não-visto é tratado dentro de runBotBattle via getUnseenPvpAttack.
    const result = await runBotBattle(playerId, teamId, difficulty);
    if (result.result === "ATTACKER_WIN") after(() => trackGachaObjective(playerId, "ARENA_Z"));
    // Não revalidamos aqui para que o modal de resultado/animação permaneça aberto.
    // O router.refresh() é chamado pelo cliente ao fechar o modal.
    return { result };
  } catch (err) {
    // blockedByUnseenPvp: converte em stale notice para mostrar modal de PvP não visto
    if (err instanceof Error && (err as Error & { blockedByUnseenPvp?: boolean; unseenPvp?: { attackerName: string; happenedAt: Date; battleId: string } }).blockedByUnseenPvp) {
      const pvp = (err as Error & { unseenPvp: { attackerName: string; happenedAt: Date; battleId: string } }).unseenPvp;
      return { stale: { attackerName: pvp.attackerName, happenedAt: pvp.happenedAt.toISOString(), battleId: pvp.battleId, message: err.message } };
    }
    return { error: err instanceof Error ? err.message : "Erro ao combater bot." };
  }
}

export type ArenaPveBatchTeamReport = {
  teamId: string;
  teamName: string;
  order: number;
  state: "COMPLETED" | "UNAVAILABLE" | "SKIPPED";
  message: string;
  won?: boolean;
  botName?: string;
  rounds?: number;
  coinsAdded?: number;
  expAdded?: number;
  injuredMascots?: string[];
  teamDefeated?: boolean;
};

/** Executa, em sequência, um PvE para cada equipe ativa normal do jogador. */
export async function runArenaPveBatchAction(difficulty: ArenaDifficulty = "normal"): Promise<{ error?: string; reports?: ArenaPveBatchTeamReport[] }> {
  try {
    const playerId = await getCurrentPlayerId();
    const teams = await prisma.arenaTeam.findMany({
      where: { playerId, status: "ACTIVE", isTraining: false },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
      take: 3,
    });
    if (teams.length === 0) return { error: "Você não possui equipes normais ativas para o PvE." };

    const reports: ArenaPveBatchTeamReport[] = [];
    let stopMessage: string | null = null;

    for (const [index, team] of teams.entries()) {
      const order = index + 1;
      if (stopMessage) {
        reports.push({ teamId: team.id, teamName: team.name, order, state: "SKIPPED", message: stopMessage });
        continue;
      }

      try {
        await lockBotForTeam(playerId, team.id, difficulty);
        const result = await runBotBattle(playerId, team.id, difficulty);
        if (result.result === "ATTACKER_WIN") after(() => trackGachaObjective(playerId, "ARENA_Z"));
        const teamDefeated = Boolean(result.teamDefeated);
        reports.push({
          teamId: team.id,
          teamName: team.name,
          order,
          state: "COMPLETED",
          message: teamDefeated
            ? `Time ${order} foi derrotado por completo; a sequência foi encerrada.`
            : result.won ? "Vitória: loot adicionado ao cofre desta equipe." : "Derrota: a equipe permanece na Arena.",
          won: result.won,
          botName: result.botName,
          rounds: result.rounds,
          coinsAdded: result.reward.coins,
          expAdded: result.reward.exp,
          injuredMascots: result.injuredMascots,
          teamDefeated,
        });
        if (teamDefeated) {
          stopMessage = `Não iniciado: o Time ${order} foi derrotado no PvE e encerrou esta sequência.`;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Não foi possível iniciar o combate PvE.";
        reports.push({ teamId: team.id, teamName: team.name, order, state: "UNAVAILABLE", message });
        if (message.includes("limite diário") || message.includes("limite diario")) {
          stopMessage = `Não iniciado: o limite diário de PvE foi alcançado antes do Time ${order + 1}.`;
        }
      }
    }

    revalidateTag("arena-active-teams");
    revalidatePath("/arena-z");
    return { reports };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Não foi possível executar o PvE em sequência." };
  }
}

export async function runPvpBattleAction(attackTeamId: string, defenseTeamId: string, attackTeamKnownUpdatedAt?: string): Promise<{ error?: string; stale?: ArenaStaleNotice; result?: Awaited<ReturnType<typeof runPvpBattle>> }> {
  try {
    const playerId = await getCurrentPlayerId();
    const defenseOwner = await prisma.arenaTeam.findUnique({
      where: { id: defenseTeamId },
      select: {
        playerId: true,
        player: { select: { userId: true } },
        members: { select: { mascot: { select: { pokemonId: true } } } },
      },
    });
    const stale = await checkTeamStaleFromIncomingAttack(playerId, attackTeamId, attackTeamKnownUpdatedAt);
    if (stale) return { stale };
    const result = await runPvpBattle(playerId, attackTeamId, defenseTeamId);
    if (result.result === "ATTACKER_WIN") after(() => Promise.allSettled([
      trackGachaObjective(playerId, "ARENA_Z"),
      ...(defenseOwner && !result.isTrainingBattle ? [trackGachaObjective(playerId, "COMBATE_PVP", 1, {
        won: true,
        opponentPlayerId: defenseOwner.playerId,
        pokemonIds: defenseOwner.members.map((member) => member.mascot.pokemonId),
        pokemonTypes: defenseOwner.members.flatMap((member) => getPokemonTypes(member.mascot.pokemonId)),
      })] : []),
    ]).then(() => undefined));
    if (defenseOwner && !result.isTrainingBattle && result.knockedOutOpponents.length > 0) {
      after(() => Promise.allSettled(result.knockedOutOpponents
        .filter((opponent) => opponent.pokemonId > 0)
        .map((opponent) => trackGachaObjective(playerId, "COMBATE_KO", 1, {
          opponentPlayerId: defenseOwner.playerId,
          pokemonIds: [opponent.pokemonId],
          pokemonTypes: getPokemonTypes(opponent.pokemonId),
          attackerPokemonId: opponent.attackerPokemonId,
          attackerPokemonTypes: getPokemonTypes(opponent.attackerPokemonId),
        }))).then(() => undefined));
    }
    if (defenseOwner && defenseOwner.playerId !== playerId && !result.isTrainingBattle) {
      const outcome = result.result === "DEFENDER_WIN"
        ? "Seu time venceu a defesa!"
        : result.result === "ATTACKER_WIN"
          ? "Seu time foi derrotado."
          : "O combate terminou empatado.";
      after(async () => {
        if (result.battleId && pilotEnabled()) {
          const event = arenaAttackEvent(result.battleId, result.playerTeamName, outcome);
          await publishCompanionNotification([defenseOwner.player.userId], event, event, "ARENA").catch(() => undefined);
        }
        await sendNotificationToUser(defenseOwner.player.userId, {
          title: "Seu time foi atacado na Arena-Z!",
          body: `${result.playerTeamName} atacou sua equipe. ${outcome}`,
          url: "/arena-z",
          data: { source: "arena-z-defense", attackTeamId, defenseTeamId },
          category: "ARENA",
        }).catch(() => undefined);
      });
    }
    // Cofres/neutralização/estado mudaram: sem isso o router.refresh() do cliente relê o cache de 60s.
    // Em after(): dentro da action, a revalidação recarrega a página na hora, o alvo some da lista
    // e o botão que exibe o replay é desmontado no meio da animação.
    after(() => revalidateTag("arena-active-teams"));
    return { result };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao resolver PvP." };
  }
}

export async function retireArenaTeamAction(teamId: string): Promise<{ error?: string; stale?: ArenaStaleNotice }> {
  try {
    const playerId = await getCurrentPlayerId();
    // Nota: NÃO fazemos checkTeamStaleFromIncomingAttack aqui — qualquer PvE anterior
    // muda updatedAt e causaria falso positivo. O bloqueio por PvP não-visto é tratado
    // dentro de retireArenaTeam via getUnseenPvpAttack (throw com unseenPvp).
    await retireArenaTeam(playerId, teamId);
    revalidateTag("arena-active-teams");
    return {};
  } catch (err) {
    // Se a função lançou com unseenPvp, converte em stale notice
    if (err instanceof Error && (err as Error & { unseenPvp?: unknown }).unseenPvp) {
      const pvp = (err as Error & { unseenPvp: { attackerName: string; happenedAt: Date; battleId: string } }).unseenPvp;
      return { stale: { attackerName: pvp.attackerName, happenedAt: pvp.happenedAt.toISOString(), battleId: pvp.battleId, message: err.message } };
    }
    return { error: err instanceof Error ? err.message : "Erro ao retirar equipe." };
  }
}

/** Retorna detalhes de um combate PvP para exibição no modal "foi atacado" */
export async function getArenaBattleDetailsAction(battleId: string, perspectivePlayerId?: string): Promise<{
  error?: string;
  battle?: {
    result: string;
    attackerName: string;
    defenderName: string;
    defenderWon: boolean;
    attackerWon: boolean;
    rounds: number;
    happenedAt: string;
    isCurrentUserDefender: boolean;
    // Loot do DEFENSOR: positivo = ganhou (vitória), negativo = perdeu (derrota)
    defenderLoot: { coins: number; exp: number; food: number; sweet: number } | null;
    // Recompensas extras de defesa
    defenseRewardCoins: number;
    defenderEgg: string | null;
    attackerEgg: string | null;
    // Resumo do turno em texto
    turnLines: string[];
    battleAnimation: Array<{
      turn: number; action: "ATTACK" | "DEFEND" | "HEAL" | "ABILITY";
      attackerId: string; attackerName: string; attackerPokemonId: number;
      defenderId: string; defenderName: string; defenderPokemonId: number;
      damage: number; advantageApplied: boolean; isPlayerAttacker: boolean;
      actorRole?: string; targetRole?: string; effect?: string; hpAfter?: number;
    }>;
    playerMascots: Array<{ id: string; pokemonId: number; name: string; level: number; maxHp: number; slot?: number; ability?: { slug: string; state: "ACTIVE" | "REDUCED" | "OFF" | "NONE"; factor: number; reason: string | null } | null }>;
    opponentMascots: Array<{ id: string; pokemonId: number; name: string; level: number; maxHp: number; slot?: number; ability?: { slug: string; state: "ACTIVE" | "REDUCED" | "OFF" | "NONE"; factor: number; reason: string | null } | null }>;
    injuredCount: number;
  };
}> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const currentPlayer = await getSessionPlayer(user.id);
    if (!currentPlayer) return { error: "Perfil de jogador não encontrado." };
    const admin = isAdmin(user.role);
    const battle = await prisma.arenaBattle.findUnique({
      where: { id: battleId },
      select: {
        type: true, result: true, rounds: true, createdAt: true, botName: true,
        attackerPlayerId: true, defenderPlayerId: true,
        lootResult: true, turnLog: true, injuredMascotIds: true,
        attackerPlayer: { select: { displayName: true, ptcglNick: true } },
        defenderPlayer: { select: { displayName: true, ptcglNick: true } },
      },
    });
    if (!battle) return { error: "Batalha não encontrada." };
    const participantIds = [battle.attackerPlayerId, battle.defenderPlayerId].filter(
      (id): id is string => !!id,
    );
    const currentPlayerParticipated = participantIds.includes(currentPlayer.id);
    const publicPvpReplay = battle.type === "PVP" && participantIds.length === 2;
    if (!admin && !currentPlayerParticipated && !publicPvpReplay) {
      return { error: "O jogador selecionado não participou deste combate." };
    }
    const requestedPerspective = perspectivePlayerId && participantIds.includes(perspectivePlayerId)
      ? perspectivePlayerId
      : null;
    const playerId = requestedPerspective
      ?? (currentPlayerParticipated ? currentPlayer.id : battle.attackerPlayerId!);
    // Garante que o jogador participou desta batalha
    const attackerName = battle.attackerPlayer?.displayName ?? battle.attackerPlayer?.ptcglNick ?? "Atacante";
    const defenderName = battle.type === "BOT"
      ? (battle.botName ?? "Bot")
      : (battle.defenderPlayer?.displayName ?? battle.defenderPlayer?.ptcglNick ?? "Defensor");
    const defenderWon = battle.result === "DEFENDER_WIN";
    const attackerWon = battle.result === "ATTACKER_WIN";

    // Loot: stolen = o que o vencedor tirou do perdedor
    const loot = battle.lootResult as Record<string, unknown> | null;
    const stolen = loot?.stolen as { coins: number; exp: number; food: number; sweet: number } | undefined;
    // Do ponto de vista do defensor:
    //   Se defensor venceu → ganhou o "stolen" (tirou do atacante e adicionou ao cofre)
    //   Se atacante venceu → perdeu o "stolen" (foi tirado do seu cofre)
    const defenderLoot = stolen
      ? defenderWon
        ? stolen              // ganhou
        : { coins: -(stolen.coins), exp: -(stolen.exp), food: -(stolen.food), sweet: -(stolen.sweet) }  // perdeu
      : null;
    // Recompensas adicionais da defesa (armazenadas no lootResult pelo runPvpBattle)
    const defenseRewardCoins = (loot?.defenseRewardCoins as number | undefined) ?? 0;
    const defenderEgg = (loot?.defenderEgg as string | undefined) ?? null;
    const attackerEgg = (loot?.attackerEgg as string | undefined) ?? null;
    const isCurrentUserDefender = battle.defenderPlayerId === playerId;

    const log = Array.isArray(battle.turnLog)
      ? (battle.turnLog as Array<{
          turn: number; action: "ATTACK" | "DEFEND" | "HEAL" | "ABILITY";
          actorId: string; actorName: string; actorOwnerId?: string | null; actorRole?: string;
          targetId: string; targetName: string; targetOwnerId?: string | null; targetRole?: string;
          damage: number; advantageApplied?: boolean; effect?: string; targetHpAfter?: number;
          attackerType?: string; typeStep?: number; typeDelta?: number; critical?: boolean;
          guardianIntercept?: { mascotId: string; damage: number } | null;
          debuffEvents?: unknown[];
        }>)
      : [];
    const turnLines = log.map(t =>
      `T${t.turn}: ${t.actorName} → ${t.targetName} (${t.damage} dano${t.advantageApplied ? " ⚡" : ""})`
    );
    const injuredCount = Array.isArray(battle.injuredMascotIds) ? battle.injuredMascotIds.length : 0;
    const mascotIds = [...new Set(log.flatMap(turn => [turn.actorId, turn.targetId]).filter(Boolean))];
    const mascots = await prisma.mascot.findMany({
      where: { id: { in: mascotIds } },
      select: { id: true, pokemonId: true, nickname: true, level: true, statVitality: true },
    });
    const mascotById = new Map(mascots.map(mascot => [mascot.id, mascot]));
    const replayMascots = Array.isArray(loot?.replayMascots)
      ? loot.replayMascots as Array<{
          id: string;
          pokemonId: number;
          name: string;
          level: number;
          ownerId: string | null;
          maxHp: number;
          side?: "A" | "D";
          slot?: number;
          ability?: { slug: string; state: "ACTIVE" | "REDUCED" | "OFF" | "NONE"; factor: number; reason: string | null } | null;
        }>
      : [];
    const replayMascotById = new Map(replayMascots.map((mascot) => [mascot.id, mascot]));
    // Treino "espelho": o mesmo jogador controla os dois times, então o ownerId não
    // distingue os lados. Nesse caso separamos pelo lado do confronto (A = atacante
    // vira "seu lado", D = defensor vira "oponente") gravado em replayMascots.side.
    const sideById = new Map(replayMascots.filter((m) => m.side).map((m) => [m.id, m.side as "A" | "D"]));
    // Só aplicamos o desempate por lado se o replay realmente gravou os lados
    // (batalhas antigas não têm; nesse caso mantemos o comportamento por ownerId).
    const isSelfMirror = Boolean(battle.attackerPlayerId && battle.attackerPlayerId === battle.defenderPlayerId) && sideById.size > 0;
    const belongsToPlayerSide = (id: string, ownerId: string | null | undefined) =>
      isSelfMirror ? sideById.get(id) === "A" : ownerId === playerId;
    const parseLegacyBot = (id: string) => {
      const match = /^bot-\d+-(\d+)-(\d+)$/.exec(id);
      return match ? { pokemonId: Number(match[1]), level: Number(match[2]) } : null;
    };
    const damageByTarget = new Map<string, number>();
    for (const turn of log) {
      if (turn.action === "ATTACK") {
        damageByTarget.set(turn.targetId, (damageByTarget.get(turn.targetId) ?? 0) + turn.damage);
      }
    }
    const winningPlayerId = attackerWon ? battle.attackerPlayerId : defenderWon ? battle.defenderPlayerId : null;
    const fighterOwner = new Map<string, string | null>();
    for (const turn of log) {
      fighterOwner.set(turn.actorId, turn.actorOwnerId ?? null);
      fighterOwner.set(turn.targetId, turn.targetOwnerId ?? null);
    }
    const toMascotInfo = (id: string) => {
      const mascot = mascotById.get(id);
      const snapshot = replayMascotById.get(id);
      const legacyBot = parseLegacyBot(id);
      const fallbackName = log.find(turn => turn.actorId === id)?.actorName
        ?? log.find(turn => turn.targetId === id)?.targetName
        ?? "Mascote";
      const received = damageByTarget.get(id) ?? 0;
      const survived = winningPlayerId !== null && fighterOwner.get(id) === winningPlayerId;
      return {
        id,
        pokemonId: snapshot?.pokemonId ?? mascot?.pokemonId ?? legacyBot?.pokemonId ?? 0,
        name: snapshot?.name ?? mascot?.nickname ?? fallbackName,
        level: snapshot?.level ?? mascot?.level ?? legacyBot?.level ?? 1,
        maxHp: snapshot?.maxHp
          ?? (mascot
            ? Math.max(10, Math.round(55 + mascot.level * 6 + mascot.statVitality * 4))
            : Math.max(1, received + (survived ? 100 : 0))),
        ability: snapshot?.ability ?? null,
        slot: snapshot?.slot,
      };
    };
    const playerMascotIds = mascotIds.filter(id => belongsToPlayerSide(id, fighterOwner.get(id)));
    const opponentMascotIds = mascotIds.filter(id => !belongsToPlayerSide(id, fighterOwner.get(id)));
    const battleAnimation = log.map(turn => ({
      turn: turn.turn,
      action: turn.action,
      attackerId: turn.actorId,
      attackerName: turn.actorName,
      attackerPokemonId: replayMascotById.get(turn.actorId)?.pokemonId
        ?? mascotById.get(turn.actorId)?.pokemonId
        ?? parseLegacyBot(turn.actorId)?.pokemonId
        ?? 0,
      defenderId: turn.targetId,
      defenderName: turn.targetName,
      defenderPokemonId: replayMascotById.get(turn.targetId)?.pokemonId
        ?? mascotById.get(turn.targetId)?.pokemonId
        ?? parseLegacyBot(turn.targetId)?.pokemonId
        ?? 0,
      damage: turn.damage,
      advantageApplied: !!turn.advantageApplied,
      isPlayerAttacker: belongsToPlayerSide(turn.actorId, turn.actorOwnerId),
      actorRole: turn.actorRole,
      targetRole: turn.targetRole,
      effect: turn.effect,
      hpAfter: turn.targetHpAfter,
      attackerType: turn.attackerType,
      typeStep: turn.typeStep,
      typeDelta: turn.typeDelta,
      critical: turn.critical,
      guardianIntercept: turn.guardianIntercept ?? undefined,
      debuffEvents: turn.debuffEvents,
    }));

    return {
      battle: {
        result: battle.result,
        attackerName,
        defenderName,
        defenderWon,
        attackerWon,
        rounds: battle.rounds,
        happenedAt: battle.createdAt.toISOString(),
        isCurrentUserDefender,
        defenderLoot: admin || currentPlayerParticipated ? defenderLoot : null,
        defenseRewardCoins: admin || currentPlayerParticipated ? defenseRewardCoins : 0,
        defenderEgg: admin || currentPlayerParticipated ? defenderEgg : null,
        attackerEgg: admin || currentPlayerParticipated ? attackerEgg : null,
        turnLines,
        battleAnimation,
        playerMascots: playerMascotIds.map(toMascotInfo),
        opponentMascots: opponentMascotIds.map(toMascotInfo),
        injuredCount,
      },
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao buscar batalha." };
  }
}

/** Marca todos os ataques PvP desta equipe como vistos (chamado após o jogador visualizar o modal stale) */
export async function markPvpDefenseSeenAction(teamId: string): Promise<void> {
  try {
    await markPvpDefenseSeenForTeam(teamId);
  } catch { /* silencioso */ }
}

export async function healMascotSusAction(mascotId: string): Promise<{ error?: string }> {
  try {
    const playerId = await getCurrentPlayerId();
    await healMascotSus(playerId, mascotId);
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro no Atendimento SUS." };
  }
}

export async function healAllMascotsSusAction(mascotIds: string[]): Promise<{ error?: string }> {
  try {
    const playerId = await getCurrentPlayerId();
    await healMascotsSus(playerId, mascotIds);
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro no Atendimento SUS." };
  }
}

export async function useSusShieldAction(targetMascotId: string): Promise<{ error?: string; recovered?: boolean }> {
  try {
    const playerId = await getCurrentPlayerId();
    const result = await useSusShield(playerId, targetMascotId);
    return result;
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao usar escudo." };
  }
}

export async function applyPassiveIncomeAction(): Promise<void> {
  try {
    const user = await getSessionUser();
    if (!user) return;
    const player = await getSessionPlayer(user.id);
    if (!player) return;
    await applyPassiveIncomeForPlayer(player.id);
  } catch { /* silencioso */ }
}

export async function deleteArenaTeamAction(teamId: string): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    const isAdminUser = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
    await deleteArenaTeam(player.id, teamId, isAdminUser);
    revalidateTag("arena-active-teams");
    revalidatePath("/arena-z");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao remover equipe." };
  }
}

export async function purgeAdminArenaDataAction(): Promise<{ error?: string; teams?: number; battles?: number }> {
  try {
    await requireAdmin();
    const result = await purgeAdminArenaData();
    revalidateTag("arena-active-teams");
    revalidateTag("arena-ranking");
    return result;
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro na limpeza." };
  }
}

export async function listAllArenaTeamsAction(): Promise<{
  error?: string;
  teams?: Awaited<ReturnType<typeof listAllArenaTeamsForAdmin>>;
}> {
  try {
    await requireAdmin();
    const teams = await listAllArenaTeamsForAdmin();
    return { teams };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao listar equipes." };
  }
}

export async function deleteAllArenaTeamsAction(): Promise<{ error?: string; teams?: number }> {
  try {
    await requireAdmin();
    const result = await deleteAllArenaTeams();
    revalidateTag("arena-active-teams");
    return result;
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao remover equipes." };
  }
}

export async function lockBotAction(teamId: string, difficulty: ArenaDifficulty = "normal"): Promise<{ error?: string; stale?: ArenaStaleNotice; result?: Awaited<ReturnType<typeof lockBotForTeam>> }> {
  try {
    const playerId = await getCurrentPlayerId();
    // Não fazemos checkTeamStaleFromIncomingAttack aqui — qualquer PvE anterior
    // muda updatedAt causando falso positivo. Bloqueio real por PvP não-visto é
    // tratado dentro de runBotBattle via getUnseenPvpAttack (throw blockedByUnseenPvp).
    const result = await lockBotForTeam(playerId, teamId, difficulty);
    return { result };
  } catch (err) {
    // blockedByUnseenPvp: retorna como stale notice com battleId para abrir modal correto
    if (err instanceof Error && (err as Error & { blockedByUnseenPvp?: boolean; unseenPvp?: { attackerName: string; happenedAt: Date; battleId: string } }).blockedByUnseenPvp) {
      const pvp = (err as Error & { unseenPvp: { attackerName: string; happenedAt: Date; battleId: string } }).unseenPvp;
      return { stale: { attackerName: pvp.attackerName, happenedAt: pvp.happenedAt.toISOString(), battleId: pvp.battleId, message: err.message } };
    }
    return { error: err instanceof Error ? err.message : "Erro ao gerar adversario." };
  }
}

export async function runOpportunisticAttackAction(targetMascotId: string): Promise<{ error?: string; result?: Awaited<ReturnType<typeof runOpportunisticAttack>> }> {
  try {
    const playerId = await getCurrentPlayerId();
    const result = await runOpportunisticAttack(playerId, targetMascotId);
    return { result };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao atacar." };
  }
}

export async function adminSetMascotStateAction(mascotId: string, state: "FREE" | "INJURED" | "RESTING"): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    await adminSetMascotArenaState(mascotId, state);
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao alterar estado." };
  }
}

export async function adminRepairArenaAction(targetPlayerId?: string): Promise<{
  error?: string;
  fixedOrphanArena?: number;
  fixedExpiredResting?: number;
  deletedEmptyTeams?: number;
  fixedMismatchedTeamMembers?: number;
  details?: string[];
}> {
  try {
    await requireAdmin();
    const result = await adminRepairArenaStates(targetPlayerId);
    revalidateTag("arena-active-teams");
    return result;
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao reparar arena." };
  }
}
