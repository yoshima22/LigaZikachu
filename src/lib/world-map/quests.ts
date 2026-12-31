// Missões de entrega do modo Mapa: histórias, itens que só existem para elas, quem sabe onde estão e as escolhas.
// Tudo é escrito à mão. As regras ficam em game.ts e as leituras (o que mostrar a cada um) em story.ts.
import type { ItemId } from "./content";

/** Uma pessoa: "local/dono", como em Spot.owner. Não depende da ordem das linhas de cada região. */
export type Who = string;
/** Resposta a quem guarda um item. `cost`: moedas; "ofende": a pessoa se fecha e só aceita pagamento. */
export type Reply = { label: string; reply: string; cost?: number | "ofende" };
export type Find = {
  id: string; name: string; icon: string; text: string;
  place: string; how: "chao" | "loja" | "pessoa";
  price?: number; from?: Who; ask?: string; replies?: Reply[];
  clues: { who: Who; line: string }[]; // quem conta onde está
};
export type Ending = { label: string; reply: string; epilogue: string; coins: number; items: [ItemId, number][] };
export type Quest = {
  id: string; title: string; kind: "Lembrança" | "Homenagem" | "Construção" | "Socorro" | "Festa" | "Mistério";
  giver: Who; story: string; finds: Find[];
  goods?: Partial<Record<ItemId, number>>; // itens comuns, tirados da mochila na entrega
  mats?: Record<string, number>; // materiais por elemento
  after?: [quest: string, ending: number]; // só existe para quem terminou a outra missão deste jeito
  endings: [Ending, Ending];
};

type Clues = [who: Who, line: string][];
const clues = (list: Clues) => list.map(([who, line]) => ({ who, line }));
const chao = (id: string, name: string, icon: string, place: string, text: string, ...list: Clues): Find => ({ id, name, icon, text, place, how: "chao", clues: clues(list) });
const loja = (id: string, name: string, icon: string, place: string, price: number, text: string, ...list: Clues): Find => ({ id, name, icon, text, place, how: "loja", price, clues: clues(list) });
const pessoa = (id: string, name: string, icon: string, from: Who, text: string, ask: string, replies: [string, string, Reply["cost"]?][], ...list: Clues): Find => ({ id, name, icon, text, place: from.split("/")[0], how: "pessoa", from, ask, replies: replies.map(([label, reply, cost]) => ({ label, reply, cost })), clues: clues(list) });
const fim = (label: string, reply: string, epilogue: string, coins: number, ...items: [ItemId, number][]): Ending => ({ label, reply, epilogue, coins, items });

