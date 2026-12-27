import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser, isAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import { parseSurvey, SURVEY_KEY_PREFIX, surveyOpen } from "@/lib/season2-survey";
import { SurveyForm } from "./_components/survey-form";

export const dynamic = "force-dynamic";

// Admin vê a prévia a qualquer hora; jogador só com a pesquisa aberta.
export default async function PesquisaPage() {
  const user = await getSessionUser();
  if (!user) redirect("/dashboard");
  const admin = isAdmin(user.role);
  if (!admin && !surveyOpen()) redirect("/dashboard");
  const player = await getSessionPlayer(user.id);
  if (!player && !admin) redirect("/dashboard");
  const row = player ? await prisma.appSetting.findUnique({ where: { key: `${SURVEY_KEY_PREFIX}${player.id}` } }) : null;
  const saved = row ? parseSurvey(row.value) : null;
  return <SurveyForm initial={saved?.ok ? saved.answers : null} preview={admin} />;
}
