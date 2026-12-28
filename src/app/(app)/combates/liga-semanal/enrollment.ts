// Quem entra na Liga Semanal. "Elegível" vale para continuar na liga; a inscrição automática ainda respeita a preferência do jogador.
import { Role, UserStatus, type Prisma } from "@prisma/client";
import { isStandbyActive } from "@/lib/account-standby";
import { MIN_WEEKLY_LEAGUE_MASCOTS } from "./constants";

// ponytail: marcador em Player.notes (como o standby) para não exigir migration; vira coluna se surgirem mais preferências.
const AUTO_ENROLL_OFF = "[LZ_NO_AUTO_WEEKLY_LEAGUE]";

export const isAutoEnrollOff = (notes: string | null | undefined) => !!notes?.includes(AUTO_ENROLL_OFF);

export function setAutoEnrollInNotes(notes: string | null, enabled: boolean): string | null {
  const cleaned = (notes ?? "").replaceAll(AUTO_ENROLL_OFF, "").trim();
  if (enabled) return cleaned || null;
  return cleaned ? `${cleaned}\n${AUTO_ENROLL_OFF}` : AUTO_ENROLL_OFF;
}

export function activeWeeklyPlayerWhere() {
  return {
    active: true,
    casualMode: false,
    user: { role: { notIn: [Role.ADMIN, Role.SUPER_ADMIN] }, status: UserStatus.ACTIVE },
  };
}

export async function findEligibleWeeklyPlayers(client: Pick<Prisma.TransactionClient, "player">, now = new Date()) {
  const players = await client.player.findMany({
    where: activeWeeklyPlayerWhere(),
    select: { id: true, notes: true, _count: { select: { mascots: true } } },
  });
  return players.filter((player) => !isStandbyActive(player.notes, now) && player._count.mascots >= MIN_WEEKLY_LEAGUE_MASCOTS);
}

export async function findAutoEnrollPlayers(client: Pick<Prisma.TransactionClient, "player">, now = new Date()) {
  return (await findEligibleWeeklyPlayers(client, now)).filter((player) => !isAutoEnrollOff(player.notes)).map((player) => ({ id: player.id }));
}
