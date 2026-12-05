import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser, isAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import { getPveState } from "@/lib/pve-challenge/service";
import { PVE_BOXES, PVE_CONFIG } from "@/lib/pve-challenge/config";
import { PveClient } from "./_components/pve-client";

export const dynamic = "force-dynamic";

// Guard server-side: protótipo só para ADMIN de plataforma.
export default async function DesafiosPvePage() {
  const user = await getSessionUser();
  if (!user || !isAdmin(user.role)) redirect("/combates");
  const player = await getSessionPlayer(user.id);
  if (!player) redirect("/combates");
  const state = await getPveState(player.id);

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <header className="space-y-1">
        <p className="text-[11px] font-black uppercase tracking-widest text-amber-300">Protótipo · só admin</p>
        <h1 className="text-3xl font-black text-white">Desafios PvE</h1>
        <p className="text-sm text-slate-400">
          Resistência e Doppelgänger usam o autobattle da Arena Z, sem cooldown. Uma participação por dia; desistir custa {PVE_CONFIG.quitFeePct * 100}% do banco e perder custa {PVE_CONFIG.defeatLossPct * 100}% (equipe vai ao SUS).
        </p>
      </header>
      <PveClient initial={JSON.parse(JSON.stringify(state))} boxes={PVE_BOXES.map((b) => ({ id: b.id, name: b.name, cost: b.cost }))} />
      <Link href="/combates" className="text-xs font-bold text-[#FFCB05] hover:underline">← Voltar aos Combates</Link>
    </main>
  );
}
