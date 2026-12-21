import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { getZl27Config, oddsFor } from "@/lib/zikaloot-2027";
import { Zl27AdminEditor } from "./zl27-admin-editor";

// Base64 não vai para o cliente (só URLs).
const urlOnly = (u: string | null) => (u && (u.startsWith("http") || u.startsWith("/")) ? u : null);

export const dynamic = "force-dynamic";
// Ações (sorteio/aposta) fazem várias consultas; folga além dos 10–15 s padrão.
export const maxDuration = 60;
export const metadata = { title: "ZikaLoot 2027 · Configuração" };

export default async function ZikaLoot2027AdminPage() {
  await requirePlatformAdmin();
  const [config, shopItems, packs, cards] = await Promise.all([
    getZl27Config(),
    prisma.shopItem.findMany({ where: { active: true }, select: { id: true, name: true, type: true, imageUrl: true }, orderBy: [{ type: "asc" }, { name: "asc" }] }),
    prisma.stickerPack.findMany({ where: { active: true }, select: { name: true, imageUrl: true }, orderBy: { name: "asc" } }),
    prisma.pokemonCard.findMany({ select: { id: true, displayName: true, imageUrl: true }, orderBy: { nationalId: "asc" } }),
  ]);
  return (
    <Zl27AdminEditor
      initial={config}
      shopItems={shopItems.map((i) => ({ ...i, type: String(i.type), imageUrl: urlOnly(i.imageUrl) }))}
      packs={packs.map((p) => ({ name: p.name, imageUrl: urlOnly(p.imageUrl) }))}
      cards={cards.map((c) => ({ id: c.id, name: c.displayName, imageUrl: urlOnly(c.imageUrl) }))}
      odds={[1, 2, 3, 4, 5, 6].map(oddsFor)}
    />
  );
}
