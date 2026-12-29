// Nomes em português das abas e peças, usados pelo criador e pelo painel do admin.
import { ownLabel, type Group, type Slot } from "./trainer";

export const TABS: { slot: Slot; label: string }[] = [
  { slot: "base", label: "Corpo" }, { slot: "eyes", label: "Olhos" }, { slot: "hair", label: "Cabelo" }, { slot: "face", label: "Rosto" },
  { slot: "hat", label: "Cabeça" }, { slot: "top", label: "Blusa e vestido" }, { slot: "bottom", label: "Calça e saia" }, { slot: "bag", label: "Costas" },
];
export const GROUPS: { group: Group | null; label: string }[] = [{ group: "m", label: "Masculinos" }, { group: "f", label: "Femininos" }, { group: null, label: "Todos" }];

const STYLE_LABEL: Record<string, string> = {
  "beach": "Praia", "classy": "Social", "formal": "Formal", "collared-shirt": "Camisa polo", "hoodie": "Moletom",
  "jumpsuit": "Macacão", "jumpsuit-alt": "Macacão esportivo", "lord-suit": "Traje de lorde", "open-jacket": "Jaqueta aberta",
  "scarf-shirt": "Camisa com cachecol", "school-uniform": "Uniforme escolar", "shirt-combo": "Camisa sobreposta", "t-shirt": "Camiseta",
  "tank-top": "Regata", "trenchcoat": "Sobretudo", "turtleneck": "Gola alta", "v-neck": "Gola V", "vest": "Colete",
  "capris": "Capri", "jeans": "Jeans", "jumpsuit-pants": "Calça de macacão", "jumpsuit-pants-alt": "Calça esportiva",
  "long-skirt": "Saia longa", "pants-and-boots": "Calça com botas", "pencil-skirt": "Saia lápis", "ribbon-skirt": "Saia com laço", "shorts": "Shorts",
  "beanie": "Gorro", "beret": "Boina", "bonnet": "Touca", "cat-ears": "Orelhas de gato", "crown": "Coroa", "devil": "Chifres",
  "feather-hat": "Chapéu com pena", "fedora": "Fedora", "flower": "Flor", "glasses": "Óculos", "hair-band": "Tiara", "headband": "Faixa",
  "mining": "Capacete de minerador", "poop": "Cocô", "ribbon": "Laço", "straw-hat": "Chapéu de palha", "sun-hat": "Chapéu de sol", "cap": "Boné",
  "bag": "Bolsa", "rucksack": "Mochila", "sporty-backpack": "Mochila esportiva",
  "party": "Chapéu de festa", "santa": "Gorro de Natal", "wizard": "Chapéu de mago", "top-hat": "Cartola", "halo": "Auréola", "bunny": "Orelhas de coelho",
  "headphones": "Fones", "sunglasses": "Óculos escuros", "eyepatch": "Tapa-olho", "mask": "Máscara", "m": "Corpo 1 (masculino)", "f": "Corpo 2 (feminino)",
  "chef": "Chapéu de chef", "cowboy": "Chapéu de cowboy", "pirate": "Chapéu de pirata", "viking": "Elmo viking", "graduation": "Capelo", "propeller": "Boné de hélice",
  "sombrero": "Sombrero", "frog": "Capuz de sapo", "electric-ears": "Orelhas elétricas", "antennae": "Antenas", "unicorn": "Chifre de unicórnio", "sprout": "Broto",
  "big-bow": "Laço gigante", "laurel": "Coroa de louros", "turban": "Turbante", "knight": "Elmo de cavaleiro", "bucket": "Bucket", "backwards-cap": "Boné para trás",
  "round-glasses": "Óculos redondos", "heart-glasses": "Óculos de coração", "monocle": "Monóculo", "mustache": "Bigode", "beard": "Barba", "blush": "Bochechas coradas",
  "freckles": "Sardas", "scar": "Cicatriz", "bandage": "Curativo", "clown-nose": "Nariz de palhaço", "ninja": "Máscara ninja", "war-paint": "Pintura de guerra", "tears": "Lágrimas",
  "cape": "Capa", "angel-wings": "Asas de anjo", "dragon-wings": "Asas de dragão", "fairy-wings": "Asas de fada", "shell": "Casco", "ball-pack": "Mochila Pokébola",
  "sword": "Espada", "guitar": "Violão", "fox-tail": "Cauda de raposa", "jetpack": "Jetpack",
  "eyes": "Normais", "closed": "Fechados", "happy": "Felizes", "angry": "Bravos", "big": "Arregalados", "bright": "Brilhantes", "sleepy": "Sonolentos", "wink": "Piscando", "dots": "Pontinhos",
  "t-shirt-striped": "Camiseta listrada", "t-shirt-two-tone": "Camiseta bicolor", "t-shirt-split": "Camiseta dividida", "t-shirt-camo": "Camiseta camuflada", "t-shirt-dots": "Camiseta de bolinhas",
  "tank-top-striped": "Regata listrada", "tank-top-two-tone": "Regata bicolor", "hoodie-striped": "Moletom listrado", "hoodie-camo": "Moletom camuflado", "hoodie-two-tone": "Moletom bicolor",
  "sweater-striped": "Suéter listrado", "sweater-festive": "Suéter natalino", "shirt-plaid": "Camisa xadrez", "shirt-dots": "Camisa de bolinhas", "shirt-pinstripe": "Camisa risca de giz",
  "trenchcoat-plaid": "Sobretudo xadrez", "trenchcoat-camo": "Sobretudo camuflado", "tee-over-turtleneck": "Camiseta com gola alta", "tee-over-shirt": "Camiseta com camisa",
  "tank-over-tee": "Regata com camiseta", "tank-over-turtleneck": "Regata com gola alta",
  "jeans-two-tone": "Jeans bicolor", "jeans-camo": "Calça camuflada", "jeans-striped": "Calça listrada", "jeans-plaid": "Calça xadrez", "shorts-striped": "Shorts listrado", "shorts-camo": "Shorts camuflado",
  "shorts-split": "Shorts bicolor", "long-skirt-plaid": "Saia xadrez", "long-skirt-striped": "Saia listrada", "long-skirt-dots": "Saia de bolinhas", "capris-plaid": "Capri xadrez",
};

export function styleLabel(slot: Slot, style: string): string {
  return ownLabel(slot, style) ?? STYLE_LABEL[style] ?? (style.endsWith("-f") ? `${STYLE_LABEL[style.slice(0, -2)]} 2` : style);
}
