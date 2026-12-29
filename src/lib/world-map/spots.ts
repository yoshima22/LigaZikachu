// O que dá para clicar dentro de cada local (prédios e pessoas) e as informações dos locais.
// Posições em quadros, contadas do canto do mapa original de FireRed/LeafGreen (portas dos prédios, lugar das pessoas).
// Lemas e fatos seguem as placas e os jogos oficiais, com texto próprio. As falas são da liga.
import { MAP, NODES } from "./map";

export type SpotKind = "center" | "market" | "gym" | "house" | "person" | "trainer";
export type Spot = { id: string; place: string; kind: SpotKind; name: string; look?: string; owner?: string; line?: string; about?: string; x: number; y: number };
type Row = [kind: SpotKind, x: number, y: number, name: string, look: string, owner: string, line: string, about?: string];

const NURSE = "Pode deixar comigo. Em um instante seu time estará novo em folha!";
const center = (x: number, y: number): Row => ["center", x, y, "Centro Pokémon", "nurse", "Enfermeira Joy", NURSE];
const market = (x: number, y: number, line = "Bem-vindo! Dê uma olhada nas prateleiras."): Row => ["market", x, y, "Mercado Pokémon", "clerk", "Atendente", line];
const gym = (x: number, y: number): Row => ["gym", x, y, "Ginásio", "gym_guy", "Conselheiro do ginásio", "Fala, futuro campeão! Leia as regras antes de entrar."];
const person = (x: number, y: number, look: string, name: string, line: string): Row => ["person", x, y, name, look, name, line];

