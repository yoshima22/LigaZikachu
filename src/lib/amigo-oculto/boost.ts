// Módulo puro, importável do cliente (core.ts usa node:crypto).
// A Liga não chegou à última categoria: o Papai Noel compensa dobrando os itens do kit sorteado (o bônus de constância não dobra).
export const KIT_BOOST = 2;
export const kitsDoubled = (level: number) => level < 4;
export const boostItems = <T extends { qty: number }>(items: T[], doubled: boolean): T[] => (doubled ? items.map((i) => ({ ...i, qty: i.qty * KIT_BOOST })) : items);