export const QUESTS: Quest[] = [
  // ================= Kanto
  { id: "caixinha", title: "A caixinha da vovó", kind: "Lembrança", giver: "pallet-town/Moradora",
    story: "Minha avó dava corda nesta caixinha de música toda noite. Ela se foi no inverno, e a música parou junto. Se eu tivesse as peças, conseguiria ouvir a canção dela mais uma vez.",
    finds: [
      loja("engrenagem", "Engrenagem dourada", "zk-engrenagem", "viridian-city", 30, "Pequena, brilhante e com um dente torto.", ["viridian-city/Aluna", "Na loja daqui vendem engrenagens douradas. Usei uma na feira de ciências e o vulcão funcionou até demais."]),
      chao("fitaazul", "Fita azul da vovó", "blue-scarf", "viridian-forest", "Tem um nome bordado, quase apagado.", ["viridian-city/Neta", "Uma senhora de Pallet passeava na Viridian Forest com uma fita azul no cabelo. Um dia ela voltou sem a fita."], ["viridian-forest/Guia da floresta", "Fita azul? Vi um Pidgey levando para o ninho. Vasculhe o chão desta floresta."]),
      pessoa("chavecorda", "Chave de corda", "basement-key", "pewter-city/Dono do Nidoran", "Serve em caixinhas de música antigas.", "Esta chavinha? Comprei numa feira e o Nidoran dorme abraçado com ela. Por que eu daria a você?",
        [["Contar a história da vovó", "Puxa… minha avó também cantava. Leve. O Nidoran entende."], ["Oferecer 40 moedas", "Negócio fechado. Compro um travesseiro para ele.", 40], ["Dizer que é só uma chave velha", "Só uma chave velha? Pois agora ela custa caro!", "ofende"]],
        ["pewter-city/Caçador de insetos", "O dono do Nidoran tem uma chavinha de dar corda. Ouço o tilintar toda noite."]),
    ],
    endings: [
      fim("Ouvir com a família dela", "Shhh… é a nossa canção. Obrigada por trazê-la de volta para casa.", "Toda noite, uma janela de Pallet Town toca a mesma canção de ninar.", 120, ["superpocao", 1]),
      fim("Tocar na praça da cidade", "Olhe só, os vizinhos cantam junto! Ela ia adorar essa bagunça.", "Pallet Town aprendeu a canção da vovó. Até o Prof. Carvalho assobia.", 60, ["grandebola", 2], ["lanche", 1]),
    ] },
  { id: "banco", title: "Um banco para dois", kind: "Homenagem", giver: "viridian-city/Senhor do café",
    story: "Tomei café com o mesmo amigo por quarenta anos, neste mesmo lugar. Ele partiu, e eu continuo pedindo dois cafés. Queria um banco aqui, com o nome dele.",
    finds: [
      chao("tabua", "Tábua de carvalho", "zk-tabua", "route-22", "Lisa, cheirosa e pesada.", ["route-22/Lenhador da rota", "Um carvalho caiu nesta rota com a tempestade. Vasculhe o chão: ainda há tábua boa."]),
      loja("plaquinha", "Plaquinha de bronze", "relic-copper", "pewter-city", 40, "Em branco, à espera de um nome.", ["pewter-city/Veterano", "Placa de bronze se compra aqui em Pewter mesmo, na loja. Fizeram a minha quando me aposentei."]),
      pessoa("sementes", "Sementes de margarida", "miracle-seed", "route-2/Moradora", "Para crescer em volta do banco.", "Guardo estas sementes desde que meu marido viajou. São para quem sabe esperar. Você sabe?",
        [["“Sei. São para um banco de dois amigos.”", "Então elas já acharam o jardim certo. Leve."], ["Comprar por 35 moedas", "Está bem. Mas regue todo dia, ouviu?", 35], ["“Esperar é perda de tempo.”", "Pois então espere sentado. Sem sementes.", "ofende"]],
        ["viridian-city/Garoto", "A moradora da Rota 2 tem sementes de margarida guardadas. Ela me deu bronca por correr no canteiro."]),
    ],
    endings: [
      fim("Gravar: “Ao melhor amigo do café”", "É isso. Simples, como ele. Sente-se, o segundo café hoje é seu.", "O banco de Viridian tem o nome de um amigo e sempre duas xícaras.", 110, ["marmita", 1]),
      fim("Gravar: “Sente-se, há lugar”", "Ha! Ele diria exatamente isso a qualquer desconhecido. Assim ninguém toma café sozinho.", "Quem chega sozinho a Viridian se senta no banco e sai de lá com um amigo.", 80, ["grandebola", 2], ["pocao", 2]),
    ] },
  { id: "museu", title: "O teto do museu", kind: "Construção", giver: "pewter-city/Pesquisador",
    story: "Vamos abrir a Sala do Espaço, com um teto que imita o céu! Só faltam o céu, o teto e o dinheiro. O dinheiro eu arranjo. E os materiais, você consegue?",
    finds: [
      chao("pedralua", "Fragmento lunar", "moon-stone", "mt-moon", "Brilha mais quando a lua aparece.", ["mt-moon/Guia da caverna", "Pedaços da lua caem por aqui. Vasculhe o Mt. Moon e não acorde os Clefairys."]),
      loja("vidro", "Vidro estrelado", "prism-scale", "cerulean-city", 60, "Cada bolha parece uma estrela.", ["cerulean-city/Vendedor", "Vidro estrelado? O Mercado daqui recebeu uma caixa. Ninguém sabe para que serve."]),
      pessoa("quadroferro", "Armação de ferro", "protector", "cerulean-city/Ciclista frustrado", "Era para ser uma bicicleta.", "Tentei construir minha própria bicicleta. Só saiu esta armação. Quer rir de mim também?",
        [["“Ela vai sustentar um céu inteiro.”", "Um céu? O meu fracasso vai segurar estrelas? Leve, leve logo antes que eu chore!"], ["Pagar 50 moedas", "Cinquenta. Só faltam novecentos e noventa e nove mil para a bicicleta.", 50], ["Rir um pouquinho", "Eu sabia! Todo mundo ri!", "ofende"]],
        ["cerulean-city/Fã da Misty", "O ciclista daqui tem uma armação de ferro enorme encostada no muro. Já tropecei nela três vezes."]),
    ],
    endings: [
      fim("Expor o fragmento lunar", "Vai ficar no centro da sala, com luz só para ele! Espero que ninguém tente levar…", "O Fragmento Lunar virou a estrela do museu de Pewter. Há filas, e olhares demais.", 200, ["grandebola", 2]),
      fim("Devolver o fragmento aos Clefairys", "Tem razão. Um céu de vidro basta, e a lua continua sendo de quem dança para ela.", "O teto do museu brilha sozinho, e o fragmento voltou para o Mt. Moon.", 140, ["orvalho", 1]),
    ] },
  { id: "ladroes", title: "Passos no museu", kind: "Mistério", giver: "pewter-city/Morador", after: ["museu", 0],
    story: "Desde que a pedra da lua foi exposta, ouço passos no museu de madrugada. O pesquisador diz que é o vento. Vento não usa bota. Ajude-me a provar!",
    finds: [
      chao("luva", "Luva preta com um R", "zk-luva", "route-3", "Cheira a encrenca barata.", ["route-3/Vendedor de mapas", "Dois sujeitos de preto correram por esta rota e um deles deixou cair uma luva. Está por aí, no mato."]),
      pessoa("apitoguarda", "Apito da polícia", "metronome", "cerulean-city/Guarda", "Dá para ouvir de outra cidade.", "Um apito da polícia não é brinquedo. Para que você quer?",
        [["Contar sobre os passos no museu", "A mesma quadrilha da casa assaltada! Leve o apito e sopre com vontade."], ["Pagar 60 moedas de “taxa”", "Isto aqui é uma doação para o baile da polícia, entendido?", 60], ["“Para assustar os Pidgeys.”", "Circulando! Circulando!", "ofende"]],
        ["cerulean-city/Vítima da Equipe Rocket", "O guarda aqui da frente empresta o apito para quem tem um bom motivo. Eu tenho, mas perdi a voz."]),
    ],
    endings: [
      fim("Entregar tudo à polícia", "Prenderam os dois! Um deles pediu para ver a sala antes de ir. Deixaram.", "Os ladrões do museu foram presos sem uma vidraça quebrada.", 220, ["reviver", 1]),
      fim("Armar uma cilada com o apito", "Apitei tão alto que eles largaram até as botas! Esta cidade nunca riu tanto.", "Há duas botas da Equipe Rocket em exposição no museu de Pewter.", 150, ["ultrabola", 2]),
    ] },
  { id: "dancalua", title: "A dança da lua", kind: "Festa", giver: "route-4/Alpinista", after: ["museu", 1],
    story: "Foi você que devolveu a pedra? Eles voltaram a dançar! Na próxima lua cheia quero deixar uma surpresa para os Clefairys, como agradecimento de todos nós.",
    finds: [
      loja("sinoprata", "Sininhos de prata", "soothe-bell", "cerulean-city", 50, "Tocam sozinhos quando ninguém olha.", ["cerulean-city/Dona da casa", "Os sininhos de prata do Mercado daqui são lindos. Meu marido já trocou os meus duas vezes."]),
      chao("flornoite", "Flor da noite", "luminous-moss", "route-24", "Só abre no escuro.", ["route-24/Fã da ponte", "Depois da ponte cresce uma flor que só abre à noite. Vasculhe por aqui com calma."]),
    ],
    mats: { fairy: 1 },
    endings: [
      fim("Dançar com eles", "Você dança muito mal. Eles adoraram!", "Nas noites de lua cheia, os Clefairys do Mt. Moon imitam os seus passos.", 120, ["mel", 2]),
      fim("Assistir em silêncio", "Está vendo? Um deles acenou para nós. Nunca vou esquecer.", "Você é uma das poucas pessoas que já viu a dança da lua até o fim.", 180, ["orvalho", 1]),
    ] },
  { id: "montanhista", title: "Pé torcido, bom humor", kind: "Socorro", giver: "rock-tunnel/Montanhista ferido",
    story: "Ei, luz! Que saudade. Meu pé virou para o lado errado e uma bota resolveu continuar a viagem sozinha. Com remédio e corda, eu saio daqui andando. Quase.",
    finds: [chao("bota", "Bota perdida", "zk-bota", "route-10", "Tamanho 44, com um Zubat morando dentro.", ["route-9/Carteiro aposentado", "Vi uma bota rolando morro abaixo até a Rota 10. Sem ninguém dentro, felizmente."])],
    goods: { superpocao: 2, corda: 1 },
    endings: [
      fim("Descer a montanha com ele", "Apoie aqui… isso. Sabe que esta é a melhor conversa que tive em semanas?", "O montanhista anda de novo e conta a todos quem o tirou do escuro.", 180, ["revivermax", 1]),
      fim("Deixar tudo e seguir viagem", "Já ajudou demais! Pegue meu lanche, eu ia dividir com o Zubat.", "O montanhista saiu do túnel sozinho, assobiando.", 120, ["marmita", 2]),
    ] },
  { id: "predio", title: "O sonho do Machop", kind: "Construção", giver: "vermilion-city/Dono do terreno",
    story: "Meu Machop pisa esta terra há anos, esperando o prédio que eu prometi. Estou velho e ele não desiste. Desta vez vamos levantar a parede, nem que seja uma só.",
    finds: [
      loja("prumo", "Fio de prumo", "iron-ball", "vermilion-city", 45, "Para a parede não sair torta.", ["vermilion-city/Marinheiro", "Fio de prumo? Tem na loja aqui de Vermilion. Usei um para ver se o navio estava torto. Estava."]),
      pessoa("planta", "Planta do prédio", "explorer-kit", "vermilion-city/Presidente do clube", "Desenhada num guardanapo.", "A planta do prédio! Ele esqueceu comigo no dia em que contei sobre a minha Rapidash. Quer ouvir a história também?",
        [["Ouvir a história inteira", "…e foi assim que ela aprendeu a relinchar em dó maior. Você é um anjo. Leve a planta!"], ["Pagar 40 moedas para pular a história", "Hmpf. A juventude não sabe o que perde.", 40], ["Bocejar", "BOCEJOU? Na parte da crina?!", "ofende"]],
        ["vermilion-city/Pescador aposentado", "A planta do prédio ficou com o presidente do Fã-Clube. Leve uma cadeira, ele fala muito."]),
    ],
    mats: { ground: 3 },
    endings: [
      fim("Construir uma casa para viajantes", "Uma casa aberta a quem chega de navio! O Machop já escolheu o quarto dele.", "Vermilion ganhou uma pousada. O porteiro é um Machop muito sério.", 200, ["reviver", 1], ["marmita", 1]),
      fim("Construir um ginásio para o Machop", "Olhe a cara dele! Está levantando a porta. Ainda não estava presa, mas tudo bem.", "O Machop abriu a própria academia em Vermilion. A mensalidade é uma fruta.", 260, ["ultrabola", 1]),
    ] },
  { id: "cubone", title: "Uma luz para o Cubone", kind: "Homenagem", giver: "lavender-town/Cuidadora",
    story: "Todo ano, neste dia, ele fica olhando para a torre e não come nada. É saudade da mãe. Eu queria fazer uma homenagem a ela, do jeito que um Cubone entenda.",
    finds: [
      chao("ossinho", "Ossinho polido", "rare-bone", "rock-tunnel", "Liso como pedra de rio.", ["rock-tunnel/Montanhista ferido", "Tateando no escuro achei uns ossinhos polidos. Deixei onde estavam, vasculhe por aqui."]),
      loja("velabranca", "Vela branca", "zk-vela", "celadon-city", 40, "Queima a noite inteira.", ["celadon-city/Hóspede", "A loja grande daqui vende velas brancas. Comprei dez, falta luz no hotel e sobra irmão."]),
      pessoa("cantiga", "Partitura da cantiga", "grass-mail", "lavender-town/Sr. Fuji", "Uma canção de ninar de poucas notas.", "Conheço a cantiga que as Marowaks cantam. Mas é uma canção de quem perdeu. Por que você quer aprendê-la?",
        [["“Para ele não se sentir sozinho.”", "Então ela já é sua. Cante baixinho, sem pressa."], ["Doar 60 moedas ao abrigo", "Os pequenos agradecem. E eu também. Tome a partitura.", 60], ["“Para vender discos.”", "Esta canção não é para isso. Pense mais um pouco.", "ofende"]],
        ["lavender-town/Menina", "O Sr. Fuji sabe a música que as Marowaks cantavam. Eu ouvi pela janela. Não fui só eu que ouvi."]),
    ],
    endings: [
      fim("Subir a torre com o Cubone", "Ele acendeu a vela sozinho. E depois… comeu o jantar todo. Obrigada.", "Na torre de Lavender há uma vela que um Cubone acende todo ano.", 180, ["revivermax", 1]),
      fim("Fazer um cantinho no quintal", "Agora ela está perto. Ele dormiu ali do lado, abraçado no ossinho.", "O quintal da casa do Cubone tem uma luz pequena que nunca se apaga.", 130, ["hiperpocao", 2], ["mel", 1]),
    ] },
  { id: "dentadura", title: "O sorriso do diretor", kind: "Socorro", giver: "fuchsia-city/Diretor do Safari",
    story: "Hif fuff… minha henhahura! Hem hela, hinguém me hehende! (Pelo desenho que ele mostra, é uma dentadura. De ouro. E partida.)",
    finds: [
      pessoa("dentadura", "Dentadura de ouro", "gold-teeth", "fuchsia-city/Guarda-parque", "Brilhante, cara e um pouco mordida.", "Achei a dentadura no comedouro dos Tauros. Sorri para mim o dia todo, dá medo. Mas é ouro, sabe como é…",
        [["“É o sorriso de um homem bom.”", "Tem razão. Ele me deu meu primeiro emprego. Leve antes que ela morda alguém."], ["Pagar 60 moedas de recompensa", "Agora sim. Compro ração para os Tauros.", 60], ["Ameaçar contar ao diretor", "Contar o quê? Ninguém entende o que ele responde!", "ofende"]],
        ["fuchsia-city/Turista", "O guarda-parque anda com uma coisa dourada no bolso. A coisa sorriu para mim."]),
      loja("cola", "Cola de Muk", "black-sludge", "celadon-city", 40, "Gruda tudo. Tudo mesmo.", ["celadon-city/Cliente", "A cola de Muk da loja de Celadon é imbatível. Sente-se longe daquela cadeira."]),
      chao("espelho", "Espelhinho de bolso", "wide-lens", "route-13", "Com moldura de conchas.", ["route-13/Observadora de pássaros", "Um Fearow deixou cair um espelhinho nesta rota. Vaidoso, coitado. Vasculhe ali embaixo."]),
    ],
    endings: [
      fim("Dizer que ficou perfeito", "Eu sabia! Obrigado! Finalmente posso cantar no chuveiro com dicção!", "O diretor do Safari sorri em todas as fotos da reserva.", 280, ["ultrabola", 2]),
      fim("Contar que a mordida ficou torta", "Torta? Ha! Um amigo sincero vale mais do que ouro. E olhe que esta é de ouro!", "O diretor adotou o sorriso torto. Virou moda em Fuchsia.", 200, ["restauradora", 1], ["mel", 1]),
    ] },
  { id: "carta", title: "A carta que o vento levou", kind: "Socorro", giver: "vermilion-city/Dono do Pidgey",
    story: "Meu Pidgey voltou sem a carta e sem coragem de me olhar. Era um pedido de desculpas ao meu melhor amigo, em Saffron. Levei cinco anos para escrever aquilo.",
    finds: [
      chao("cartamolhada", "Carta molhada", "bubble-mail", "route-6", "A tinta borrou, menos a palavra “desculpe”.", ["route-6/Vigia do campo", "Tudo que cai do céu de Vermilion para nesta rota. Vi um envelope no mato, vasculhe."]),
      loja("selo", "Selo do Dragonite carteiro", "bright-powder", "celadon-city", 35, "Garante a entrega em qualquer tempestade.", ["celadon-city/Admirador", "A loja de Celadon tem o selo do Dragonite carteiro. Colei um na minha carta para a Erika. Sem resposta."]),
      pessoa("respostaamigo", "Bilhete do amigo", "bloom-mail", "saffron-city/Amigo de Vermilion", "Dobrado e desdobrado muitas vezes.", "Carta dele? Depois de cinco anos? Eu… também tinha escrito um bilhete. Nunca mandei. O que você acha que eu devo fazer?",
        [["“Mande. Ele também demorou.”", "Cinco anos por causa de um guarda-chuva emprestado. Que bobagem. Leve o bilhete!"], ["Oferecer 50 moedas para levar", "Não é questão de dinheiro… mas está bem, isso eu entendo como pressa.", 50], ["“Esqueça isso.”", "É… talvez seja melhor mesmo.", "ofende"]],
        ["saffron-city/Garoto", "O amigo do Pidgey escreve bilhetes e guarda na gaveta. Contei onze."]),
    ],
    endings: [
      fim("Entregar as cartas fechadas", "Você não leu nada, não é? Dá para ver na sua cara. Obrigado pelo respeito.", "Dois amigos voltaram a se escrever. O Pidgey pediu aumento.", 260, ["ultrabola", 2]),
      fim("Marcar um encontro dos dois no porto", "Ele veio no trem da manhã! Com o guarda-chuva. O MEU guarda-chuva!", "Em Vermilion, dois amigos dividem um guarda-chuva mesmo em dia de sol.", 180, ["restauradora", 1], ["marmita", 1]),
    ] },
  { id: "diarios", title: "As páginas que faltam", kind: "Mistério", giver: "cinnabar-island/Pesquisador",
    story: "Os diários da mansão param no meio de uma frase: “Hoje ele abriu os olhos e…”. O vento espalhou o resto pelo mar. Alguém precisa saber como a história termina.",
    finds: [
      chao("paginaqueimada", "Página queimada", "flame-mail", "seafoam-islands", "As bordas ainda cheiram a fumaça.", ["seafoam-islands/Mergulhadora", "Tem papel preso no gelo das Seafoam. Quem escreve com tanta força quer ser lido. Vasculhe por aqui."]),
      chao("paginamolhada", "Página molhada", "air-mail", "route-20", "Secou ao sol e ficou ondulada.", ["route-20/Nadador cansado", "Uma folha grudou na minha testa no meio da Rota 20. Joguei de volta. Deve estar boiando."]),
      pessoa("fotografia", "Fotografia antiga", "zk-foto", "fuchsia-city/Avô do Bill", "Três cientistas, um tubo de vidro e uma sombra.", "Meu neto me deu esta foto e pediu para não mostrar a ninguém. Você é alguém ou ninguém?",
        [["“Quero entender, não vender.”", "Boa resposta. A curiosidade honesta merece luz. Leve."], ["Trocar por 80 moedas", "Com isso compro as meias que faltam na coleção dele.", 80], ["“Ninguém!”", "Ninguém não ganha foto. Ha! Peguei você.", "ofende"]],
        ["cinnabar-island/Moradora", "O avô do Bill, em Fuchsia, tem uma foto da mansão antes do incêndio. O neto coleciona tudo."]),
    ],
    endings: [
      fim("Publicar os diários", "O mundo precisa saber o que se fez aqui, para nunca mais fazer. Vou assinar com o seu nome também.", "Os diários de Cinnabar foram publicados. A última página diz: “…e teve medo de nós.”", 350, ["pocaomax", 1]),
      fim("Queimar as páginas", "Talvez algumas criaturas mereçam ser esquecidas por quem as feriu. Que ele viva em paz.", "Só três pessoas conhecem o fim dos diários. Você é uma delas.", 220, ["revivermax", 1], ["ultrabola", 2]),
    ] },

  // ================= Johto
  { id: "ovo", title: "O ninho do ovo", kind: "Socorro", giver: "route-30/Sr. Pokémon",
    story: "Este ovo tremeu ontem! E hoje está gelado. Não sei chocar ovo, só colecionar. Ajude-me a montar um ninho de verdade antes que eu mesmo sente em cima.",
    finds: [
      chao("la", "Lã de Mareep", "silk-scarf", "route-46", "Dá um choquinho carinhoso.", ["route-46/Pastora de Mareeps", "Minhas Mareeps soltam lã pela Rota 46 inteira. Vasculhe e leve à vontade, mas use luva."]),
      loja("cesta", "Cesta de vime", "zk-cesta", "cherrygrove-city", 30, "Trançada à mão.", ["cherrygrove-city/Guia da cidade", "Primeira parada: a loja! Cestas de vime, trinta moedas. Segunda parada: a loja de novo, esqueci o troco."]),
      chao("pedraquente", "Pedra morna", "heat-rock", "dark-cave", "Nunca esfria por completo.", ["dark-cave/Explorador sem pilha", "Sento numa pedra morna para dormir. Há outras iguais aqui na caverna, vasculhe. Vasculhe. Vasculhe."]),
    ],
    endings: [
      fim("Cuidar do ovo aqui mesmo", "Mexeu! Vou batizar de… de… Ovo Segundo! Fique com um presente.", "O Sr. Pokémon canta para um ovo toda noite. Os vizinhos já reclamaram.", 170, ["mel", 1], ["grandebola", 2]),
      fim("Levar o ovo ao Prof. Elm", "O Elm vai saber o que fazer. Eu vou só… visitar todo dia. Duas vezes.", "O ovo da Rota 30 choca em segurança no laboratório de New Bark.", 220, ["ninhobola", 2]),
    ] },
  { id: "sprout", title: "O pilar que dança", kind: "Construção", giver: "violet-city/Ancião",
    story: "O pilar da torre balança há séculos e nunca caiu. Mas ontem ele estalou. Dizem que nasceu de um Bellsprout de trinta metros. Vamos cuidar dele com o mesmo respeito.",
    finds: [
      chao("viga", "Viga de madeira clara", "zk-tabua", "route-31", "Dobra sem quebrar.", ["route-31/Homem sonolento", "Zzz… madeira clara… caiu uma na Rota 31… dormi em cima dela… zzz."]),
      loja("cordasino", "Corda de sino", "destiny-knot", "violet-city", 40, "Trançada com sete fios.", ["violet-city/Professor Earl", "Corda de sino! Na loja! Gire, compre, gire! Usamos uma na escola e ninguém mais chegou atrasado."]),
    ],
    mats: { grass: 2 },
    endings: [
      fim("Consertar como era antes", "Ouça… ele voltou a balançar no mesmo compasso. A torre agradece.", "O pilar da Torre Sprout balança como há quinhentos anos.", 180, ["orvalho", 1]),
      fim("Reforçar com um segredo novo", "Escondemos uma mola lá dentro. Os jovens monges juram que é milagre. Não conte!", "O pilar da Torre Sprout agora balança um pouquinho mais. Só três pessoas sabem por quê.", 220, ["superpocao", 2]),
    ] },
  { id: "slowpoke", title: "Uma festa para a chuva", kind: "Homenagem", giver: "azalea-town/Ancião",
    story: "Há quatrocentos anos, um Slowpoke bocejou e a chuva salvou esta cidade. Ninguém faz mais a festa da chuva. Os Slowpokes esperam sentados. Bem, eles fazem tudo sentados.",
    finds: [
      chao("seixo", "Seixo do poço", "oval-stone", "slowpoke-well", "Tem a forma de um bocejo.", ["slowpoke-well/Ex-recruta", "Quando eu era da Rocket, tropecei em mil seixos neste poço. Pode vasculhar, agora eu ajudo. Um pouco."]),
      pessoa("tigela", "Tigela de barro antiga", "relic-vase", "ruins-of-alph/Curioso", "Com desenhos que parecem letras.", "Achei esta tigela enquanto ouvia o rádio. Os desenhos mudam quando ninguém olha. Quer mesmo levar uma coisa dessas?",
        [["“É para a festa da chuva.”", "Festa da chuva! Então os desenhos eram gotas! Leve, leve!"], ["Pagar 45 moedas", "Feito. Agora durmo em paz.", 45], ["“Parece um penico.”", "É um ARTEFATO!", "ofende"]],
        ["ruins-of-alph/Pesquisador", "Aquele curioso lá fora achou uma tigela legítima e come cereal nela. Meu coração dói."]),
      chao("sinochuva", "Sino da chuva", "clear-bell", "union-cave", "Soa como gota em água parada.", ["union-cave/Mineiro calado", "Hum. Sino. Aqui dentro. No chão. Hum."]),
    ],
    endings: [
      fim("Convidar a cidade inteira", "Olhe a praça cheia! E… sentiu? Uma gota! Eles bocejaram juntos!", "Azalea voltou a festejar a chuva, e a chuva voltou a comparecer.", 230, ["redebola", 2]),
      fim("Fazer a festa só com os Slowpokes", "Só eles, você e eu. Ficamos em silêncio por três horas. Foi a melhor festa da minha vida.", "Os Slowpokes de Azalea guardam um lugar para você. Vão lembrar disso daqui a uns dias.", 160, ["mergulhobola", 2], ["lanche", 2]),
    ] },
  { id: "farfetchd", title: "Penas e fumaça", kind: "Socorro", giver: "ilex-forest/Aprendiz do carvoeiro",
    story: "O Farfetch'd do mestre fugiu com o talo de alho dele, e depois sem o talo! Sem ele eu não corto lenha, e sem lenha não há carvão, e sem carvão não há mais aprendiz!",
    finds: [
      chao("talo", "Talo de alho-poró", "stick", "route-34", "Já bem mordido na ponta.", ["route-34/Dona da creche", "Um Farfetch'd passou voando pela Rota 34 e deixou cair o almoço. Vasculhe, eu só achei as folhas."]),
      pessoa("apitocarvao", "Apito de bambu", "metronome", "azalea-town/Carvoeiro", "O som que o Farfetch'd reconhece.", "Este apito chama o Farfetch'd. Por que você está pedindo? O meu aprendiz perdeu o bicho de novo, é isso?",
        [["Contar a verdade", "Eu sabia. Mas gostei de quem não mente. Leve, e diga ao garoto que o jantar está na mesa."], ["Comprar por 40 moedas", "Vendido. E fingimos que não perguntei nada.", 40], ["“Que Farfetch'd?”", "Aquele que está em cima da sua cabeça na mentira.", "ofende"]],
        ["azalea-town/Garoto", "O carvoeiro tem um apito de bambu que chama o Farfetch'd. Meu irmão assopra igual e só vem Zubat."]),
    ],
    goods: { lanche: 2 },
    endings: [
      fim("Voltar com ele até o mestre", "O mestre riu! Eu nunca tinha visto os dentes dele. Obrigado por vir junto.", "O aprendiz de Azalea ganhou um machado novo e um voto de confiança.", 190, ["curaqueimadura", 2], ["grandebola", 2]),
      fim("Ajudar a treinar o Farfetch'd", "Agora ele vem quando eu apito! Vem devagar e de cara feia, mas vem!", "O Farfetch'd da Ilex Forest obedece ao aprendiz. Em geral.", 150, ["ninhobola", 2], ["mel", 1]),
    ] },
  { id: "buque", title: "Flores sem nome", kind: "Festa", giver: "goldenrod-city/Florista",
    story: "A Whitney sorri para todo mundo e chora escondida atrás do ginásio. Eu vejo pela janela. Quero mandar o buquê mais bonito de Johto, mas tenho vergonha de assinar.",
    finds: [
      chao("florparque", "Girassol do parque", "sun-stone", "national-park", "Vira para quem está sorrindo.", ["national-park/Juíza do concurso", "Dez pontos para o girassol do parque! Cresce solto por aqui, pode vasculhar entre os canteiros."]),
      loja("cetim", "Laço de cetim", "red-scarf", "goldenrod-city", 45, "Vermelho-coragem.", ["goldenrod-city/Cabeleireiro", "Cetim? Na loja de departamentos, querido. Amarrei um no Snorlax e ele virou outro."]),
      pessoa("poema", "Poema escrito no ar", "letter", "goldenrod-city/Locutora", "Quatro versos e uma piada no meio.", "Um poema ao vivo? Eu escrevo! Mas preciso saber: que tipo de poema?",
        [["“Um que faça rir quem está triste.”", "Ah, os difíceis! São os meus preferidos. Pronto: rima até “Miltank”."], ["Pagar 50 moedas pelo anúncio", "E agora, uma palavra do nosso patrocinador… você!", 50], ["“Qualquer um serve.”", "Qualquer um?! Estamos NO AR e você me diz isso?", "ofende"]],
        ["goldenrod-city/Garoto", "A locutora da Torre de Rádio inventa poemas na hora. O do meu pai rimava “careca” com “caneca”."]),
    ],
    endings: [
      fim("Convencer a florista a assinar", "Ela veio aqui! Com o buquê no braço! Vamos tomar um leite batido na quinta. Ai, minhas pétalas.", "A florista e a Whitney são inseparáveis às quintas-feiras.", 240, ["leite", 2]),
      fim("Entregar sem dizer de quem é", "Ela está lendo o cartão em voz alta para o ginásio inteiro… e sorrindo de verdade. Isso basta.", "A Whitney guarda um poema anônimo dentro do armário do ginásio.", 180, ["ultrabola", 1], ["mel", 1]),
    ] },
  { id: "torre", title: "As cinzas da torre", kind: "Homenagem", giver: "ecruteak-city/Monge",
    story: "Três Pokémon sem nome morreram no incêndio da torre. Dizem que o grande pássaro os trouxe de volta, e eles nunca mais pararam de correr. Quero acender uma luz para o que foram antes.",
    finds: [
      chao("cinzaclara", "Cinza clara", "silver-powder", "burned-tower", "Leve como um suspiro.", ["burned-tower/Vigia das cinzas", "Debaixo da cinza escura há a cinza clara, a mais antiga. Vasculhe com cuidado e peça licença."]),
      loja("lanternapapel", "Lanterna de papel", "zk-lanterna", "ecruteak-city", 60, "Pintada à mão, com três sombras.", ["ecruteak-city/Ouvinte", "Quando eu era moça, enchíamos a rua de lanternas de papel. A loja daqui ainda vende, ninguém mais acende."]),
      chao("penacolorida", "Pena de muitas cores", "rainbow-wing", "route-37", "Muda de cor conforme a luz.", ["route-37/Dançarina viajante", "Ensaiando na Rota 37, vi uma pena mudar de cor no chão. Não toquei. Talvez espere por você."]),
    ],
    endings: [
      fim("Acender a luz com a cidade", "Que todos saibam. Olhe, até as dançarinas vieram! Fale com elas, querem lhe pedir uma coisa.", "Ecruteak voltou a encher as ruas de lanternas de papel.", 240, ["hiperpocao", 2]),
      fim("Guardar o segredo da pena", "Só nós dois, então. Há um senhor que olha para o mar… talvez ele deva ver esta pena.", "Uma pena colorida descansa num lugar que só você e o monge conhecem.", 200, ["revivermax", 1]),
    ] },
  { id: "sextadanca", title: "A sexta dança", kind: "Festa", giver: "ecruteak-city/Dançarina", after: ["torre", 0],
    story: "Somos cinco irmãs e cinco danças. Mas nossa mestra falava de uma sexta, que dançou só uma vez, na noite do incêndio. Queremos trazê-la de volta para as lanternas.",
    finds: [
      pessoa("leque", "Leque da mestra", "pretty-wing", "goldenrod-city/Mãe do Bill", "Pintado com oito caudas.", "Este leque foi presente da mestra de dança de Ecruteak, quando eu era criança. Ela dizia que ele ia voltar sozinho um dia. Você veio sozinho?",
        [["“Vim. Mas cinco irmãs me esperam.”", "Então chegou o dia. Cuide bem dele, e dela."], ["Oferecer 60 moedas", "Vou aceitar só para o Bill pagar a conta do teletransporte.", 60], ["“O leque é velho, nem vai fazer falta.”", "Velha é a sua avó, e aposto que ela é ótima!", "ofende"]],
        ["goldenrod-city/Viajante", "A mãe do Bill tem um leque de dança pintado. Abana o neto pelo telefone com ele."]),
      chao("guizo", "Guizo de tornozelo", "shell-bell", "route-38", "Marca o passo de quem dança.", ["route-38/Ordenhadora", "Uma Miltank minha apareceu de guizo na pata. Tinha outro caído aqui na Rota 38, vasculhe."]),
    ],
    goods: { leite: 1 },
    endings: [
      fim("Pedir que ensinem às crianças", "Uma dança que se guarda, morre. Vamos ensinar! Primeira aula: não pisar no Eevee.", "As crianças de Ecruteak conhecem a sexta dança. Os Eevees também.", 260, ["orvalho", 2]),
      fim("Guardar a dança para uma noite por ano", "Uma vez por ano, à luz das lanternas. E há sempre uma cadeira com o seu nome.", "Uma vez por ano, a sexta dança acontece em Ecruteak, e guardam o seu lugar.", 320, ["cinza", 1]),
    ] },
  { id: "passaro", title: "O pássaro do mar", kind: "Mistério", giver: "ecruteak-city/Senhor", after: ["torre", 1],
    story: "O monge me mostrou a pena. São dois pássaros, sabe? Um das cores e outro do mar. Vi o segundo quando era menino e ninguém acreditou. Ajude um velho a provar que não sonhou.",
    finds: [
      chao("conchacantora", "Concha cantora", "shoal-shell", "whirl-islands", "Guarda uma voz grave lá dentro.", ["whirl-islands/Caçador de lendas", "As conchas destas ilhas repetem um canto que não é do mar. Vasculhe e encoste no ouvido."]),
      chao("penaprateada", "Pena prateada", "silver-wing", "route-41", "Fria e brilhante.", ["route-41/Nadador dos redemoinhos", "Um dos redemoinhos da Rota 41 cuspiu uma pena de prata. Quase fui junto para ver de onde vinha."]),
      pessoa("caderno", "Caderno do Eusine", "red-card", "cianwood-city/Eusine", "Metade é pesquisa, metade é poesia.", "Meu caderno de dez anos de perseguição! Tem o Suicune, tem o pássaro, tem tudo. Por que eu confiaria em você?",
        [["“Porque você também não sonhou.”", "…Leve. Leve e devolva com uma página a mais."], ["Pagar 70 moedas pelas cópias", "Cópias autenticadas! Com brisa e tudo.", 70], ["“O Suicune nem gosta de você.”", "Isso é MENTIRA! Ele olhou para mim! Duas vezes!", "ofende"]],
        ["cianwood-city/Fã do Chuck", "O Eusine escreve naquele caderno até molhado. Já escreveu “brisa” quarenta vezes."]),
    ],
    endings: [
      fim("Contar a história para todo mundo", "Agora me param na rua para perguntar! E eu respondo, ah, como respondo!", "O senhor de Ecruteak virou o contador de histórias da cidade.", 280, ["mergulhobola", 3]),
      fim("Deixar que seja só dele", "Basta que uma pessoa acredite. Obrigado por ter sido essa pessoa.", "Um velho de Ecruteak dorme tranquilo com uma concha ao lado da cama.", 220, ["restauradora", 1], ["ultrabola", 1]),
    ] },
  { id: "amphy", title: "A luz do farol", kind: "Socorro", giver: "olivine-city/Faroleiro",
    story: "A Amphy está com febre, e a luz do farol pisca feito vela. A Jasmine não sai do lado dela. Há navios lá fora contando com aquela luz. Eu também.",
    finds: [
      loja("frasco", "Frasco da farmácia", "secret-potion", "cianwood-city", 80, "Remédio de quinhentos anos. O gosto também.", ["olivine-city/Marujo", "Remédio forte é o da farmácia de Cianwood, do outro lado do mar. Cura até enjoo de capitão."]),
      chao("lente", "Lente de vidro do mar", "wise-glasses", "route-40", "Polida por cem anos de ondas.", ["olivine-city/Pescador", "Na Rota 40 a maré traz vidro liso como lente. O farol velho usava desses. Vasculhe a areia."]),
    ],
    mats: { electric: 2 },
    endings: [
      fim("Deixar a Jasmine dar o remédio", "Ela disse “obrigada”. A Jasmine! Em voz alta! A Amphy brilhou tanto que acordou Cianwood.", "O farol de Olivine nunca brilhou tanto, e a Jasmine sorri sem perceber.", 260, ["ultrabola", 2]),
      fim("Passar a noite cuidando da luz", "Dormi oito horas pela primeira vez em vinte anos. Aqui, isto é de um capitão que viu a sua luz.", "Uma noite, a luz do farol de Olivine foi você.", 340, ["leite", 1]),
    ] },
  { id: "magikarp", title: "O rei dos Magikarps", kind: "Homenagem", giver: "lake-of-rage/Guru dos Magikarps",
    story: "Havia um Magikarp enorme, o Bigode. Nunca evoluiu, nunca quis. Depois das ondas de rádio, ele sumiu. Quero provar que ele existiu, e que era o maior de todos.",
    finds: [
      chao("escamadourada", "Escama dourada", "heart-scale", "route-43", "Do tamanho de um prato.", ["route-43/Pescador desconfiado", "O rio trouxe uma escama enorme até a Rota 43. Achei que era um prato. Pode vasculhar, o prato é seu."]),
      loja("fitametrica", "Fita métrica ninja", "focus-band", "mahogany-town", 40, "Mede sem ser vista.", ["mahogany-town/Morador antigo", "A loja daqui tem fita métrica ninja. Ninguém viu ninguém comprar, é claro."]),
      pessoa("antena", "Antena quebrada", "magnet", "mahogany-town/Vendedor ambulante", "Ainda chia quando chove.", "Antena? Que antena? Ah, ESTA antena. Peça rara! Doce da fúria de brinde! Quanto vale a sua curiosidade?",
        [["“Ela fez mal aos Magikarps.”", "Eu… não sabia. Leve isso daqui. E um conselho: não coma o doce."], ["Pagar 65 moedas", "Vendido! Sem devolução, sem garantia, sem perguntas!", 65], ["Ameaçar chamar o Lance", "Lance? Que Lance? Nunca vi nenhum Lance! Vá embora!", "ofende"]],
        ["mahogany-town/Moradora", "O vendedor de doces achou uma antena atrás da loja. À noite ela canta sozinha."]),
    ],
    endings: [
      fim("Registrar o tamanho verdadeiro", "Um metro e sessenta e dois. O recorde é dele, honesto como ele. Obrigado, amigo do Bigode.", "O nome do Bigode está gravado na casa do guru. Um metro e sessenta e dois.", 250, ["mergulhobola", 3]),
      fim("Aumentar um pouquinho a história", "Três metros! E usava coroa! Ha! O Bigode ia bater a barbatana de tanto rir.", "Em Johto, contam que um Magikarp de três metros protege o lago. Com coroa.", 200, ["restauradora", 1]),
    ] },
  { id: "dragoes", title: "O altar dos dragões", kind: "Homenagem", giver: "blackthorn-city/Guardião",
    story: "O primeiro dragão da toca chegou ferido, numa nevasca, e o clã o aqueceu por cem noites. O altar dele rachou. Só quem respeita o frio e a pedra pode refazê-lo.",
    finds: [
      chao("geloazul", "Gelo que não derrete", "never-melt-ice", "ice-path", "Azul por dentro.", ["ice-path/Patinadora", "Caí em cima de um gelo que não derrete. Doeu no ego. Está por aqui no Ice Path, vasculhe."]),
      chao("escamaantiga", "Escama antiga", "dragon-scale", "route-45", "Mais dura que ferro.", ["route-45/Alpinista de Blackthorn", "Na descida da Rota 45 aparecem escamas do tempo do primeiro dragão. O chão ajuda a achar, vasculhe."]),
      loja("incensocla", "Incenso do clã", "rock-incense", "ecruteak-city", 70, "Cheira a chuva em pedra quente.", ["blackthorn-city/Vovô dos golpes", "O incenso do clã sempre veio de Ecruteak, da loja mesmo. Eu lembro. Disso eu lembro."]),
    ],
    endings: [
      fim("Refazer o altar dentro da toca", "O clã viu suas mãos trabalharem. Isso vale mais do que sangue. Volte quando quiser.", "Há uma marca sua no altar da Toca do Dragão, ao lado da do Lance.", 300, ["pocaomax", 1], ["ultrabola", 1]),
      fim("Erguer o altar na entrada, para todos", "Os velhos torceram o nariz. As crianças trouxeram flores. Acho que as crianças têm razão.", "Todo viajante que chega a Blackthorn pode agradecer ao primeiro dragão.", 240, ["restauradora", 2]),
    ] },

  // ================= Hoenn
  { id: "mudanca", title: "Caixas pelo caminho", kind: "Lembrança", giver: "littleroot-town/Mãe de Hoenn",
    story: "O caminhão fez uma curva, a porta abriu e metade da nossa vida ficou na estrada. As panelas eu perdoo. Mas o retrato do dia em que meu filho aprendeu a andar, não.",
    finds: [
      chao("caixamudanca", "Caixa “FRÁGIL”", "parcel", "route-101", "Faz barulho de colher.", ["route-101/Menino curioso", "Caiu uma caixa do caminhão aqui na Rota 101! Um Zigzagoon entrou, saiu e entrou de novo."]),
      chao("retrato", "Retrato de família", "zk-foto", "route-103", "Um bebê, um pai cansado e um Vigoroth de babá.", ["route-103/Pescador do riacho", "O riacho trouxe um porta-retrato até a Rota 103. Gente bonita. Deixei secando por aí, vasculhe."]),
      loja("almofada", "Almofada de Azurill", "poke-doll", "oldale-town", 30, "Quica se você soltar.", ["oldale-town/Treinadora caseira", "Quem chega numa casa nova precisa primeiro de uma almofada. A loja daqui tem as de Azurill."]),
    ],
    endings: [
      fim("Ajudar a pendurar o retrato", "Um pouco para a esquerda… aí. Pronto. Agora isto é uma casa.", "Em Littleroot, um retrato está um pouco torto de propósito, para lembrar a estrada.", 180, ["hiperpocao", 1], ["lanche", 1]),
      fim("Tirar um retrato novo com todos", "Digam “Zigzagoon”! Você também, venha, venha! Agora você está na parede da família.", "Você aparece num retrato de família em Littleroot, entre dois Vigoroths.", 130, ["grandebola", 3], ["lanche", 1]),
    ] },
  { id: "devon", title: "A pasta da Devon", kind: "Socorro", giver: "rustboro-city/Funcionário da Devon",
    story: "Um sujeito de bandana levou minha pasta e sumiu na floresta! São os planos de um motor para submarinos. Se cair em mãos erradas… eu perco o vale-refeição. E o mundo corre perigo.",
    finds: [
      chao("pasta", "Pasta de documentos", "devon-parts", "petalburg-woods", "Lacrada. Ou quase.", ["petalburg-woods/Colecionador de folhas", "Achei uma folha retangular com alça. Era uma pasta! Deixei debaixo de uma árvore aqui da floresta."]),
      pessoa("cracha", "Crachá perdido", "card-key", "petalburg-city/Viajante", "A foto não ajudou ninguém.", "Este crachá? Uso para entrar na cantina da Devon. O pudim é maravilhoso. Você não vai acabar com o meu pudim, vai?",
        [["Contar sobre o ladrão", "Um ladrão?! Então isto é sério. Mais sério do que pudim. Leve."], ["Pagar 45 moedas de pudim", "Dá uns nove pudins. Aceito.", 45], ["“Isso é crime.”", "Crime é o preço do pudim fora de lá!", "ofende"]],
        ["rustboro-city/Garoto", "Um viajante de Petalburg almoça na Devon sem trabalhar lá. Vou ser ninja igual a ele."]),
    ],
    goods: { pocao: 2 },
    endings: [
      fim("Devolver a pasta lacrada", "Intacta! Você salvou o projeto, a empresa e o meu almoço!", "O motor da Devon está seguro, e um funcionário almoça em paz.", 230, ["timerbola", 2]),
      fim("Avisar que o lacre foi aberto", "Então eles copiaram tudo. É melhor saber. Vou avisar o Capitão Stern hoje mesmo!", "Graças ao seu aviso, Slateport dobrou a guarda do estaleiro.", 170, ["ultrabola", 1], ["reviver", 1]),
    ] },
  { id: "tunel", title: "Do outro lado da pedra", kind: "Construção", giver: "verdanturf-town/Wanda",
    story: "Meu namorado cava daqui, eu ouço dali. Falta tão pouco! Pararam as máquinas por causa dos Whismurs, então ele cava à mão. Ajude-nos a abrir o último metro.",
    finds: [
      chao("cinzel", "Cinzel do avô", "hard-stone", "rusturf-tunnel", "Abriu a primeira mina de Hoenn.", ["rusturf-tunnel/Namorado da Wanda", "Deixei cair o cinzel do meu avô no escuro do túnel. Vasculhe por aqui, eu continuo batendo com a testa."]),
      loja("luvas", "Luvas de obra", "macho-brace", "mauville-city", 45, "Um número maior, como todas.", ["mauville-city/Quebrador de pedras", "Luva boa? Na loja de Mauville. Aprendi depois do terceiro dedo roxo."]),
      pessoa("bilhete", "Autorização da obra", "contest-pass", "route-116/Operário", "Carimbada, com uma mancha de café.", "Autorização para cavar? A obra parou para não acordar os Whismurs. Você promete o quê, exatamente?",
        [["“Cavar à mão e em silêncio.”", "Sem máquina, sem barulho, por amor. Está autorizado. Snif. É a poeira."], ["Pagar 55 moedas de taxa", "Taxa de silêncio. Emito recibo.", 55], ["“Dinamite resolve.”", "DINAMITE? Psiu! Você quer acordar Hoenn inteira?", "ofende"]],
        ["verdanturf-town/Menina", "O operário da casa de descanso, na Rota 116, carimba tudo. Carimbou até o meu braço."]),
    ],
    endings: [
      fim("Aconselhar um pedido de casamento", "CASAR? Hoje? Com pedra no cabelo? …Sim! Mil vezes sim! Fale com ele, ele vai desmaiar!", "O Rusturf Tunnel se abriu com um pedido de casamento.", 230, ["reviver", 1]),
      fim("Aconselhar uma viagem juntos", "Anos cavando para chegar até mim, e nunca saímos daqui. Tem razão! Vamos ver Hoenn!", "O Rusturf Tunnel se abriu, e dois namorados saíram por ele de mãos dadas.", 230, ["marmita", 1]),
    ] },
  { id: "casamento", title: "Casamento no túnel", kind: "Festa", giver: "rusturf-tunnel/Namorado da Wanda", after: ["tunel", 0],
    story: "Ela disse sim! Eu ouvi pelos dois ouvidos! Vai ser aqui, no meio do túnel, com os Whismurs de convidados. Só não tenho aliança, nem bolo, nem flores, nem terno. O terno eu improviso.",
    finds: [
      chao("alianca", "Aliança de prata", "relic-silver", "route-117", "Gravada: “do outro lado”.", ["route-117/Dono da creche", "Um Volbeat e uma Illumise brincam com um anel aqui na Rota 117. Vasculhe o jardim, eles soltam quando cansam."]),
      pessoa("bolo", "Bolo de três andares", "old-gateau", "slateport-city/Feirante", "O andar do meio é o melhor.", "O último bolo da feira! Encomendaram e ninguém veio buscar. Para quem seria?",
        [["“Para um casamento no túnel.”", "No túnel dos Whismurs? Ai, que lindo! É presente meu, mande um pedaço!"], ["Pagar 70 moedas", "Setenta, e a cereja vai de graça.", 70], ["“Para mim, sozinho.”", "Três andares sozinho? Tenha modos!", "ofende"]],
        ["slateport-city/Visitante", "A feirante tem um bolo de três andares parado na banca. Já passei por ele cinco vezes, por acaso."]),
      pessoa("flores", "Flores para o altar", "gracidea", "route-104/Florista", "Rosas, brancas e uma teimosa.", "Flores para casamento só saem daqui com uma condição: diga o que uma flor precisa para durar.",
        [["“Alguém que volte todo dia.”", "Perfeito. É a mesma regra do casamento. Leve as melhores!"], ["Pagar 50 moedas", "Dinheiro também rega, eu acho.", 50], ["“Plástico.”", "Fora. Da minha. Floricultura.", "ofende"]]),
    ],
    endings: [
      fim("Fazer o brinde aos noivos", "Todos em silêncio… e então os Whismurs aplaudiram! Hoenn inteira ouviu!", "O casamento do Rusturf Tunnel foi ouvido em Mauville. Disseram que foi lindo.", 320, ["revivermax", 1]),
      fim("Tocar a música da festa", "Você toca! Mais ou menos! Dançamos até a pedra cair! Só uma, pequena!", "A valsa do Rusturf Tunnel tem um passo novo, chamado “desvie da pedra”.", 260, ["ultrabola", 3]),
    ] },
  { id: "viagem", title: "Mala para dois", kind: "Festa", giver: "verdanturf-town/Wanda", after: ["tunel", 1],
    story: "Nunca viajamos! Não temos nem mala. Quero ver o mar, uma caverna com desenhos e um lugar onde a gente possa se perder e achar graça. Ajude-nos a começar?",
    finds: [
      loja("mala", "Mala de couro", "zk-mala", "slateport-city", 60, "Já veio com um adesivo de Dewford.", ["slateport-city/Marinheiro", "Mala boa é a que flutua. Na loja daqui tem. Não pergunte como sei que flutua."]),
      chao("postal", "Cartão-postal da Granite", "air-mail", "granite-cave", "Alguém escreveu: “venha ver”.", ["granite-cave/Explorador da Granite", "Um turista deixou cartões-postais caídos na Granite Cave. Ficam ótimos sem flash. Vasculhe."]),
    ],
    goods: { marmita: 1 },
    endings: [
      fim("Desenhar um roteiro para eles", "Dewford, a feira, o museu… e um asterisco: “aqui, percam-se”. Adorei!", "Dois viajantes de Verdanturf mandam um cartão-postal por semana. Para você.", 300, ["mergulhobola", 2]),
      fim("Dizer para irem sem roteiro", "Sem mapa? Ele vai suar frio! …Vamos já, antes que ele pense!", "Ninguém sabe onde estão Wanda e o namorado. Os cartões dizem que estão ótimos.", 240, ["ultrabola", 2], ["lanche", 2]),
    ] },
  { id: "navio", title: "O nome do navio", kind: "Construção", giver: "slateport-city/Capitão Stern",
    story: "O navio está pronto há meses. O que falta é coragem de batizar. Meu irmão navegava no velho navio que afundou na Rota 108. Quero algo dele neste casco antes de pôr na água.",
    finds: [
      chao("sinonavio", "Sino do navio velho", "clear-bell", "abandoned-ship", "Ainda se lê parte do nome.", ["abandoned-ship/Mergulhador do museu", "O sino de bordo se soltou e está por aqui, no navio abandonado. Vasculhe antes que ele afunde mais um palmo."]),
      chao("ancora", "Ancorazinha de latão", "iron-ball", "route-109", "Era de uma pulseira.", ["route-109/Salva-vidas mirim", "Achei uma âncora! Bem pequenininha! Enterrei na praia da Rota 109 para o mar não levar."]),
      loja("tinta", "Tinta para casco", "water-stone", "dewford-town", 50, "Azul de Dewford, à prova de Sharpedo.", ["dewford-town/Moradora", "Aqui todo mundo pinta o barco de azul. A tinta é do pescador comerciante, na casa das redes."]),
    ],
    endings: [
      fim("Dar ao navio o nome do irmão", "“Marcos”. Ele ia reclamar do tamanho das letras. …Lance ao mar!", "O navio Marcos leva gente de Slateport para o mundo e sempre volta.", 280, ["mergulhobola", 2], ["marmita", 1]),
      fim("Batizar de “Até Logo”", "Era o que ele dizia, nunca adeus. Perfeito. Perfeito mesmo.", "O navio Até Logo apita duas vezes quando passa pela Rota 108.", 220, ["timerbola", 2], ["reviver", 1]),
    ] },
  { id: "deserto", title: "Perdida, com orgulho", kind: "Socorro", giver: "route-111/Arqueóloga perdida",
    story: "Não estou perdida. Estou explorando sem direção. Há três dias. Achei a entrada de uma ruína e perdi a bússola, o mapa e o café. Principalmente o café.",
    finds: [
      chao("bussola", "Bússola de areia", "zk-bussola", "desert-ruins", "Aponta sempre para casa.", ["desert-ruins/Caçador de ruínas", "Pisei numa bússola perto daqui. Ela apontou para mim, achei falta de educação. Vasculhe a areia."]),
      pessoa("mapaareia", "Mapa do deserto", "explorer-kit", "route-112/Operador", "Desenhado do alto do teleférico.", "Desenhei o deserto inteiro lá de cima, um risco por viagem. Doze anos de riscos. O que você faria com ele?",
        [["“Traria alguém de volta para casa.”", "Então serviu para alguma coisa. Leve, já sei de cor."], ["Pagar 60 moedas", "Doze anos, sessenta moedas. Cinco por ano. É o que eu ganho mesmo.", 60], ["“Um aviãozinho.”", "Desça do meu teleférico. Imediatamente.", "ofende"]],
        ["route-111/Senhora do descanso", "O operador do teleférico desenha o deserto lá do alto. Pode ir ver. Mas descanse antes, querido."]),
    ],
    goods: { lanche: 2, corda: 1 },
    endings: [
      fim("Guiar a arqueóloga até a saída", "Terra firme! Sombra! Alguém que não é um cacto! Obrigada, obrigada!", "A arqueóloga voltou para casa e deu o seu nome a um vaso.", 260, ["reviver", 1], ["restauradora", 1]),
      fim("Entrar com ela na ruína", "Olhe estas marcas! Um gigante dorme aqui! Vamos sair na ponta dos pés… agora!", "Existe um desenho seu na parede de uma ruína do deserto, ao lado de um gigante.", 340, ["repelentemax", 1]),
    ] },
  { id: "meteorito", title: "O pedaço de céu", kind: "Mistério", giver: "fallarbor-town/Prof. Cozmo",
    story: "Quando eu tinha seis anos, uma estrela caiu no quintal e meu pai disse: “é para você”. Estudei a vida inteira por causa dela. E agora roubaram a pedra. Traga o meu pedaço de céu.",
    finds: [
      chao("meteoro", "Meteorito do Cozmo", "meteorite", "meteor-falls", "Morno, como se tivesse acabado de cair.", ["meteor-falls/Observador de estrelas", "Uns sujeitos de capuz fugiram de um Zubat e largaram uma pedra estranha aqui nas Meteor Falls. Vasculhe."]),
      pessoa("redoma", "Redoma de vidro", "zk-redoma", "route-113/Vidreiro", "Soprada com cinza do vulcão.", "Uma redoma? Faço em dez minutos, se a história for boa. Vidro frio não presta, e história fria também não.",
        [["Contar da estrela no quintal", "Fffuuuu… olhe, saiu com uma bolha em forma de estrela. Não fui eu que fiz isso."], ["Pagar 60 moedas", "Redoma simples, sem história. Vale a mesma coisa. Quase.", 60], ["“É para guardar queijo.”", "Queijo. Na minha arte. Queijo.", "ofende"]],
        ["fallarbor-town/Agricultor", "O vidreiro da Rota 113 faz redomas com a cinza que cai na minha horta. Cobra em histórias."]),
    ],
    mats: { fire: 2 },
    endings: [
      fim("Pôr a pedra no observatório dele", "Está de volta na estante, no lugar da infância. Hoje durmo com a janela aberta.", "O meteorito do Prof. Cozmo está na redoma, ao lado de um desenho de criança.", 290, ["ultrabola", 2]),
      fim("Mostrar a pedra às crianças da cidade", "Um menino perguntou se podia ser dela também. Eu disse: “é para você”. Meu pai ia gostar.", "Em Fallarbor, toda criança já segurou uma estrela.", 220, ["revivermax", 1]),
    ] },
  { id: "ponte", title: "A ponte mais alta", kind: "Construção", giver: "fortree-city/Ancião",
    story: "A primeira ponte de Fortree foi amarrada por dois noivos que moravam em árvores diferentes. Ela está cansada, e nós também. Uma cidade nas árvores depende dos seus nós.",
    finds: [
      chao("cipo", "Cipó trançado", "destiny-knot", "route-119", "Aguenta um Slaking.", ["route-119/Menino do mato alto", "Na Rota 119 tem cipó que segura até um Slaking. Eu testei. Ele não gostou. Vasculhe no mato."]),
      pessoa("pregos", "Pregos invisíveis", "metal-coat", "fortree-city/Homem confuso", "Espetam. Logo, existem.", "Tenho um saco de pregos que ninguém vê. Dizem que está vazio. VOCÊ vê os pregos?",
        [["“Não vejo, mas acredito.”", "Finalmente! Alguém! Pegue tudo! Cuidado, espetam!"], ["Pagar 50 moedas às cegas", "Cinquenta moedas visíveis por pregos invisíveis. Um de nós saiu ganhando.", 50], ["“O saco está vazio.”", "Você e todo mundo! Ai! Viu? Espetou!", "ofende"]],
        ["fortree-city/Amigo da Wingull", "O homem confuso tem um saco vazio que tilinta. Minha Wingull não chega perto."]),
    ],
    mats: { grass: 3 },
    endings: [
      fim("Dar o primeiro nó com o ancião", "Este é o nó dos noivos. Agora você também sabe. Ensine a alguém.", "A ponte mais alta de Fortree tem um nó seu, e ele não solta.", 280, ["orvalho", 1], ["repelentemax", 1]),
      fim("Deixar as crianças darem o nó", "Saiu torto, enorme e cheio de fita. Vai durar cem anos.", "A ponte de Fortree tem um nó torto do qual a cidade inteira se orgulha.", 220, ["ultrabola", 3]),
    ] },
  { id: "pyre", title: "Flores no Mt. Pyre", kind: "Homenagem", giver: "mt-pyre/Viúvo do monte",
    story: "Subo este monte toda semana. Minha esposa treinava Volbeats e dizia que luz pequena também conta. Minhas pernas já não dão conta. Você me ajuda a levar o que ela gostava?",
    finds: [
      pessoa("florbranca", "Flor branca", "white-herb", "route-123/Mestre das Frutas", "Colhida antes do sol.", "Esta flor abre uma vez por ano, e eu a guardo para quem tem motivo. Qual é o seu?",
        [["“Um homem que sobe o monte toda semana.”", "Eu a conheci. Ela me ensinou a plantar. Leve, e diga que o pomar vai bem."], ["Pagar 70 moedas", "Está bem. Mas uma flor não sabe o preço que custou.", 70], ["“Quero enfeitar a mochila.”", "Então enfeite com mato.", "ofende"]],
        ["mt-pyre/Guardiã do monte", "A flor branca que ela amava só cresce no pomar do Mestre das Frutas, na Rota 123."]),
      loja("velamar", "Vela do mar", "zk-vela", "lilycove-city", 50, "Cheira a sal e baunilha.", ["lilycove-city/Senhor da praia", "Minha esposa comprou doze velas do mar na liquidação da loja. Uma ainda pega. Vá lá ver."]),
      chao("lenco", "Lenço bordado", "yellow-scarf", "route-120", "Dois Volbeats e uma data.", ["route-120/Fã de chuva", "Dançando na Rota 120, pisei num lenço bordado. Pendurei num galho, mas a chuva derrubou. Vasculhe."]),
    ],
    endings: [
      fim("Subir com ele até o topo", "Chegamos. Ela diria que você anda depressa demais. E depois lhe daria um doce.", "No alto do Mt. Pyre há uma flor, uma vela e dois lugares para sentar.", 280, ["revivermax", 1], ["pocaomax", 1]),
      fim("Soltar uma luz na água", "Olhe… os Volbeats vieram. Um por um. Ela tinha razão, luz pequena também conta.", "Uma vez por ano, a água em volta do Mt. Pyre se enche de luzes pequenas.", 340, ["cinza", 1]),
    ] },
  { id: "quadro", title: "Tintas de três regiões", kind: "Homenagem", giver: "lilycove-city/Curador",
    story: "Separei uma parede para uma obra que ainda não existe: um retrato de quem cruzou três regiões a pé, de barco e de teimosia. Para pintar uma viagem dessas, o material também precisa viajar.",
    finds: [
      loja("pincel", "Pincel de Smeargle", "zk-pincel", "celadon-city", 60, "Pinta melhor quando você não olha.", ["celadon-city/Dona do prédio", "O pincel de Smeargle da nossa loja é famoso. O do terraço pintou o meu Eevee de verde."]),
      loja("seda", "Tela de seda de Ecruteak", "silk-scarf", "ecruteak-city", 60, "Tecida com o fio dos quimonos.", ["ecruteak-city/Caçador de tesouros", "Tesouro mesmo é a seda da loja daqui. Os pintores vêm de longe buscar."]),
      chao("moldura", "Moldura entalhada", "zk-moldura", "route-121", "Tem folhas de Hoenn nos cantos.", ["route-121/Viajante elegante", "Minha mala caiu na Rota 121 com uma moldura dentro. Pode ficar com ela. A pose eu recuperei."]),
    ],
    endings: [
      fim("Posar com o seu time", "Magnífico! O seu inicial piscou justo na hora. Ficou melhor assim.", "No museu de Lilycove há um retrato seu, com um mascote de olhos fechados.", 400, ["ultrabola", 5], ["revivermax", 1]),
      fim("Pedir um quadro das pessoas que ajudou", "Tantos rostos… vai precisar da parede inteira. Vou chamar de “O Caminho”.", "O quadro “O Caminho” mostra todas as pessoas do seu livro. É o mais visitado de Lilycove.", 600, ["restauradora", 2]),
    ] },
  { id: "corsolas", title: "A cidade que flutua", kind: "Construção", giver: "pacifidlog-town/Ancião do mar",
    story: "Moramos nas costas dos Corsolas, e eles nunca reclamaram. A última tempestade quebrou os galhos de vários. Agora é a nossa vez de segurá-los.",
    finds: [
      chao("salgrosso", "Sal da maré", "shoal-salt", "shoal-cave", "Fecha feridas de coral.", ["shoal-cave/Velho do sal", "O sal desta caverna cura coral. Vasculhe quando a maré deixar. Ela deixa, é só pedir."]),
      chao("boia", "Boia listrada", "zk-boia", "route-131", "Sobreviveu a um naufrágio.", ["route-131/Náufrago tranquilo", "Minha boia está por aí na Rota 131. Leve. Eu aprendi a boiar de costas."]),
      pessoa("rede", "Rede de algas", "zk-rede", "route-132/Nadadora da correnteza", "Macia como lençol.", "Trancei esta rede para dormir na correnteza. Você quer a minha cama? Dê um bom motivo.",
        [["“Os Corsolas de Pacifidlog estão feridos.”", "Por que não disse antes? Leve! Durmo na água mesmo."], ["Pagar 75 moedas", "Setenta e cinco moedas afundam rápido, sabia? Obrigada.", 75], ["“Também quero dormir.”", "Boa noite, então. Sem rede.", "ofende"]],
        ["pacifidlog-town/Pescador", "Uma nadadora da Rota 132 dorme numa rede de algas. Já a pesquei duas vezes, sem querer."]),
    ],
    endings: [
      fim("Mergulhar para tratar os corais", "Sentiu o chão balançar? Foi um “obrigado”. Eles são de poucas palavras.", "Quando você pisa em Pacifidlog, a vila inteira balança de leve.", 380, ["mergulhobola", 3], ["pocaomax", 1]),
      fim("Ensinar as crianças a cuidar deles", "Cada criança adotou um Corsola. Agora há um chamado Zika. Culpa sua.", "Em Pacifidlog, toda criança é responsável por um pedaço do chão.", 300, ["cinza", 1], ["marmita", 1]),
    ] },
  { id: "wally", title: "Recado para o filho", kind: "Lembrança", giver: "petalburg-city/Pai do Wally",
    story: "Meu filho saiu daqui sem fôlego para subir uma ladeira, e agora dizem que está na estrada da Liga. Ele não escreve. Acho que tem medo de que eu me preocupe. Leve uma coisa por mim?",
    finds: [
      loja("cachecol", "Cachecol verde", "green-scarf", "petalburg-city", 30, "Da cor do cabelo dele.", ["petalburg-city/Scott", "Cachecol verde na loja daqui, trinta moedas. Tenho olho para talento e para promoção."]),
      pessoa("recadowally", "Recado do Wally", "flame-mail", "victory-road-hoenn/Wally", "A letra treme só no começo.", "Você veio da parte do meu pai? Ele… está bravo comigo?",
        [["“Está orgulhoso. E com saudade.”", "Então vou escrever agora. Diga que respiro bem. Que respiro muito bem."], ["Dar 50 moedas para o selo", "Haha, aqui não tem correio. Mas aceito como desculpa para escrever.", 50], ["“Muito bravo.”", "Eu sabia… preciso ficar um pouco sozinho.", "ofende"]],
        ["ever-grande-city/Desafiante", "Um garoto de cabelo verde treina na Victory Road daqui. Ele venceu cinco de nós e pediu desculpas a todos."]),
    ],
    endings: [
      fim("Ler o recado em voz alta", "“Pai, hoje subi a ladeira mais alta de Hoenn. Correndo.” …Pode ler de novo?", "Na sala de uma casa em Petalburg, um recado está emoldurado.", 350, ["pocaomax", 2]),
      fim("Convidar o pai para ver a Liga", "Eu? Viajar? …Ele foi com medo e foi. Pegue as minhas chaves, eu vou também!", "Na plateia da Liga de Hoenn, um senhor grita mais alto do que todos.", 280, ["ultrabola", 3], ["revivermax", 1]),
    ] },
];

export const QUEST_BY_ID = new Map(QUESTS.map((quest) => [quest.id, quest]));
export const FINDS = QUESTS.flatMap((quest) => quest.finds.map((find) => Object.assign(find, { quest: quest.id }))); // o mesmo objeto da missão: editar um muda o outro
export const FIND_BY_ID = new Map(FINDS.map((find) => [find.id, find]));