const ROWS: Record<string, Row[]> = {
  "pallet-town": [
    ["center", 6, 7, "Sua casa", "mom", "Mãe", "Descanse um pouco. Seu quarto e o baú estão do jeito que você deixou.", "A casa de onde o treinador parte. A mãe cuida do time como um Centro Pokémon."],
    ["market", 15, 7, "Casa do rival", "daisy", "Daisy", "Meu irmão saiu correndo e nem levou lanche. Quer ficar com os dele?", "Aqui moram o rival e a irmã, Daisy, netos do Professor Carvalho."],
    ["house", 16, 13, "Laboratório do Prof. Carvalho", "prof_oak", "Prof. Carvalho", "A Dra. Cleide pegou minha bancada emprestada. O teto novo ficou ótimo, não acha?", "O laboratório onde o Professor Carvalho pesquisa Pokémon e entrega os primeiros parceiros."],
    person(3, 10, "woman_1", "Moradora", "Quando a mata se mexe, é bom ter um mascote por perto."),
    person(13, 17, "fat_man", "Fã de tecnologia", "O barco daqui leva até Cinnabar. Confira o horário antes de fazer a mala."),
  ],
  "viridian-city": [
    center(26, 26), market(36, 19), gym(36, 10),
    ["house", 25, 11, "Casa dos apelidos", "balding_man", "Pai do Speary", "Nosso Spearow se chama Speary. Nome bom é nome fácil de gritar na batalha.", "Uma família apaixonada por apelidos, com um Spearow chamado Speary."],
    ["house", 25, 18, "Escola de Treinadores", "lass", "Aluna", "Está no quadro: veneno, sono e paralisia não passam sozinhos. Leve a cura na mochila.", "A escola ensina o básico das batalhas e das condições que afetam os Pokémon."],
    person(34, 11, "old_man_1", "Senhor do café", "O líder daqui vive fora. Dizem que só volta para quem tem sete insígnias."),
    person(20, 12, "woman_3", "Neta", "A floresta ao norte é um labirinto. Os insetos adoram, eu não."),
    person(33, 26, "youngster", "Garoto", "Para o oeste fica a Liga. Eu fui até a porta e voltei correndo."),
  ],
  "pewter-city": [
    center(17, 25), market(28, 18), gym(15, 16),
    ["house", 17, 6, "Museu de Ciências", "scientist", "Pesquisador", "Fósseis no térreo, espaço no andar de cima. Não encoste em nada, por favor.", "O museu guarda fósseis de Pokémon pré-históricos e uma mostra sobre o espaço."],
    ["house", 33, 11, "Casa do Nidoran", "man", "Dono do Nidoran", "Troquei por ele e até hoje não me obedece. Sem insígnia, ninguém me respeita.", "Pokémon trocados crescem rápido, mas ignoram treinadores pouco experientes."],
    ["house", 9, 30, "Casa do veterano", "old_man_2", "Veterano", "Brock não corre. Quem chega cansado na última rodada perde para ele.", "O morador ensina sobre golpes e condições de batalha."],
    person(33, 17, "man", "Morador", "Aqui até o ar tem cor de pedra."),
    person(33, 27, "bug_catcher", "Caçador de insetos", "Saí da floresta ontem. Ou foi anteontem?"),
  ],
  "cerulean-city": [
    center(22, 19), market(29, 28, "Temos lanterna! Sem ela, o Rock Tunnel vira um passeio às cegas."), gym(31, 21),
    ["house", 13, 28, "Loja de bicicletas", "clerk", "Vendedor", "As bicicletas ainda não chegaram. Volte em breve!", "A loja é famosa pelas bicicletas de um milhão."],
    ["house", 10, 11, "Casa das insígnias", "old_man_1", "Colecionador", "Cada insígnia abre um pedaço de Kanto. Por isso eu guardo a caixa vazia: dá esperança.", "O morador conhece o segredo das oito insígnias de Kanto."],
    ["house", 30, 11, "Casa assaltada", "worker_m", "Vítima da Equipe Rocket", "Entraram pelos fundos e levaram um disco de golpe! O guarda ainda procura pistas.", "A Equipe Rocket invadiu a casa para roubar uma máquina que ensina a cavar."],
    ["house", 15, 17, "Casa das trocas", "old_woman", "Dona da casa", "Meu marido troca de tudo. Esconda sua mochila.", "Um casal que adora trocar Pokémon."],
    ["house", 17, 11, "Casa do pó de frutas", "balding_man", "Boticário", "Fruta boa, moída na hora, cura quase tudo. Menos teimosia.", "O morador prepara remédios com pó de frutas."],
    person(31, 12, "policeman", "Guarda", "Circulando, por favor. É cena de crime."),
    person(9, 23, "balding_man", "Ciclista frustrado", "Um milhão por uma bicicleta! Um milhão!"),
    person(34, 22, "youngster", "Fã da Misty", "Fogo, pedra e terra nem entram na arena dela."),
  ],
  "vermilion-city": [
    center(15, 6), market(29, 17, "Facão de trilha em promoção. A Diglett's Cave agradece."), gym(14, 25),
    ["house", 23, 34, "Cais do S.S. Anne", "sailor", "Marinheiro", "O navio para outras regiões ainda não tem data. O capitão está enjoado.", "O porto recebe o S.S. Anne, navio de luxo que dá a volta ao mundo."],
    ["house", 12, 17, "Fã-Clube Pokémon", "gentleman", "Presidente do clube", "Sente-se! Vou contar tudo sobre a minha Rapidash. Tem umas quatro horas?", "O presidente do clube fala do seu Pokémon favorito para quem quiser ouvir."],
    ["house", 9, 6, "Casa do guru da pesca", "fisher", "Guru da pesca", "Pescar é esperar com estilo. Meus irmãos também entendem do assunto.", "O primeiro de três irmãos apaixonados por pesca. Os outros vivem em Fuchsia e na Rota 12."],
    ["house", 28, 24, "Casa do Pidgey carteiro", "youngster", "Dono do Pidgey", "Meu Pidgey leva cartas até Saffron. Ele não paga pedágio no portão.", "Daqui um Pidgey voa com cartas para um amigo em Saffron."],
    ["house", 19, 17, "Casa das trocas", "little_girl", "Colecionadora", "Troco qualquer coisa por qualquer outra. Menos meu irmão. Ele ninguém quis.", "Uma moradora que propõe trocas a quem passa."],
    person(17, 9, "old_man_1", "Pescador aposentado", "O pôr do sol daqui é o melhor de Kanto. E é de graça."),
    person(36, 10, "old_man_2", "Dono do terreno", "Meu Machop amassa a terra há anos. Um dia vira prédio."),
  ],
  "lavender-town": [
    center(6, 5), market(20, 15, "Reviver é o que mais sai por aqui. Não me pergunte por quê."),
    ["house", 18, 6, "Torre Pokémon", "channeler", "Médium", "Fale baixo. Eles estão descansando.", "Um memorial de vários andares para os Pokémon que já partiram."],
    ["house", 10, 11, "Abrigo do Sr. Fuji", "mr_fuji", "Sr. Fuji", "Todo Pokémon abandonado tem um lugar aqui. Uma flauta também ajuda a acordar os preguiçosos.", "O Sr. Fuji cuida de Pokémon órfãos e abandonados."],
    ["house", 5, 16, "Casa do Cubone", "woman_2", "Cuidadora", "A Equipe Rocket levou a mãe dele. Aqui ele nunca fica sozinho.", "A casa acolhe um Cubone que perdeu a mãe para a Equipe Rocket."],
    ["house", 10, 16, "Avaliador de nomes", "old_man_2", "Avaliador oficial", "Um bom apelido vale meia batalha. Os outros cinquenta por cento são sorte.", "O avaliador oficial troca o apelido dos Pokémon."],
    person(19, 10, "little_girl", "Menina", "Você acredita em fantasmas? Que bom. É só essa mão branca no seu ombro."),
  ],
  "celadon-city": [
    center(48, 11),
    ["market", 11, 14, "Loja de Departamentos", "clerk", "Atendente", "Cinco andares de compras! O chá gelado fica no terraço, os guardas de Saffron adoram.", "A maior loja de Kanto, com vários andares e máquinas de bebida no terraço."], gym(11, 30),
    ["house", 34, 21, "Cassino", "rocket_m", "Segurança suspeito", "Não tem nada atrás do cartaz. Por que você olhou para o cartaz?", "O salão de jogos esconde uma base da Equipe Rocket no subsolo."],
    ["house", 39, 20, "Troca de prêmios", "clerk", "Atendente", "Aqui só fichas do cassino. Moeda do modo eu não aceito.", "As fichas ganhas no cassino viram prêmios neste balcão."],
    ["house", 30, 11, "Mansão Celadon", "old_woman", "Dona do prédio", "No terraço mora um Eevee. O chá da casa é por minha conta, mas a receita não.", "Prédio residencial onde os jogos escondem um Eevee."],
    ["house", 37, 29, "Restaurante", "fat_man", "Cliente", "Dizem que há um porão sob o cassino. Passa o sal?", "Ponto de encontro dos moradores e dos azarados do cassino."],
    ["house", 41, 29, "Casa do Chefe", "rocket_m", "Chefe", "As máquinas dão um lucro… quer dizer, saia daqui!", "Os donos do cassino se reúnem aqui, e não são gente boa."],
    ["house", 49, 29, "Hotel", "beauty", "Hóspede", "Estou de férias com meu namorado. E com meu irmão, infelizmente.", "Um hotel para pessoas, sempre lotado."],
    person(11, 18, "little_girl", "Menina", "Minha mãe foi comprar uma coisa só. Faz três horas."),
    person(9, 30, "old_man_1", "Admirador", "O ginásio é um jardim lindo. Pena que não me deixam entrar."),
  ],
  "fuchsia-city": [
    center(25, 31), market(11, 15, "Antídoto na promoção! O líder daqui é ótimo para os negócios."), gym(9, 32),
    ["house", 24, 5, "Zona Safari", "worker_m", "Funcionário", "O parque está fechado para visitas. Os Tauros precisam de paz.", "Uma reserva enorme onde vivem Pokémon raros."],
    ["house", 28, 16, "Escritório do Safari", "worker_m", "Guarda-parque", "O diretor perdeu a dentadura lá dentro. De novo.", "A administração da Zona Safari."],
    ["house", 33, 31, "Casa do diretor", "old_man_1", "Diretor do Safari", "Hif fuff hefifoo!", "O diretor da Zona Safari perdeu a dentadura de ouro no parque."],
    ["house", 14, 31, "Casa do avô do Bill", "old_man_2", "Avô do Bill", "Meu neto coleciona tudo desde pequeno. Ainda faltam as meias.", "A família de Bill, o maior colecionador de Kanto, mora aqui."],
    ["house", 38, 31, "Casa do irmão mais velho", "fisher", "Irmão mais velho do guru", "Meu irmão pesca bem. Eu pesco melhor.", "O irmão mais velho do guru da pesca de Vermilion."],
    ["house", 19, 31, "Apagador de golpes", "balding_man", "Apagador de golpes", "Eu faço qualquer Pokémon esquecer um golpe. Do que falávamos mesmo?", "O morador faz os Pokémon esquecerem golpes."],
    person(37, 17, "fat_man", "Turista", "Vim só pelo zoológico. As plaquinhas são ótimas."),
    person(15, 11, "bug_catcher", "Aprendiz de ninja", "Koga já envenenou você. Brincadeira. Ou não."),
  ],
  "cinnabar-island": [
    center(14, 11), market(19, 11, "Cinza vulcânica fresquinha, direto da montanha!"), gym(20, 4),
    ["house", 8, 3, "Mansão Pokémon", "scientist", "Pesquisador", "Os diários falam de uma criatura nova. As páginas do fim estão queimadas.", "Uma mansão em ruínas, onde diários contam a origem do Mewtwo."],
    ["house", 8, 9, "Laboratório Pokémon", "scientist", "Cientista", "Traga um fóssil e saia para dar uma volta. Quando voltar, ele estará com fome.", "Os cientistas daqui trazem de volta Pokémon a partir de fósseis."],
    person(11, 11, "old_man_1", "Ilhéu", "O chão aqui é quente até no inverno. Economizo em meias."),
    person(14, 6, "woman_2", "Moradora", "Blaine só abre a porta para quem gosta de charadas."),
  ],
  "saffron-city": [
    center(24, 38), market(40, 21), gym(46, 12),
    ["house", 33, 30, "Silph Co.", "scientist", "Funcionário da Silph", "Aqui nascem quase todas as Poké Bolas. Crachá, por favor.", "A maior empresa de Kanto, que desenvolve equipamentos para treinadores."],
    ["house", 40, 12, "Dojo de Luta", "black_belt", "Mestre do dojo", "Já fomos o ginásio oficial. A Sabrina previu tudo, claro.", "O dojo perdeu para Sabrina o título de ginásio oficial da cidade."],
    ["house", 22, 14, "Casa da Imitadora", "little_girl", "Imitadora", "“Oi, tudo bem?” Oi, tudo bem? “Pare de me copiar!” Pare de me copiar!", "A menina repete tudo o que as visitas dizem."],
    ["house", 43, 38, "Casa do Sr. Vidente", "old_man_2", "Sr. Vidente", "Não diga nada! Você quer… sair pela porta. Acertei?", "O morador lê o pensamento das visitas."],
    ["house", 27, 21, "Casa do Pidgey carteiro", "man", "Amigo de Vermilion", "Chegou carta de Vermilion! Veio com uma pena de brinde.", "Destino do Pidgey que leva cartas desde Vermilion."],
    ["house", 47, 21, "Fã-clube de treinadores", "beauty", "Fã número um", "Você é famoso? Ainda não? Eu espero.", "Os sócios escolhem um treinador favorito e mudam de ideia toda semana."],
    person(39, 16, "man", "Morador", "A Equipe Rocket rondava o prédio da Silph. Ainda olho por cima do ombro."),
    person(37, 32, "youngster", "Garoto", "Os trens para Johto vão sair daqui. Um dia."),
  ],
  "indigo-plateau": [
    ["center", 11, 6, "Sede da Liga Pokémon", "nurse", "Enfermeira Joy", "Última parada antes da Elite. Recupere todo mundo e respire fundo.", "A sede da Liga, onde a Elite dos Quatro recebe quem tem as oito insígnias."],
  ],
  "route-2": [["house", 17, 22, "Casa da rota", "woman_1", "Moradora", "Mascote desmaiado não luta, mas ainda ajuda na trilha. Aqui, não: leve um Reviver.", "Uma casa isolada no trecho leste da rota."]],
  "route-4": [["center", 12, 5, "Centro Pokémon", "nurse", "Enfermeira Joy", NURSE, "O último Centro antes da escuridão do Mt. Moon."], person(9, 8, "woman_1", "Alpinista", "Dizem que Clefairys dançam na montanha quando a lua está cheia.")],
  "route-5": [["house", 23, 25, "Creche Pokémon", "old_man_1", "Dono da creche", "Hoje não temos vagas. Os bebês fizeram uma barricada.", "Um casal cuida dos Pokémon enquanto os treinadores viajam."]],
  "route-10": [["center", 13, 20, "Centro Pokémon", "nurse", "Enfermeira Joy", NURSE, "Fica na boca do Rock Tunnel."]],
  "route-12": [["house", 12, 86, "Casa de pesca", "fisher", "Irmão caçula do guru", "Meus irmãos falam demais. Peixe não gosta de conversa.", "O irmão caçula do guru da pesca de Vermilion."]],
  "route-16": [["house", 10, 5, "Refúgio secreto", "lass", "Garota escondida", "Você me achou! Não conte a ninguém, e finjo que não vi você.", "Uma garota se esconde aqui e ensina os Pokémon a voar."]],
  "route-25": [["house", 51, 4, "Casa do Bill", "bill", "Bill", "Meu teletransporte está quase perfeito. Só não entre junto com um Pokémon.", "Bill, criador do sistema de armazenamento de Pokémon, faz suas experiências aqui."]],
};

