import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { loadContent, loadMascots } from "@/lib/world-map/store";
import { loadTrainerState } from "@/lib/trainer-creator/store";
import { WorldMap } from "./world-map";

export const dynamic = "force-dynamic";
export const metadata = { title: "World Mode" };

// Só para admin. O progresso fica em world_map_saves; fora dali, a única escrita é marcar como ferido o mascote derrotado numa captura (store.ts).
export default async function WorldModePage() {
  const user = await requirePlatformAdmin();
  const player = await prisma.player.findUnique({ where: { userId: user.id }, select: { id: true, displayName: true } });
  const [{ trainer }, mascots, content] = await Promise.all([loadTrainerState(player?.id ?? null), player ? loadMascots(player.id) : [], loadContent()]);
  return (
    <div className="mx-auto max-w-[1600px] space-y-3 px-3 py-4 sm:px-5">
      <h1 className="sr-only">World Mode</h1>
      <WorldMap trainer={trainer} name={player?.displayName ?? "Você"} mascots={mascots} content={content} />
      <p className="text-xs leading-5 text-slate-500">Em teste, só para admin. O progresso fica salvo na sua conta. Fora do modo, a única mudança: um mascote derrotado numa tentativa de captura fica ferido. Mapas montados com dados dos projetos pret/pokefirered (Kanto), pret/pokeemerald (Hoenn) e PKMN-World, feito por fãs (Johto). Arte e nomes pertencem a Nintendo, Creatures Inc. e GAME FREAK, sem vínculo oficial.</p>
    </div>
  );
}
