// Resolve os kits com os itens reais da loja (tipo + imagem original). Itens da loja que não existem mais são omitidos.
import { prisma } from "@/lib/prisma";
import { eggImageUrl } from "@/lib/egg-origin";
import { effectivePackages, MIMO_OPTIONS, type EggKind, type Fx, type GiftPackage, type PackageItem } from "./catalog";

export type ResolvedItem = { name: string; qty: number; type: string | null; imageUrl: string | null; egg?: EggKind; fx?: Fx; everyDay?: boolean /* só no presente do Papai Noel: check-in em todos os dias */ };
export type ResolvedPackage = Omit<GiftPackage, "items"> & { items: ResolvedItem[] };

export async function loadPackages(kits?: Record<string, PackageItem[]>): Promise<ResolvedPackage[]> {
  const PACKAGES = effectivePackages(kits);
  const names = [...new Set(PACKAGES.flatMap((p) => p.items.filter((i) => !i.egg && !i.fx).map((i) => i.name)))];
  const rows = await prisma.shopItem.findMany({ where: { name: { in: names }, active: true }, select: { name: true, type: true, imageUrl: true } });
  const byName = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!byName.has(r.name)) byName.set(r.name, r);
  return PACKAGES.map((p) => ({
    ...p,
    items: p.items.flatMap((i): ResolvedItem[] => {
      if (i.egg) return [{ ...i, type: null, imageUrl: eggImageUrl(i.egg) }];
      if (i.fx) return [{ ...i, type: null, imageUrl: null }];
      const r = byName.get(i.name);
      return r ? [{ ...i, type: r.type as string, imageUrl: r.imageUrl }] : [];
    }),
  }));
}

// Resolve uma lista de itens soltos (ex.: opções de caixa) com tipo e imagem da loja; itens da loja inexistentes são omitidos.
export async function resolveItems(lists: PackageItem[][]): Promise<ResolvedItem[][]> {
  const names = [...new Set(lists.flat().filter((i) => !i.egg && !i.fx).map((i) => i.name))];
  const rows = names.length ? await prisma.shopItem.findMany({ where: { name: { in: names }, active: true }, select: { name: true, type: true, imageUrl: true } }) : [];
  const byName = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!byName.has(r.name)) byName.set(r.name, r);
  return lists.map((items) => items.flatMap((i): ResolvedItem[] => {
    if (i.egg) return [{ ...i, type: null, imageUrl: eggImageUrl(i.egg) }];
    if (i.fx) return [{ ...i, type: null, imageUrl: null }];
    const r = byName.get(i.name);
    return r ? [{ ...i, type: r.type as string, imageUrl: r.imageUrl }] : [];
  }));
}

// Presente do Papai Noel (constância) sorteado pelo índice, já com imagem/tipo da loja.
export async function resolveMimo(index: number): Promise<ResolvedItem> {
  const i = MIMO_OPTIONS[index % MIMO_OPTIONS.length];
  if (i.egg) return { ...i, type: null, imageUrl: eggImageUrl(i.egg) };
  const r = await prisma.shopItem.findFirst({ where: { name: i.name, active: true }, select: { type: true, imageUrl: true } });
  return { ...i, type: (r?.type as string) ?? null, imageUrl: r?.imageUrl ?? null };
}

// Payload TOURNAMENT_BOX da Caixa de Presentes: itens por nome (inventário), ovos reais, comida/doce e pedras de mega sorteadas.
// `mimo` (presente do Papai Noel) entra junto do kit.
export function giftPayload(pkg: ResolvedPackage, mimo: ResolvedItem | null) {
  const p = { ...pkg, items: mimo ? [...pkg.items, mimo] : pkg.items };
  const fxQty = (k: Fx) => p.items.filter((i) => i.fx === k).reduce((s, i) => s + i.qty, 0);
  return {
    rewardKind: "TOURNAMENT_BOX",
    origin: "Amigo Oculto",
    food: fxQty("FOOD"),
    sweet: fxQty("SWEET"),
    rareSweet: fxQty("RARE_SWEET"),
    randomMegaStones: fxQty("MEGA"),
    eggs: p.items.filter((i) => i.egg).map((i) => ({ type: i.egg, quantity: i.qty })),
    shopItems: p.items.filter((i) => !i.egg && !i.fx && i.type).map((i) => ({ type: i.type, itemName: i.name, quantity: i.qty })),
  };
}
