import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { isAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { getAppSession } from "@/lib/session";
import { loadTrainerState } from "@/lib/trainer-creator/store";
import { TrainerCreator } from "./_components/trainer-creator";

export const metadata = { title: "Meu personagem" };

// O personagem fica salvo por conta e aparece no perfil e ao lado do nick (TrainerBadge).
export default async function TrainerCreatorPage() {
  const session = await getAppSession();
  if (!session?.user) redirect("/login");
  const player = await prisma.player.findUnique({ where: { userId: session.user.id }, select: { id: true } });
  const { trainer, rules, owned } = await loadTrainerState(player?.id ?? null);
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div>
        <Link href={player ? `/jogadores/${player.id}` : "/perfil"} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"><ArrowLeft size={14} /> Meu perfil</Link>
        <h1 className="mt-2 text-xl font-bold text-white">Meu personagem</h1>
        <p className="mt-1 text-sm text-slate-400">Monte o seu treinador. Ele fica salvo na sua conta e aparece no seu perfil e ao lado do seu nick nas tabelas dos modos.</p>
        {isAdmin(session.user.role) && <Link href="/admin/criador-personagem/pecas" className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"><Lock size={14} /> Controlar peças</Link>}
      </div>
      <TrainerCreator initial={trainer} rules={rules} owned={owned} />
      <footer className="rounded-xl border border-slate-700 bg-slate-950/50 p-4 text-xs leading-5 text-slate-400">
        <p>
          <strong className="text-slate-200">Créditos.</strong> Sprites:{" "}
          <a className="text-cyan-300 underline" href="https://eeveeexpo.com/resources/317/" target="_blank" rel="noreferrer">Coffee Cup / Poltergeist, Character Customization Resources</a>.
          Peças organizadas por{" "}
          <a className="text-cyan-300 underline" href="https://github.com/Scraxemas/trainer-lab" target="_blank" rel="noreferrer">Trainer Lab, de Scraxemas</a>, projeto que inspirou esta tela. Cores extras e parte dos cabelos, roupas e acessórios foram feitos pela Liga Zikachu a partir dessa base.
        </p>
        <p className="mt-1">Pokémon e personagens relacionados pertencem a Nintendo, Creatures Inc. e GAME FREAK. Projeto de fãs, sem vínculo oficial.</p>
      </footer>
    </div>
  );
}
