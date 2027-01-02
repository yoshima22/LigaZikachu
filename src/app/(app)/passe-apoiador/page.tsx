import { getActiveSchedule, getMyPassStatus } from "./actions";
import { PassPageClient } from "./_components/pass-page-client";
import { getSessionUser } from "@/lib/auth/permissions";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getShopItemImages } from "@/lib/shop-cache";
import { EGG_SHOP_ITEM_TYPES } from "@/lib/shop-config";
import { buildPassDayItems, type PassDayItem } from "@/lib/pass-day-items";
import { expandDayReward, type DayReward } from "./schedule";

export const dynamic = "force-dynamic";

// Mesma busca por nome do resgate, para a janela mostrar exatamente o item que será entregue.
async function loadDayItems(schedule: DayReward[]): Promise<Record<number, PassDayItem[]>> {
  const names = [...new Set(schedule.flatMap(expandDayReward).flatMap((r) => (r.type === "SHOP_ITEM" && r.shopItemName ? [r.shopItemName] : [])))];
  const [shop, packs, typeImages] = await Promise.all([
    prisma.shopItem.findMany({
      where: { inventoryEnabled: true, OR: names.map((name) => ({ name: { contains: name, mode: "insensitive" as const } })) },
      orderBy: [{ active: "desc" }, { updatedAt: "desc" }],
      select: { name: true, type: true, imageUrl: true },
    }),
    prisma.stickerPack.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { name: true, imageUrl: true } }),
    getShopItemImages([...EGG_SHOP_ITEM_TYPES, "MASCOT_FOOD", "MASCOT_SWEET", "MASCOT_RARE_SWEET", "ZIKALOOT_TICKET", "ZIKALOOT_TICKET_SPECIAL"]),
  ]);
  return Object.fromEntries(schedule.map((d) => [d.day, buildPassDayItems(d, { shop, packs, typeImages })]));
}

export default async function PasseApoiadorPage({
  searchParams: searchParamsPromise,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const searchParams = await searchParamsPromise;
  const status = await getMyPassStatus(searchParams.passId || undefined);
  const schedule = await getActiveSchedule(status.pass?.passLabel);
  const dayItems = status.pass ? await loadDayItems(schedule) : {};

  return (
    <PassPageClient
      status={status}
      schedule={schedule}
      dayItems={dayItems}
    />
  );
}
