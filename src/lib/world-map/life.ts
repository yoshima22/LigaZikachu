// Quem povoa as rotas. Posição, aparência e time vêm dos jogos (scripts/build-world-trainers.ts); título e falas são nossos.
import hoenn from "@/world-data/hoenn/life.json";
import johto from "@/world-data/johto/life.json";
import kanto from "@/world-data/kanto/life.json";
import type { RegionId } from "./content";
import { npc, type Npc, type TrainerSpot } from "./kit";

type Row = [place: string, name: string, look: string, x: number, y: number, team: number[], level: number, fromNode?: 1];
export const LIFE = { kanto, johto, hoenn } as unknown as Record<RegionId, { trainers: Row[]; elements: Record<string, string[]> }>;

/** Aparência -> [título, falas]. */
const PEOPLE: Record<string, [title: string, ...lines: string[]]> = {
  youngster: ["Jovem", "Short é confortável e fácil de usar. Batalhar também!", "Ei, seus olhos encontraram os meus. Agora já era!", "Treinei a manhã inteira para dizer isto: lute comigo!"],
  lass: ["Moça", "Você parece forte. Mas parecer é fácil.", "Combinei de só voltar para casa depois de uma vitória.", "Meus mascotes são fofos até a luta começar."],
  bug_catcher: ["Caçador de Insetos", "Insetos crescem rápido. Fugir não vai adiantar!", "Achei este time embaixo de uma folha. É sério!", "Cuidado com a teia. Ops, tarde demais."],
  picnicker: ["Excursionista", "Lanche na mochila, time na mão. Vamos!", "Depois da batalha a gente divide o sanduíche.", "Errei a trilha, mas acertei o rival."],
  camper: ["Campista", "Minha barraca é logo ali. Seu time vai precisar deitar.", "Dormi ao relento e acordei com vontade de batalhar.", "Fogueira acesa, batalha também!"],
  hiker: ["Montanhista", "A montanha ensina paciência. Eu faltei nessa aula.", "Carrego pedra o dia inteiro. Algumas têm olhos.", "Só passa quem aguenta o peso!"],
  little_girl: ["Menina", "Meu time tem laço e golpe forte!", "Eu ganho sempre da minha irmã. Quer ver?"],
  little_boy: ["Menino", "Eu sou pequeno, mas meu time não é!", "Se eu ganhar, você me dá um doce?"],
  poke_maniac: ["Colecionador", "Raro, raríssimo e meu. Quer ver de perto?", "Meu quarto não cabe mais nada. A arena ainda cabe!"],
  old_man_1: ["Veterano", "Sessenta anos de batalha. O joelho sente, o time não.", "No meu tempo a gente ia a pé e gostava."],
  old_woman: ["Veterana", "Sente aqui, criança. Primeiro perca, depois tome chá.", "Já esqueci mais estratégias do que você conhece."],
  fisher: ["Pescador", "Fisguei um desafio. Você é pequeno, mas serve.", "Silêncio! Tarde demais, o peixe foi embora. Pague por isso!", "Hoje a isca foi você."],
  rocker: ["Roqueiro", "Um, dois, três e… choque!", "O volume está no onze. A minha confiança também.", "Esta batalha vai virar refrão!"],
  beauty: ["Modelo", "Não borre a minha maquiagem e talvez eu pegue leve.", "Vencer combina com qualquer roupa."],
  biker: ["Motoqueiro", "A estrada é minha. O pedágio é uma batalha.", "Sai da frente ou acelera!", "Pneu quente, time mais quente ainda."],
  swimmer_m_water: ["Nadador", "Aqui não dá pé. Para você.", "Dei cem braçadas para chegar a esta luta!", "A água está fria, mas o meu time está aquecido."],
  swimmer_f_water: ["Nadadora", "Boiar é fácil. Ganhar de mim, não.", "Vamos ver quem afunda primeiro!", "Cuidado com a onda. A onda sou eu."],
  cooltrainer_m: ["Ás", "Não perco tempo com treino leve.", "Mostre a sua melhor jogada. Vou responder com a minha pior."],
  cooltrainer_f: ["Ás", "Estudei o seu jeito de andar. Já sei como você luta.", "Vencer é hábito. Perder é boato."],
  pokefan_m: ["Fã", "Tenho foto de todos eles na carteira. Olha só este!", "Ninguém ama este time mais do que eu!"],
  pokefan_f: ["Fã", "Penteei todo mundo hoje cedo. Não despenteie!", "Eles comem melhor do que eu, sabia?"],
  fat_man: ["Cozinheiro", "Batalha abre o apetite. Vamos logo!", "Receita do dia: derrota ao molho."],
  psychic_m: ["Vidente", "Eu já sabia que você ia dizer isso.", "Sua próxima escolha será errada. Eu vi."],
  balding_man: ["Engenheiro", "Calculei a chance de você ganhar. Prefiro não comentar.", "Faísca no lugar certo resolve qualquer coisa."],
  policeman: ["Guarda", "Ronda de rotina. Mostre o seu time.", "Aqui ninguém passa correndo!"],
  sailor: ["Marujo", "Em terra ou no mar, eu não balanço!", "Cada tatuagem é uma vitória. Tem espaço para a sua derrota."],
  woman_1: ["Professora", "Prova surpresa! Guardem os livros.", "Vale nota, então capriche."],
  woman_2: ["Criadora", "Criei cada um desde o ovo. Eles não me decepcionam.", "Carinho também vira força, sabia?"],
  black_belt: ["Carateca", "Mil chutes por dia. Este é o mil e um!", "Respeite o adversário. Depois derrube."],
  crush_girl: ["Lutadora", "Punho fechado, mente aberta!", "Aqueci agora mesmo. Que sorte a minha!"],
  rocket_m: ["Recruta Rocket", "Encrenca chegou, e chegou em dobro!", "Entregue a mochila e ninguém se machuca. Mentira, vamos lutar."],
  scientist: ["Cientista", "Preciso de um voluntário para o experimento. Achei.", "Hipótese: você perde. Vamos testar."],
  man: ["Viajante", "Estou na estrada há meses. Cada rival é uma história.", "Só mais uma batalha e eu volto para casa. Prometo."],
  rich_boy: ["Riquinho", "Meu pai comprou esta rota. Brincadeira. Ou não."],
  ninja_boy: ["Ninja", "Você não me viu chegar. Viu?", "Bomba de fumaça! Ué, acabou. Então é na luta."],
  cycling_triathlete_m: ["Ciclista", "Não posso parar, senão esfria. Vamos lutar rápido!"],
  cycling_triathlete_f: ["Ciclista", "Pedalei cinquenta quilômetros e ainda sobra perna!"],
  running_triathlete_m: ["Corredor", "Tente acompanhar o meu ritmo!"],
  running_triathlete_f: ["Corredora", "Batalha conta como aquecimento, né?"],
  hex_maniac: ["Ocultista", "Os espíritos escolheram você. Azar o seu."],
  aqua_member_m: ["Recruta Aqua", "O mar vai engolir tudo. Comece se molhando!"],
  aqua_member_f: ["Recruta Aqua", "Fora do caminho da Equipe Aqua!"],
  magma_member_m: ["Recruta Magma", "Terra firme para todos, menos para você!"],
  magma_member_f: ["Recruta Magma", "A Equipe Magma não aceita testemunhas!"],
};
const HARD = ["cooltrainer_m", "cooltrainer_f", "psychic_m", "black_belt", "old_man_1", "old_woman"];
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Monta os desafiantes de rota e anota a posição de cada um em `spots`. Quem já existe na história ou cairia em cima de alguém fica de fora. */
export function roadTrainers(story: Npc[], spots: Record<string, TrainerSpot>, region: RegionId): Npc[] {
  return LIFE[region].trainers.flatMap(([place, name, look, x, y, team, , fromNode], i) => {
    const [title, ...lines] = PEOPLE[look], neighbors = story.filter((item) => item.place === place);
    const crowded = neighbors.some((item) => { const spot = spots[item.id]; return spot && Boolean(spot[3]) === Boolean(fromNode) && Math.hypot(spot[1] - x, spot[2] - y) < 2; });
    if (crowded || neighbors.some((item) => plain(item.name).split(" ").includes(plain(name)))) return [];
    const hard = HARD.includes(look), rival = npc(place, `${title} ${name}`, team, lines[i % lines.length], { tier: hard ? "hard" : "easy", coins: 25 + team.length * 15 + (hard ? 30 : 0), road: true });
    if (spots[rival.id]) return []; // dois com o mesmo nome no mesmo lugar
    spots[rival.id] = fromNode ? [look, x, y, true] : [look, x, y];
    return [rival];
  });
}

/** Lugares sem registro nos dados dos jogos. */
const EXTRA_ELEMENTS: Record<string, string[]> = { "hoenn-league": ["water", "flying"], "route-111": ["ground", "rock", "steel"], "weather-institute": ["water", "grass", "electric"] };
/** Tipos que mais aparecem fora das cidades, do mais comum ao menos comum. */
export const elementsAt = (place: string): string[] => EXTRA_ELEMENTS[place] ?? Object.values(LIFE).find((life) => place in life.elements)?.elements[place] ?? [];
