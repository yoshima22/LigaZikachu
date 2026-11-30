import { prisma } from "../src/lib/prisma";
import type { DayReward, DayRewardItem } from "../src/app/(app)/passe-apoiador/schedule";

const shop = (name: string): DayRewardItem => ({ type: "SHOP_ITEM", shopItemName: name });
const egg = (eggType: string, quantity: number, rarityBonusPct?: number): DayRewardItem => ({ type: "EGG", eggType, quantity, ...(rarityBonusPct ? { rarityBonusPct } : {}) });
const coins = (amount: number): DayRewardItem => ({ type: "COINS", coins: amount });
const lc = (amount: number): DayRewardItem => ({ type: "LIGA_CASH", ligaCash: amount });
const feather = (kind: string, potent = false) => shop(`Pena Arco-Íris ${kind}${potent ? " Potente" : ""}`);

async function main() {
  const current = await prisma.passScheduleConfig.findUniqueOrThrow({ where: { id: "Passe Apoiador 6" } });
  if (!current.isCurrentStorePass || !Array.isArray(current.schedule) || current.schedule.length !== 30) throw new Error("Passe atual divergente; configuração interrompida.");
  const schedule = structuredClone(current.schedule) as DayReward[];
  for (const day of schedule) for (const reward of day.rewards ?? []) {
    if (reward.type === "SHOP_ITEM" && reward.shopItemName === "Ticket de Férias") reward.shopItemName = "Ticket de Férias do Prof. Carvalho";
  }
  function set(day: number, label: string, rewards: DayRewardItem[]) {
    const row = schedule[day - 1];
    if (row.day !== day) throw new Error(`Dia ${day} inválido`);
    row.label = label;
    row.rewards = rewards;
    const liga = rewards.find(r => r.type === "LIGA_CASH");
    if (liga) row.ligaCash = liga.ligaCash; else delete row.ligaCash;
  }
  set(6, "2 Amuletos da Sorte + Pena Comum + Pena Comum Potente", [shop("Amuleto da Sorte"), shop("Amuleto da Sorte"), feather("Comum"), feather("Comum", true)]);
  set(9, "Pena Rara + 2 Penas Raras Potentes", [feather("Rara"), feather("Rara", true), feather("Rara", true)]);
  set(10, "3 Ovos Comuns (+5% de chance) + 100 ZikaCoins", [egg("COMMON", 3, 5), coins(100)]);
  set(14, "Ovo de Laboratório + 2 Balas de Mel + Pena de Laboratório", [egg("LAB", 1), shop("Bala de Mel"), shop("Bala de Mel"), feather("de Laboratório")]);
  set(19, "3 Ovos Raros (+5% de chance) + Pena de Evento + Pena de Evento Potente", [egg("RARE", 3, 5), feather("de Evento"), feather("de Evento", true)]);
  set(20, "1.000 ZikaCoins + Reversor de Mega", [coins(1000), shop("Reversor De Mega")]);
  set(25, "100 LigaCash + Pena de Laboratório + Pena de Laboratório Potente", [lc(100), feather("de Laboratório"), feather("de Laboratório", true)]);
  set(26, "1.200 ZikaCoins + 2 Zonas de Neutralização", [coins(1200), shop("Zona de Neutralização"), shop("Zona de Neutralização")]);
  set(27, "Faixa de Capitão + Apito de Formação + Escudo de Banco + Bandeira da Torcida", [shop("Faixa de Capitão"), shop("Apito de Formação"), shop("Escudo de Banco"), shop("Bandeira da Torcida")]);
  set(28, "Ovo de Laboratório + Vitamina Chocante + Reversor de Mega + Pena de Laboratório", [egg("LAB", 1), shop("Vitamina Chocante"), shop("Reversor De Mega"), feather("de Laboratório")]);
  set(29, "5 Ovos Raros (+10% de chance) + 1.000 ZikaCoins + 50 LigaCash + mega-pedra aleatória", [egg("RARE", 5, 10), coins(1000), lc(50), { type: "STONE_RANDOM" }]);
  const all = schedule.flatMap(day => day.rewards ?? []);
  const names = [...new Set(all.filter(r => r.type === "SHOP_ITEM").map(r => r.shopItemName!))];
  for (const name of names) {
    const item = await prisma.shopItem.findFirst({ where: { name: { equals: name, mode: "insensitive" }, inventoryEnabled: true } });
    if (!item) throw new Error(`Item indisponível: ${name}`);
  }
  const sum = (type: string, field: "coins" | "ligaCash") => all.filter(r => r.type === type).reduce((a, r) => a + (r[field] ?? 0), 0);
  if (sum("COINS", "coins") !== 7000 || sum("LIGA_CASH", "ligaCash") !== 300) throw new Error("Totais de moedas não conferem.");
  if (new Date() >= new Date("2026-12-01T03:00:00Z")) throw new Error("A data de ativação já passou; revisão manual necessária.");
  if (process.argv.includes("--apply")) {
    await prisma.$transaction(async tx => {
      if (await tx.passScheduleConfig.findFirst({ where: { isNextStorePass: true } })) throw new Error("Já existe um próximo passe; nenhuma alteração realizada.");
      if (await tx.passScheduleConfig.findUnique({ where: { id: "Passe Apoiador 7" } })) throw new Error("Calendário já existe; nenhuma alteração realizada.");
      await tx.passScheduleConfig.create({ data: { id: "Passe Apoiador 7", displayTitle: "Passe Apoiador 7", schedule: schedule as object[], isNextStorePass: true, storeActivationAt: new Date("2026-12-01T03:00:00Z"), storeActivationRetroactive: true, allowRetroactiveClaims: true } });
    });
    console.log("Calendário criado e agendado para 01/12 às 00h BRT.");
  } else console.log(JSON.stringify({ days: schedule.length, coins: 7000, ligaCash: 300, schedule }, null, 2));
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
