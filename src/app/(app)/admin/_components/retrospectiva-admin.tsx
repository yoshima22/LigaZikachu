import { prisma } from "@/lib/prisma";
import { RetrospectivaPreview } from "./retrospectiva-preview";

export async function RetrospectivaAdmin() {
  const players = await prisma.player.findMany({ select: { id: true, displayName: true }, orderBy: { displayName: "asc" } });
  return <RetrospectivaPreview players={players} />;
}