/** Onde fica cada treinador do modo: aparência e posição. Sem mapa próprio (cavernas), a posição conta do ponto do local. */
const TRAINERS: Record<string, [look: string, x: number, y: number, fromNode?: true]> = {
  "route-1:joaozinho": ["youngster", 19, 16], "route-22:rival-teo": ["blue", 25, 5], "viridian-forest:iris": ["lass", -3, 1, true], "viridian-forest:milo": ["bug_catcher", 3, 1, true],
  "route-3:gil": ["hiker", 29, 10], "mt-moon:cientista-perdido": ["scientist", -4, 2, true], "mt-moon:dupla-rocket": ["rocket_m", 4, 2, true], "route-24:guarda-da-ponte": ["policeman", 12, 19],
  "route-25:beto": ["youngster", 36, 4], "route-6:casal-de-campistas": ["camper", 12, 21], "route-11:rui": ["balding_man", 42, 8], "digletts-cave:escavador-nino": ["hiker", 3, 1, true],
  "route-9:nara": ["picnicker", 60, 9], "rock-tunnel:tobias": ["hiker", 3, 2, true], "power-plant:guardiao-eletrico": ["scientist", 3, 1, true], "route-8:lia": ["beauty", 24, 17],
  "route-7:vendedora-ambulante": ["woman_3", 3, 0, true], "route-16:gangue-da-ciclovia": ["biker", 10, 14], "route-17:ciclista-veloz": ["biker", 7, 38], "route-18:observador-de-aves": ["man", 41, 15],
  "route-12:pescador-ivo": ["fisher", 13, 59], "route-13:criadora-de-aves": ["picnicker", 35, 10], "route-14:motoqueiro-tuca": ["biker", 7, 34], "route-15:dupla-de-irmas": ["lass", 44, 13],
  "route-19:nadador-caio": ["swimmer_m_water", 16, 22], "route-20:nadadora-bia": ["swimmer_f_water", 93, 10], "route-21:marujo-nico": ["sailor", 16, 26], "seafoam-islands:guardiao-do-gelo": ["cooltrainer_m", 3, 1, true],
  "route-23:veterana-dora": ["cooltrainer_f", 14, 61], "victory-road:ultimo-da-fila": ["black_belt", 3, 1, true], "indigo-plateau:elite-de-kanto": ["lance", 14, 9],
};

