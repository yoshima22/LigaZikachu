import Link from "next/link";
import { isUpdate1209Live } from "@/lib/update-2026-12-09";
import { redirect } from "next/navigation";
import { getSessionUser, isAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import { getPveState } from "@/lib/pve-challenge/service";
import { PVE_BOXES } from "@/lib/pve-challenge/config";
import { JOHTO_BOXES } from "@/lib/johto-reward-boxes";
import { PveClient } from "./_components/pve-client";

export const dynamic = "force-dynamic";

// Guard server-side: ADMIN até 09/12/2026 00:00 BRT; depois, todos os jogadores.
export default async function DesafiosPvePage() {
  const user = await getSessionUser();
  if (!user || (!isUpdate1209Live() && !isAdmin(user.role))) redirect("/combates/liga-rush");
  const player = await getSessionPlayer(user.id);
  if (!player) redirect("/combates/liga-rush");
  const state = await getPveState(player.id);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <PveClient isAdmin={isAdmin(user.role)} initial={JSON.parse(JSON.stringify(state))} boxes={PVE_BOXES.map((b) => ({
        id: b.id, name: b.name, subtitle: JOHTO_BOXES[b.tier].subtitle, cost: b.cost,
        items: JOHTO_BOXES[b.tier].items.filter((i) => i.chance > 0 && i.max > 0).map((i) => ({ label: i.label, qty: i.min === i.max ? String(i.min) : `${i.min}–${i.max}`, chance: Math.round(i.chance * 100) })),
      }))} />
      <Link href="/combates/liga-rush" className="text-xs font-bold text-[#FFCB05] hover:underline">← Voltar aos Combates</Link>
    </main>
  );
}
