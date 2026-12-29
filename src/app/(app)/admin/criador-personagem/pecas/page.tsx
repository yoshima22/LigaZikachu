import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { loadTrainerState } from "@/lib/trainer-creator/store";
import { PieceControl } from "../_components/piece-control";

export const metadata = { title: "Peças do personagem" };

const LINK = "rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500";

export default async function TrainerPiecesPage({ searchParams }: { searchParams: Promise<{ busca?: string | string[]; jogador?: string | string[] }> }) {
  await requirePlatformAdmin();
  const params = await searchParams;
  const search = typeof params.busca === "string" ? params.busca.trim().slice(0, 60) : "";
  const playerId = typeof params.jogador === "string" ? params.jogador : null;
  const [player, found] = await Promise.all([
    playerId ? prisma.player.findUnique({ where: { id: playerId }, select: { id: true, displayName: true } }) : null,
    search ? prisma.player.findMany({ where: { displayName: { contains: search, mode: "insensitive" } }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" }, take: 12 }) : [],
  ]);
  const { rules, owned } = await loadTrainerState(player?.id ?? null);
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div>
        <Link href="/admin" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"><ArrowLeft size={14} /> Admin</Link>
        <h1 className="mt-2 text-xl font-bold text-white">Peças do personagem</h1>
        <p className="mt-1 text-sm text-slate-400">Escolha o que é grátis e o que precisa ser adquirido. Peças bloqueadas podem aparecer com cadeado ou ficar escondidas.</p>
      </div>
      <section aria-label="Jogador" className="space-y-3 rounded-2xl border border-slate-700 bg-slate-950/60 p-4">
        {player ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-300">Peças adquiridas por <strong className="text-white">{player.displayName}</strong></p>
            <Link href="/admin/criador-personagem/pecas" className={LINK}>Voltar às regras gerais</Link>
          </div>
        ) : (
          <>
            <form className="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 text-xs font-semibold text-slate-400">Dar ou retirar peças de um jogador
                <input name="busca" defaultValue={search} maxLength={60} placeholder="Nome do jogador" className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-normal text-white" />
              </label>
              <button type="submit" className={LINK}>Buscar</button>
            </form>
            {search && (found.length
              ? <div className="flex flex-wrap gap-1.5">{found.map((p) => <Link key={p.id} href={`/admin/criador-personagem/pecas?jogador=${p.id}`} className={LINK}>{p.displayName}</Link>)}</div>
              : <p className="text-xs text-slate-400">Nenhum jogador com esse nome.</p>)}
          </>
        )}
      </section>
      <PieceControl key={player?.id ?? "rules"} rules={rules} player={player} owned={owned} />
    </div>
  );
}