const [ox, oy] = [(place: string) => MAP.origins[place][0], (place: string) => MAP.origins[place][1]];
export const SPOTS: Spot[] = Object.entries(ROWS).flatMap(([place, rows]) => rows.map(([kind, x, y, name, look, owner, line, about], i) => ({ id: `${place}#${i}`, place, kind, name, look, owner, line, about, x: ox(place) + x, y: oy(place) + y })));
export const SPOT_BY_ID = new Map(SPOTS.map((spot) => [spot.id, spot]));
export const spotsIn = (place: string) => SPOTS.filter((spot) => spot.place === place);
export const trainerSpot = (npcId: string) => {
  const found = TRAINERS[npcId], place = npcId.split(":")[0];
  if (!found) return null;
  const [look, x, y, fromNode] = found, node = NODES.get(place)!;
  return { look, x: (fromNode ? node.x : ox(place)) + x, y: (fromNode ? node.y : oy(place)) + y };
};
export const lookUrl = (look: string) => `/mundo/gente/${look}.png`;
export const leaderUrl = (id: string) => `/mundo/lideres/${id}.png`;
export const badgeUrl = (id: string) => `/mundo/insignias/${id}.png`;

export const INFO: Record<string, { motto?: string; text: string }> = {
  "pallet-town": { motto: "As cores da sua jornada esperam por você!", text: "Vila tranquila no sul de Kanto, terra natal de Red e do Professor Carvalho. Ao sul só há mar, até Cinnabar." },
  "viridian-city": { motto: "O paraíso eternamente verde", text: "Cidade cercada de mata, porta de entrada para a Viridian Forest e para o caminho da Liga. O ginásio passa quase o tempo todo fechado." },
  "pewter-city": { motto: "Uma cidade cinza como a pedra", text: "Fica entre montanhas, e quase tudo é de rocha. É conhecida pelo Museu de Ciências e pelo ginásio de Brock." },
  "cerulean-city": { motto: "Envolta em uma misteriosa aura azul", text: "Cidade de rios e fontes, casa de Misty. A noroeste fica a caverna onde os jogos guardam o Mewtwo." },
  "vermilion-city": { motto: "O porto dos pores do sol", text: "Principal porto de Kanto, onde atraca o S.S. Anne. Lt. Surge, líder do ginásio, é um ex-militar." },
  "lavender-town": { motto: "A nobre cidade roxa", text: "Cidade pequena e silenciosa, famosa pela Torre Pokémon, onde treinadores se despedem dos seus companheiros." },
  "celadon-city": { motto: "A cidade dos sonhos de arco-íris", text: "Uma das maiores cidades de Kanto, com a Loja de Departamentos, o cassino e o ginásio-jardim de Erika." },
  "saffron-city": { motto: "A terra dourada do comércio", text: "Metrópole no centro de Kanto e sede da Silph Co. Quatro portões controlam quem entra." },
  "fuchsia-city": { motto: "Eis o rosa da paixão!", text: "Cidade da Zona Safari e do ginásio de Koga, mestre ninja especializado em venenos." },
  "cinnabar-island": { motto: "A cidade ardente do desejo", text: "Ilha vulcânica ao sul de Pallet, com um laboratório que revive fósseis e uma mansão em ruínas." },
  "indigo-plateau": { motto: "O destino final dos treinadores", text: "Sede da Liga Pokémon, onde a Elite dos Quatro e o Campeão aguardam os vencedores dos oito ginásios." },
  "route-1": { text: "Trilha curta entre Pallet e Viridian. Nos jogos, é onde quase todo mundo encontra o primeiro Pidgey ou Rattata." },
  "route-2": { text: "Liga Viridian a Pewter, cortada ao meio pela Viridian Forest. No lado leste fica a saída da Diglett's Cave." },
  "route-3": { text: "Caminho de morros entre Pewter e o Mt. Moon, cheio de treinadores jovens." },
  "route-4": { text: "Começa aos pés do Mt. Moon e desce até Cerulean. No Centro Pokémon, um homem vende Magikarps a preço de ouro." },
  "route-5": { text: "Desce de Cerulean ao portão norte de Saffron. Tem a Creche Pokémon e uma passagem subterrânea até a Rota 6." },
  "route-6": { text: "Sobe de Vermilion ao portão sul de Saffron. A passagem subterrânea evita a cidade." },
  "route-7": { text: "Trecho curto entre Celadon e Saffron. Um túnel leva até a Rota 8." },
  "route-8": { text: "Liga Saffron a Lavender e reúne motoqueiros e apostadores." },
  "route-9": { text: "Trilha rochosa a leste de Cerulean, com degraus que só se descem." },
  "route-10": { text: "Rota dividida pelo Rock Tunnel. O rio ao lado leva à usina abandonada." },
  "route-11": { text: "Vai de Vermilion para o leste. Perto da cidade fica a entrada da Diglett's Cave." },
  "route-12": { text: "Longo píer ao sul de Lavender, perfeito para pescar. Nos jogos, um Snorlax fecha a passagem." },
  "route-13": { text: "Um labirinto de cercas à beira-mar, preferido dos criadores de aves." },
  "route-14": { text: "Faixa de mata que desce rumo a Fuchsia." },
  "route-15": { text: "Último trecho a leste de Fuchsia, com um mirante no portão." },
  "route-16": { text: "Sai de Celadon e leva à Ciclovia. Nos jogos, outro Snorlax dorme aqui." },
  "route-17": { text: "A Ciclovia: uma ladeira enorme sobre o mar, dominada por gangues de motoqueiros." },
  "route-18": { text: "Fim da Ciclovia, na entrada oeste de Fuchsia." },
  "route-19": { text: "Praia e mar aberto ao sul de Fuchsia, cheia de nadadores." },
  "route-20": { text: "Rota marítima entre Fuchsia e Cinnabar, interrompida pelas Seafoam Islands." },
  "route-21": { text: "Mar calmo entre Pallet e Cinnabar, com pescadores em cada pedra." },
  "route-22": { text: "Vai de Viridian ao portão da Liga. Nos jogos, é onde o rival espera você." },
  "route-23": { text: "O caminho da Liga: guardas conferem as insígnias, uma por uma." },
  "route-24": { text: "Leva à Ponte Pepita, onde cinco treinadores desafiam quem quiser atravessar." },
  "route-25": { text: "Termina em um cabo com vista para o mar, na casa do Bill." },
  "viridian-forest": { text: "Labirinto natural cheio de insetos. Com sorte, aparece um Pikachu." },
  "mt-moon": { text: "Montanha onde caem meteoritos. É lar dos Clefairy e fonte de Pedras da Lua e fósseis." },
  "rock-tunnel": { text: "Caverna natural totalmente escura entre a Rota 10 e Lavender." },
  "power-plant": { text: "Usina abandonada, tomada por Pokémon elétricos. Nos jogos, é o ninho do Zapdos." },
  "digletts-cave": { text: "Túnel cavado por Digletts, da Rota 11 até perto de Pewter." },
  "seafoam-islands": { text: "Duas ilhas ligadas por cavernas geladas. Nos jogos, é o ninho do Articuno." },
  "victory-road": { text: "A última caverna antes da Liga. Só os treinadores mais fortes chegam ao outro lado." },
};
