// Kits da roleta de aniversário. Sem imports de servidor — pode ser usado no
// cliente (exibição) e no servidor (concessão).
// Todos os kits valem cerca de 25.000 ZC a preço de loja (conferido em birthday-roulette.test.ts).

export type BirthdayChoice = "MEGA" | "TM" | "MILESTONE";
export type BirthdayEgg = "RARE" | "SPECIAL" | "LAB";

export type BirthdayKit = {
  id: string;
  label: string;      // nome curto (fatia da roleta)
  emoji: string;
  color: string;      // cor da fatia
  choice?: BirthdayChoice; // 1 item à escolha do jogador; o kit inteiro é entregue ao escolher
  eggs?: Array<[type: BirthdayEgg, qty: number]>;
  shop?: Array<[name: string, qty: number]>; // nome exato do item na loja
  coins?: number;
  food?: number;
  sweet?: number;
};

export const BIRTHDAY_CHOICES: Record<BirthdayChoice, { item: string; title: string; button: string; done: string }> = {
  MEGA: { item: "Pedra de Mega Evolução", title: "🔮 Escolha sua Pedra de Mega Evolução!", button: "Escolher minha pedra", done: "Pedra de mega escolhida! 🔮" },
  TM: { item: "TM de habilidade oculta", title: "📀 Escolha seu TM de habilidade oculta!", button: "Escolher meu TM", done: "TM escolhido! 📀" },
  MILESTONE: { item: "Marco de Postura", title: "🥋 Escolha seu Marco de Postura!", button: "Escolher meu Marco", done: "Marco de Postura escolhido! 🥋" },
};

const EGG_LABEL: Record<BirthdayEgg, string> = { RARE: "Ovo Raro", SPECIAL: "Ovo Especial", LAB: "Ovo de Laboratório" };

export const BIRTHDAY_KITS: BirthdayKit[] = [
  { id: "LAB_EGG_FEATHER", label: "Kit Laboratório", emoji: "🧪", color: "#a855f7",
    eggs: [["LAB", 1], ["SPECIAL", 1]], shop: [["Pena Arco-Íris de Laboratório Potente", 1], ["Proteína Zika", 1]] },
  { id: "SPECIAL_EGGS", label: "Ninhada Especial", emoji: "✨", color: "#f59e0b",
    eggs: [["SPECIAL", 4]], shop: [["Pena Arco-Íris Especial Potente", 2]] },
  { id: "TM_CHOICE", label: "TM à escolha", emoji: "📀", color: "#6366f1", choice: "TM",
    eggs: [["SPECIAL", 1]], shop: [["Proteína Zika", 3]] },
  { id: "SUPPORT_PACK", label: "Kit Academia", emoji: "💪", color: "#22c55e",
    shop: [["Proteína Zika", 3], ["Vitamina Chocante", 5], ["Cesta de Piquenique Chocante", 2], ["Amuleto da Sorte", 2], ["Ovo da Sorte", 1]] },
  { id: "RARE_EGGS_PICNIC", label: "Piquenique de Ovos Raros", emoji: "🧺", color: "#3b82f6",
    eggs: [["RARE", 6]], shop: [["Cesta de Piquenique Chocante", 3], ["Amuleto da Sorte", 3], ["Vitamina Chocante", 1]] },
  { id: "FEATHERS", label: "Penas Arco-Íris Potentes", emoji: "🌈", color: "#ec4899",
    shop: [["Pena Arco-Íris de Laboratório Potente", 2], ["Pena Arco-Íris Especial Potente", 3], ["Pena Arco-Íris de Evento Potente", 2], ["Pena Arco-Íris Rara Potente", 1]] },
  { id: "MILESTONE_CHOICE", label: "Marco de Postura à escolha", emoji: "🥋", color: "#ef4444", choice: "MILESTONE",
    shop: [["Compartilhador Geral de XP", 1], ["Proteína Zika", 2], ["Vitamina Chocante", 4]] },
  { id: "COINS_FOOD", label: "Chuva de ZikaCoins", emoji: "🪙", color: "#eab308",
    coins: 15000, food: 100, sweet: 80 },
  { id: "MEGA_CHOICE", label: "Pedra de Mega à escolha", emoji: "🔮", color: "#06b6d4", choice: "MEGA",
    shop: [["Proteína Zika", 2], ["Vitamina Chocante", 1]] },
];

export function getBirthdayKit(id: string): BirthdayKit | undefined {
  return BIRTHDAY_KITS.find((kit) => kit.id === id);
}

/** Linhas legíveis do prêmio, montadas do próprio conteúdo do kit. */
export function birthdayKitLines(kit: BirthdayKit): string[] {
  const line = (qty: number, name: string) => `${qty.toLocaleString("pt-BR")}x ${name}`;
  return [
    ...(kit.choice ? [`1x ${BIRTHDAY_CHOICES[kit.choice].item} à sua escolha`] : []),
    ...(kit.coins ? [`${kit.coins.toLocaleString("pt-BR")} ZikaCoins`] : []),
    ...(kit.eggs ?? []).map(([type, qty]) => line(qty, EGG_LABEL[type])),
    ...(kit.shop ?? []).map(([name, qty]) => line(qty, name)),
    ...(kit.food ? [line(kit.food, "Comida de Mascote")] : []),
    ...(kit.sweet ? [line(kit.sweet, "Doce de Mascote")] : []),
  ];
}
