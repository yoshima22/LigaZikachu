"use server";

// Protótipo fechado: toda ação exige ADMIN de plataforma (nunca GM).
import { revalidatePath } from "next/cache";
import { getSessionUser, isAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import {
  adminResetToday,
  buyBox,
  buyExpItem,
  fightNext,
  getPveState,
  quitRun,
  startRun,
  susMascots,
  getPveRanking,
  type FightView,
} from "@/lib/pve-challenge/service";
import type { PveKind } from "@/lib/pve-challenge/config";
import type { JohtoReward } from "@/lib/johto-reward-boxes";

const PATH = "/combates/desafios-pve";

async function adminPlayer() {
  const user = await getSessionUser();
  if (!user || !isAdmin(user.role)) throw new Error("Acesso restrito à equipe ADMIN.");
  const player = await getSessionPlayer(user.id);
  if (!player) throw new Error("Perfil não encontrado.");
  return player;
}

async function wrap<T>(fn: () => Promise<T>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro inesperado." };
  }
}

export async function pveStateAction() {
  return wrap(async () => getPveState((await adminPlayer()).id));
}

export async function pveStartAction(kind: PveKind, mascotIds: string[], opts: { debug?: boolean; startAt?: number; roles?: Record<string, string>; abilities?: { picks?: Record<string, string>; order?: string[] } } = {}) {
  return wrap(async () => {
    const p = await adminPlayer();
    if (kind !== "RESISTENCIA" && kind !== "DOPPELGANGER") throw new Error("Modo inválido.");
    await startRun(p.id, kind, mascotIds, { debug: !!opts.debug, startAt: Number(opts.startAt) || 0, roles: opts.roles, abilities: opts.abilities });
    revalidatePath(PATH);
  });
}

export async function pveFightAction(runId: string): Promise<{ ok: true; data: FightView } | { ok: false; error: string }> {
  return wrap(async () => fightNext((await adminPlayer()).id, runId));
}

export async function pveQuitAction(runId: string) {
  return wrap(async () => {
    const r = await quitRun((await adminPlayer()).id, runId);
    revalidatePath(PATH);
    return r;
  });
}

export async function pveBuyExpAction(tier: number, mascotId: string) {
  return wrap(async () => buyExpItem((await adminPlayer()).id, tier, mascotId));
}

export async function pveSusAction(mascotIds: string[]) {
  return wrap(async () => {
    await susMascots((await adminPlayer()).id, mascotIds);
    revalidatePath(PATH);
  });
}

export async function pveBuyBoxAction(boxId: string): Promise<{ ok: true; data: JohtoReward[] } | { ok: false; error: string }> {
  return wrap(async () => buyBox((await adminPlayer()).id, boxId));
}

export async function pveRankingAction(kind: PveKind | "ALL") {
  return wrap(async () => getPveRanking(kind, (await adminPlayer()).id));
}

export async function pveResetTodayAction() {
  return wrap(async () => {
    await adminResetToday((await adminPlayer()).id);
    revalidatePath(PATH);
  });
}
