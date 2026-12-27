"use server";

import { prisma } from "@/lib/prisma";
import { getSessionUser, isAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import { parseSurvey, SURVEY_KEY_PREFIX, surveyOpen } from "@/lib/season2-survey";

/** Grava (ou troca) a resposta do jogador. Uma por conta; pode ser editada até a pesquisa fechar. */
export async function submitSurveyAction(input: unknown): Promise<{ ok: boolean; error?: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Entre na sua conta para responder." };
  if (isAdmin(user.role)) return { ok: false, error: "Prévia de admin: a resposta não é gravada." };
  if (!surveyOpen()) return { ok: false, error: "A pesquisa não está aberta." };
  const player = await getSessionPlayer(user.id);
  if (!player) return { ok: false, error: "Jogador não encontrado." };
  const parsed = parseSurvey(input);
  if (!parsed.ok) return parsed;
  const key = `${SURVEY_KEY_PREFIX}${player.id}`;
  try {
    await prisma.appSetting.upsert({ where: { key }, create: { key, value: parsed.answers }, update: { value: parsed.answers } });
    return { ok: true };
  } catch (e) {
    console.error("[survey-t2]", e);
    return { ok: false, error: "Não foi possível salvar. Tente de novo." };
  }
}
