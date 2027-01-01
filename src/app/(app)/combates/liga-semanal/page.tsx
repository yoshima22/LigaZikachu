import { redirect } from "next/navigation";
import { getAppSession, getSessionPlayer } from "@/lib/session";
import { isAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { getLeaguePageData } from "./data";
import { LeagueClient } from "./_components/league-client";

export const dynamic = "force-dynamic";

export default async function LigaSemanalPage() {
  const session = await getAppSession();
  if (!session?.user) redirect("/login");

  const player = await getSessionPlayer(session.user.id);
  if (!player) {
    return (
      <div className="py-20 text-center text-sm text-slate-500">
        Crie um jogador para acessar esta página.
      </div>
    );
  }

  let data;
  try {
    data = await getLeaguePageData(player.id, player.displayName, isAdmin(session.user.role));
  } catch (err) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300 space-y-2">
          <p className="font-bold">Erro ao carregar Liga Semanal (admin debug):</p>
          <pre className="whitespace-pre-wrap break-all">{String(err)}</pre>
        </div>
      </div>
    );
  }

  // Serialize to strip Prisma Date objects and avoid client hydration issues
  const safeData = JSON.parse(JSON.stringify(data));
  const pref = await prisma.player.findUnique({ where: { id: player.id }, select: { replayStyle: true } });

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-0 py-4 sm:px-4 sm:py-8">
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <LeagueClient initialData={safeData as any} replayStyle={pref?.replayStyle === "modern" ? "modern" : "classic"} />
    </div>
  );
}
