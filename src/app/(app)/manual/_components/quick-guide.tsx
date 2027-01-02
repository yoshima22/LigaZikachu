"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Lightbulb, X } from "lucide-react";
import { COMBAT_ROLE_VALUES } from "@/lib/combat-roles";
import { PERSONALITY_DESIGN } from "@/lib/personality-design";
import { PVE_CONFIG } from "@/lib/pve-challenge/config";
import { TRAINING_STANCE_KEYS } from "@/lib/training-milestones";
import { STICKER_GIFT_MONTHLY_LIMIT } from "@/lib/update-2026-12-09";

type GuidePage = {
  /** Também é o nome da imagem: public/images/guia/<id>.webp. */
  id: string;
  group: string;
  /** Miniatura do índice. */
  icon: string;
  title: string;
  summary: string;
  points: [icon: string, label: string, text: string][];
  tip: string;
  href?: string;
  /** Seção do manual completo com os detalhes. */
  section?: string;
};

/** Arte de item/modo já usada no jogo, em public/images/guia/icones. */
const art = (name: string) => `/images/guia/icones/${name}.webp`;
/** Sprite do mascote sem a borda transparente, para não ficar miúdo. */
const mon = (pokemonId: number) => art(`mon-${pokemonId}`);

const PAGES: GuidePage[] = [
  {
    id: "bem-vindo", group: "Começo", icon: art("pokebola"), title: "Bem-vindo à Liga!",
    summary: "Você cuida de mascotes, monta equipes e disputa prêmios. As lutas são automáticas: o que decide é a preparação.",
    points: [
      [art("ovo-comum"), "Choque ovos", "Cada ovo vira um mascote novo. Quanto mais mascotes, mais expedições e modos você consegue jogar."],
      [art("mochila"), "Treine", "Mascotes ganham EXP em expedições, lutas e quando você cuida deles. Subir de nível aumenta vida, ataque e defesa."],
      [art("arena"), "Lute", "Monte a equipe e a luta acontece sozinha. Arenas e ligas pagam ZikaCoins (ZC), ovos e caixas."],
      [art("doce-raro"), "Melhore", "Gaste os prêmios em ovos, itens de EXP e proteínas para a equipe aguentar lutas mais difíceis."],
    ],
    tip: "Ficou em dúvida em alguma tela? Toque no botão de ajuda (?) no topo.",
    href: "/mascotes",
  },
  {
    id: "primeiros-passos", group: "Começo", icon: art("ovo-comum"), title: "Seu primeiro dia",
    summary: "Faça estes quatro passos, nesta ordem, e sua conta já começa a render.",
    points: [
      [art("px-passe"), "1. Resgate o Passe Iniciante", "São 7 dias de prêmios grátis, um por dia. Entre todo dia: o prêmio de um dia perdido não volta."],
      [art("ovo-raro"), "2. Use a incubadora", "Na tela Mascotes, coloque um ovo para chocar. Em 10 minutos ele está pronto e você pode colocar outro."],
      [mon(25), "3. Escolha um companheiro", "Equipe o mascote que você quer evoluir primeiro: ele ganha 1,5× de EXP quando você alimenta, brinca ou dá carinho."],
      [art("mochila"), "4. Mande em expedição", "Os outros mascotes não precisam ficar parados. Eles saem sozinhos e voltam com EXP, comida, ZC e até ovos."],
    ],
    tip: "Deixe sempre um ovo na incubadora. Mais mascotes abrem mais modos.",
    href: "/passe-apoiador", section: "evolucoes",
  },
  {
    id: "farm", group: "Começo", icon: art("doce-raro"), title: "Como farmar no início",
    summary: "Farmar é juntar recursos aos poucos. Entrar algumas vezes por dia rende mais do que jogar horas seguidas.",
    points: [
      [art("fome"), "Ao entrar", "Cuide do companheiro: dá para alimentar a cada 2 h, brincar a cada 45 min e dar carinho a cada 25 min. Tudo dá EXP."],
      [art("mochila"), "Durante o dia", "Mande expedições de 1 h ou 3 h e recolha os prêmios sempre que voltar ao site."],
      [mon(143), "Antes de dormir", "Mande todo mundo que estiver livre na expedição de 6 h. De manhã os prêmios estão esperando por você."],
      [art("bau"), "Enquanto espera", "Lute contra bots (PvE) na Arena Z, uma vez a cada 5 min por equipe. Há um limite de ZC por dia; depois dele, pode parar."],
    ],
    tip: "Primeira meta: 18 mascotes, o mínimo para entrar na Liga Semanal.",
    href: "/mascotes", section: "interacoes",
  },
  {
    id: "expedicoes", group: "Mascotes", icon: art("mochila"), title: "Expedições",
    summary: "O mascote sai sozinho por 30 min, 1 h, 3 h ou 6 h e volta com recompensas. Escolha o modo pelo que está faltando para você.",
    points: [
      [art("mochila"), "Modo Padrão", "Traz um pouco de tudo: EXP, ZC, comida e chance de ovo. Use quando não souber qual escolher."],
      [mon(68), "Modo Treinamento", "Só dá EXP, mas muito mais: 2.000 de base em 6 h, contra 350 no Padrão. Use para subir de nível rápido."],
      [art("amuleto"), "Modo Itens", "Não dá EXP. Em troca, tem a maior chance de trazer ovos e itens especiais."],
      [art("ovo-raro"), "Vantagem das 6 horas", "Se cair um ovo na expedição de 6 h, ele será Raro ou Especial, nunca Comum."],
    ],
    tip: "Instinto alto melhora os ovos. Mande os mais instintivos no modo Itens.",
    href: "/mascotes", section: "expedicoes",
  },
  {
    id: "status", group: "Mascotes", icon: mon(68), title: "Os 5 status",
    summary: "Todo mascote tem cinco números que dizem no que ele é bom. Compare antes de montar a equipe.",
    points: [
      [mon(68), "Força", "É o que mais aumenta o dano dos golpes. Procure Força alta em quem vai atacar."],
      [mon(135), "Agilidade", "Decide quem age primeiro. Com muito mais Agilidade que os inimigos, o mascote pode agir 2 ou até 3 vezes."],
      [mon(65), "Instinto", "Soma um pouco de dano e chance de golpe crítico. Fora da luta, traz mais sorte nas expedições."],
      [mon(143), "Vitalidade", "Dá mais vida e reduz o dano recebido. É o status de quem fica na frente protegendo."],
      [mon(700), "Carisma", "Aumenta a cura de quem cuida da equipe e também ajuda na chance de crítico."],
    ],
    tip: "Um mascote focado costuma render mais: veja o maior status e escolha a postura que usa ele.",
    section: "atributos-combate",
  },
  {
    id: "tipos", group: "Mascotes", icon: mon(6), title: "Vantagem de tipo",
    summary: "Cada golpe fica mais forte ou mais fraco conforme o tipo do alvo. Água vence Fogo, Fogo vence Planta e Planta vence Água.",
    points: [
      [mon(9), "Com vantagem", "O golpe causa +20% de dano. Se o alvo tem dois tipos e os dois são fracos contra o seu, sobe para +40%."],
      [mon(3), "Com desvantagem", "Se o alvo resiste ao seu tipo, o golpe causa 20% menos dano, ou 40% menos se ele resistir em dobro."],
      [mon(94), "Imunidade", "Em outros jogos o golpe não faria nada. Aqui ele sempre acerta, mas com 40% menos dano."],
      [mon(133), "Como usar", "Misture tipos diferentes na equipe. Se todos forem iguais, um só adversário forte contra eles vence todo mundo."],
    ],
    tip: "Toque no tipo de um mascote para ver as forças e fraquezas dele.",
    section: "atributos-combate",
  },
  {
    id: "posturas", group: "Mascotes", icon: art("marco"), title: "Posturas e habilidades",
    summary: "A postura é a função do mascote na luta. A habilidade é um poder que funciona sozinho, sem você ativar.",
    points: [
      [mon(143), "Defensor", "Atrai boa parte dos golpes e recebe menos dano, protegendo os outros. Combina com Vitalidade alta."],
      [mon(68), "Atacante", "Causa mais dano, mas não protege ninguém. Combina com Força alta."],
      [mon(113), "Cuidador", "Cura o aliado com menos vida; a cura que sobra vira escudo. Combina com Carisma e Vitalidade."],
      [art("tm"), "Habilidades", "Cada uma tem uma categoria. Na mesma equipe, a 2ª igual funciona a 70% e a 3ª fica desligada, então varie."],
      [mon(135), "Mais posturas para testar", `São ${COMBAT_ROLE_VALUES.length} no total. Além das três acima, ${COMBAT_ROLE_VALUES.length - TRAINING_STANCE_KEYS.length - 3} já vêm liberadas, como Flanco, Duelista, Guardião e Provocador.`],
      [art("marco"), "Posturas de missão", `Outras ${TRAINING_STANCE_KEYS.length} são desbloqueadas. Use um Marco de Postura no mascote e complete as missões dele em lutas e expedições.`],
    ],
    tip: "Comece com 1 Defensor, 1 Cuidador e o resto no ataque. Depois, compre Marcos de Postura na ZikaShop ou no Bazar para liberar as especiais.",
    href: "/habilidades", section: "posturas",
  },
  {
    id: "personalidades", group: "Mascotes", icon: mon(54), title: "Personalidades",
    summary: `Todo mascote nasce com uma de ${PERSONALITY_DESIGN.length} personalidades, no sorteio. Ela muda como ele luta, cresce e ganha EXP.`,
    points: [
      [mon(6), "Na luta", "Cada uma tem um efeito próprio. O Orgulhoso causa mais dano com a vida alta; o Dramático, quando está quase caindo."],
      [mon(143), "No dia a dia", "Algumas rendem mais fora da luta. O Preguiçoso ganha mais EXP em expedições de 3 h e 6 h; o Brincalhão, ao brincar."],
      [mon(68), "No crescimento", "Cada personalidade favorece certos status ao subir de nível. O Elétrico combina com Agilidade; o Guloso, com Vitalidade."],
      [art("agua-fresca"), "Dá para trocar", "A Água Fresca sorteia outra personalidade, sempre diferente da atual, sem mexer no nível nem nos status."],
    ],
    tip: "Veja a personalidade antes de escolher a postura: um Elétrico rápido rende mais no Flanco do que como Defensor.",
    href: "/mascotes", section: "personalidades",
  },
  {
    id: "evolucoes", group: "Mascotes", icon: mon(133), title: "Evoluções e Mega",
    summary: "Ao chegar no nível certo, o mascote evolui sozinho. Alguns têm mais de um caminho, e os mais fortes ainda podem virar Mega.",
    points: [
      [mon(133), "Evolução aleatória", "Eevee, Scyther, Tyrogue e outros têm várias evoluções possíveis. Ao subir de nível, o jogo sorteia uma, com chances iguais."],
      [mon(25), "Veja antes e trave", "O card do mascote mostra para quais formas ele pode ir e em que nível. Não quer evoluir agora? Trave a evolução ali mesmo."],
      [art("px-pedra-mega"), "Pedra de Mega", "Cada pedra serve para um Pokémon. Use a partir do nível 50 (algumas pedem mais): ele vira Mega e ganha +10 em cada status."],
      [art("loja"), "Onde achar pedras", "Na ZikaShop, no Bazar e, com muita sorte, em expedições no modo Itens. A pedra é gasta ao usar."],
      [mon(10034), "A Mega fica", "Aqui a Mega não acaba no fim da luta: o mascote continua Mega nas próximas também."],
      [art("reversor-mega"), "Mudou de ideia?", "O Reversor de Mega devolve a forma anterior e tira o bônus de status. A pedra usada não volta."],
    ],
    tip: "Quer uma evolução específica do Eevee? Choque mais de um, ou procure a forma pronta no Bazar.",
    href: "/mascotes", section: "evolucoes",
  },
  {
    id: "itens", group: "Mascotes", icon: art("amuleto"), title: "Itens que valem ouro",
    summary: "São os itens que mais ajudam no começo. Use na hora certa para não desperdiçar.",
    points: [
      [art("px-vitamina"), "Vitamina Chocante", "Um mascote ganha +25% de EXP por 2 h. Use logo antes de uma sequência de lutas, carinhos ou expedição."],
      [art("px-ovo-da-sorte"), "Ovo da Sorte", "Aumenta a EXP de uma expedição de Treinamento em +20% a +150%, no sorteio. Guarde para a de 6 h."],
      [art("amuleto"), "Amuleto da Sorte", "Dobra a sorte do mascote nas expedições por 6 h. Use antes de mandar no modo Itens."],
      [art("px-proteina"), "Proteína Zika", "Dá +2 em todos os status para sempre. Só cabem 3 por mascote, então use em quem vai ficar na equipe."],
    ],
    tip: "Cuidado com a Pena Arco-Íris: ela volta o mascote ao nível 1 e não tem como desfazer.",
    href: "/inventario", section: "itens",
  },
  {
    id: "arena-z", group: "Modos de jogo", icon: art("bau"), title: "Arena Z",
    summary: "A arena de todo dia. Coloque de 1 a 6 mascotes em uma sala do seu nível; o que eles ganham vai para um cofre.",
    points: [
      [mon(448), "PvE: contra bots", "Lute a cada 5 min por ZC, EXP e itens. É o jeito mais seguro de começar."],
      [mon(6), "PvP: contra jogadores", "A equipe rende por hora mesmo com você fora, mas pode ser atacada. Quem derrota a equipe inteira leva 27% do cofre."],
      [art("bau"), "Cofre", "Os prêmios ficam guardados nele e só vão para a sua conta quando você retira a equipe da arena."],
      [art("centro"), "Cansaço e SUS", "A equipe perde 2% dos status por hora na arena. Quem sair ferido pode ser curado no SUS por 10 ZC."],
    ],
    tip: "Não deixe o cofre encher demais: retire a equipe entre 12 h e 24 h.",
    href: "/arena-z", section: "arena",
  },
  {
    id: "liga-semanal", group: "Modos de jogo", icon: mon(150), title: "Liga Semanal",
    summary: "Campeonato de segunda a sexta contra outros jogadores, com 3 lutas por dia: 20:00, 20:10 e 20:20.",
    points: [
      [art("pokebola"), "Para entrar", "Tenha 18 mascotes. Não precisa se inscrever: quem tem o mínimo entra sozinho na semana seguinte."],
      [mon(149), "Monte 3 times por dia", "Um para cada luta, com 6 mascotes. O mesmo mascote não pode aparecer em dois times do dia."],
      [mon(150), "Divisões", "Você joga com gente do seu nível: Mewtwo (a mais alta), Dragonite ou Pikachu. Toda semana 2 sobem e 2 descem."],
      [art("ovo-evento"), "Prazo e prêmio", "Salve até as 20:00; sem time, o sistema monta por você. No fim, quem lutou ganha ZC e um Ovo de Evento."],
    ],
    tip: "Olhe o modificador do dia antes de montar: ele favorece certos mascotes.",
    href: "/combates/liga-semanal", section: "liga-semanal",
  },
  {
    id: "liga-rush", group: "Modos de jogo", icon: art("liga-rush"), title: "Liga Rush",
    summary: "Outra liga de segunda a sexta, só que as regras mudam toda semana. Leia a regra antes de montar o time.",
    points: [
      [art("liga-rush"), "Regras da semana", "Pode ter nível máximo, um tipo obrigatório, times menores ou proibir repetir mascote."],
      [art("pokebola"), "Inscrição", "É grátis, mas aqui você precisa se inscrever. O prazo termina na segunda às 07:50."],
      [art("arena"), "Lutas", "São 3 por dia: 18:00, 18:10 e 18:20. Deixe os times salvos e elas acontecem sozinhas."],
      [art("ovo-evento"), "Prêmio", "Todo inscrito ganha um Ovo de Evento no fim, e os primeiros colocados levam ovos, itens e ZC a mais."],
    ],
    tip: "O limite de nível ajuda quem está começando. Salve os times: faltar a semana toda tira você da próxima.",
    href: "/combates/liga-rush",
  },
  {
    id: "arena-draft", group: "Modos de jogo", icon: art("arena-draft"), title: "Arena Draft",
    summary: "Duelo estratégico contra outro jogador, com times de 12 mascotes. Aqui vale mais a montagem do que o nível.",
    points: [
      [art("arena-draft"), "Modo Customizado", "Escolha qualquer mascote do catálogo, mesmo sem ter, e distribua 4.500 pontos de status entre os 12."],
      [art("pokebola"), "Modo Padrão", "Use os seus mascotes de verdade, com os status que eles têm hoje."],
      [mon(65), "Pausas para pensar", "Nos turnos 20, 35 e 45 a luta para. Cada um reorganiza o time em segredo antes de continuar."],
      [art("tm"), "Habilidades", "Você escolhe a habilidade de cada mascote. Combinações boas decidem a partida."],
    ],
    tip: "O modo Customizado é ótimo para aprender tipos e posturas sem depender da coleção.",
    href: "/combates/arena-draft", section: "arena-draft",
  },
  {
    id: "desafios-pve", group: "Modos de jogo", icon: mon(248), title: "Desafios PvE",
    summary: `Uma tentativa por dia: até ${PVE_CONFIG.maxBattles} lutas seguidas contra o computador, com a mesma equipe de até 6 mascotes.`,
    points: [
      [mon(248), "Resistência", `Os inimigos ficam mais fortes, e sua equipe perde ${PVE_CONFIG.debuffStepPct * 100}% dos status a cada ${PVE_CONFIG.debuffEveryBattles} lutas. Veja até onde aguenta.`],
      [mon(94), "Clones", `A cada ${PVE_CONFIG.doppelEvery} lutas aparece a cópia da equipe de outro jogador. Vencer aumenta as moedas das próximas lutas.`],
      [art("bau"), "Parar na hora certa", `Entre as lutas você pode parar e ficar com ${100 - PVE_CONFIG.quitFeePct * 100}% das moedas que juntou.`],
      [art("centro"), "Se perder", `Você fica só com ${100 - PVE_CONFIG.defeatLossPct * 100}% das moedas, e a equipe vai para o SUS se recuperar.`],
    ],
    tip: "Pare antes de perder! As moedas compram EXP e caixas na Loja PvE.",
    href: "/combates/desafios-pve",
  },
  {
    id: "arena-sincronizada", group: "Modos de jogo", icon: art("ticket-completo"), title: "Arena Sincronizada",
    summary: "Evento em dupla: você e um amigo juntam forças em 3 rodadas contra outras duplas. As datas aparecem na página do evento.",
    points: [
      [art("ticket-completo"), "Consiga o ticket", "Ele é a entrada do evento. Junte uma metade de fogo e uma de água para formar o ticket completo."],
      [art("mochila"), "Onde achar metades", "Caem na Arena Z, em expedições de 3 h e 6 h, na reciclagem do Laboratório e em vitórias no TCG."],
      [art("ticket-agua"), "Troque com amigos", "A metade que você encontrou não serve para você. Envie para alguém e peça uma em troca."],
      [mon(25), "Monte a dupla", "Cada um separa 9 mascotes e usa 3 por rodada. A dupla luta junta, com 6 em campo."],
    ],
    tip: "Combine com a dupla antes: um cuida da defesa e o outro do ataque.",
    href: "/desafio-sincronizado",
  },
  {
    id: "torneios", group: "Modos de jogo", icon: art("trofeu"), title: "Torneios de TCG",
    summary: "TCG é o jogo de cartas Pokémon. Aqui quem joga é você, com o seu deck, contra outros membros da Liga.",
    points: [
      [art("pokebola"), "1. Inscreva-se", "Escolha um torneio aberto e envie a lista do seu deck antes do prazo."],
      [art("trofeu"), "2. Jogue", "Combine o horário com o adversário e dispute a partida no dia marcado."],
      ["/images/professor-enguica-notification.webp", "3. Reporte o resultado", "Informe o placar no site. Ele só conta quando os dois confirmam ou um admin valida."],
      [mon(25), "4. Ganhe EXP", "Seu companheiro equipado ganha EXP com as suas partidas, mesmo quando você perde."],
    ],
    tip: "Antes de jogar, equipe como companheiro o mascote que você quer evoluir.",
    href: "/torneios", section: "torneios",
  },
  {
    id: "album", group: "Coleção", icon: art("pacote"), title: "Álbum e Pokédex",
    summary: "Dois jeitos de acompanhar a coleção: o álbum guarda figurinhas, e a Pokédex mostra os dados de cada Pokémon.",
    points: [
      [art("pacote"), "Abra pacotes", "Na página do Álbum, cada pacote traz figurinhas de uma geração. Os Deluxe vêm com menos, mas com mais chance de raras."],
      [art("pokebola"), "Complete as gerações", "O que falta aparece como sombra, com uma barra de progresso por geração. Figurinha não luta: é só coleção."],
      [art("bau"), "Repetidas têm uso", `As três primeiras cópias extras de cada figurinha viram ZC. Você também pode enviar até ${STICKER_GIFT_MONTHLY_LIMIT} por mês a amigos.`],
      [mon(25), "Pokédex", "Procure por nome, número, tipo ou geração. Ela mostra status, habilidades e se você já tem o mascote e a figurinha."],
    ],
    tip: "Abra o álbum de outro jogador para ver quais das suas repetidas faltam para ele.",
    href: "/album",
  },
  {
    id: "mercado", group: "Economia", icon: art("miauvadao"), title: "ZikaCoins e mercado",
    summary: "ZikaCoins (ZC) são a moeda do jogo. Você ganha jogando e gasta nestes quatro lugares.",
    points: [
      [mon(52), "Bazar", "Mercado entre jogadores: compre, venda ou proponha trocas de mascotes, ovos e itens."],
      [art("miauvadao"), "Miauvadão", "O gato vende 3 ofertas com desconto dentro do Bazar. Elas mudam às 04:00, 10:00, 16:00 e 22:00."],
      [art("loja"), "ZikaShop", "A loja oficial, com preço fixo: ovos, itens de EXP e visuais para o perfil."],
      [art("cleide"), "Laboratório", "Recicle mascotes repetidos com a Dra. Cleide. Eles viram Pó de Criação, que você troca por ovos e ZC."],
    ],
    tip: "No começo, guarde ZC para ovos e itens de EXP. Os visuais podem esperar.",
    href: "/bazar", section: "economia",
  },
  {
    id: "passes", group: "Economia", icon: art("px-passe"), title: "Passes de recompensa",
    summary: "Um passe é um calendário de prêmios: a cada dia você entra e resgata o do dia. Todo mês há um Passe Apoiador novo.",
    points: [
      [art("ovo-especial"), "Passe Apoiador do mês", "São 30 dias com ovos, ZC, LigaCash, figurinhas e itens. É pago e ajuda a manter o site no ar."],
      [art("centro"), "Vantagens extras", "Enquanto ele está ativo, o SUS da Arena Z é grátis e a primeira análise de cada mascote no Laboratório sai pela metade."],
      [art("pokebola"), "Como conseguir", "Na página LigaCash você vê todos os prêmios antes de comprar. Dá para garantir o do mês seguinte ou presentear alguém."],
      [art("px-passe"), "Passes grátis", "Quem chega ganha o Passe Iniciante, de 7 dias. Quem volta depois de 35 dias fora ganha o Passe de Retorno."],
    ],
    tip: "Perdeu um dia do Passe Apoiador comprado? Resgate depois, enquanto ele estiver ativo. No Iniciante, o dia perdido não volta.",
    href: "/passe-apoiador", section: "apoiador",
  },
];

const GROUPS = [...new Set(PAGES.map((p) => p.group))];

function Icon({ src, className }: { src: string; className: string }) {
  // Sprites pequenos (mon-, px-): ampliados sem suavizar para não borrar.
  const pixel = /\/(mon|px)-/.test(src);
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" className={`${className} shrink-0 rounded-lg object-contain ${pixel ? "[image-rendering:pixelated]" : ""}`} />;
}

/** Botão do manual que abre o guia ilustrado, com índice e paginação. */
export function QuickGuide() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const page = PAGES[index];
  const last = index === PAGES.length - 1;
  const close = () => dialog.current?.close();
  const go = (i: number) => setIndex(Math.max(0, Math.min(PAGES.length - 1, i)));

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="flex w-full items-center gap-4 rounded-2xl border border-[#FFCB05]/50 bg-gradient-to-r from-[#FFCB05]/20 to-purple-600/20 p-4 text-left transition-colors hover:border-[#FFCB05]"
      >
        <Icon src={art("pokebola")} className="h-11 w-11" />
        <span className="flex-1">
          <span className="block text-base font-black text-[#FFCB05]">Guia rápido ilustrado</span>
          <span className="block text-xs text-slate-300">Modos de jogo, status, itens e como farmar no início, em {PAGES.length} páginas curtas.</span>
        </span>
        <ChevronRight className="shrink-0 text-[#FFCB05]" size={22} />
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="guia-titulo"
        onClick={(e) => e.target === e.currentTarget && close()}
        onKeyDown={(e) => {
          if (e.target instanceof HTMLSelectElement) return;
          if (e.key === "ArrowRight") go(index + 1);
          if (e.key === "ArrowLeft") go(index - 1);
        }}
        className="m-auto hidden h-[94dvh] max-h-[760px] w-[calc(100%-1rem)] max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#FFCB05]/40 bg-slate-950 p-0 text-slate-200 backdrop:bg-black/80 open:flex"
      >
        <header className="flex items-center gap-3 border-b border-border p-3">
          <p className="hidden flex-1 text-sm font-black text-[#FFCB05] md:block">Guia rápido</p>
          <select
            aria-label="Índice do guia"
            value={index}
            onChange={(e) => go(Number(e.target.value))}
            className="min-w-0 flex-1 rounded-lg border border-border bg-slate-900 px-3 py-2 text-base text-slate-100 md:hidden"
          >
            {GROUPS.map((group) => (
              <optgroup key={group} label={group}>
                {PAGES.map((p, i) => p.group === group && <option key={p.id} value={i}>{p.title}</option>)}
              </optgroup>
            ))}
          </select>
          <button type="button" onClick={close} aria-label="Fechar guia" className="rounded-lg border border-border p-2 text-slate-300 hover:text-white">
            <X size={18} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <nav aria-label="Índice do guia" className="hidden w-56 shrink-0 overflow-y-auto border-r border-border p-3 md:block">
            {GROUPS.map((group) => (
              <div key={group} className="mb-3">
                <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">{group}</p>
                {PAGES.map((p, i) => p.group === group && (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => go(i)}
                    aria-current={i === index ? "page" : undefined}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] ${i === index ? "bg-[#FFCB05]/15 font-bold text-[#FFCB05]" : "text-slate-300 hover:bg-slate-800"}`}
                  >
                    <Icon src={p.icon} className="h-7 w-7" /> {p.title}
                  </button>
                ))}
              </div>
            ))}
          </nav>

          {/* key: troca de página volta a rolagem ao topo e refaz a imagem */}
          <div key={page.id} className="min-w-0 flex-1 overflow-y-auto overscroll-contain">
            {/* A imagem aparece inteira; as sobras laterais repetem a própria arte desfocada. */}
            <div className="relative overflow-hidden bg-slate-900">
              <div aria-hidden className="absolute -inset-6 bg-cover bg-center opacity-60 blur-xl" style={{ backgroundImage: `url(/images/guia/${page.id}.webp)` }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/images/guia/${page.id}.webp`} alt="" className="relative mx-auto max-h-[380px] w-auto max-w-full" />
            </div>
            <div className="space-y-4 p-4 sm:p-6">
              <div aria-live="polite">
                <h2 id="guia-titulo" className="text-2xl font-black text-white">{page.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-300">{page.summary}</p>
              </div>
              <dl className="grid gap-2 sm:grid-cols-2">
                {page.points.map(([icon, label, text]) => (
                  <div key={label} className="grid grid-cols-[3.25rem_1fr] grid-rows-[auto_1fr] gap-x-3 rounded-xl border border-border bg-slate-900/60 p-3">
                    <dt className="col-start-2 text-sm font-bold text-[#FFCB05]">{label}</dt>
                    <dd className="col-start-2 text-sm leading-snug text-slate-200">{text}</dd>
                    <dd aria-hidden className="col-start-1 row-span-2 row-start-1"><Icon src={icon} className="h-[3.25rem] w-[3.25rem]" /></dd>
                  </div>
                ))}
              </dl>
              <p className="flex gap-2 rounded-xl border border-purple-400/40 bg-purple-500/10 p-3 text-sm leading-snug text-purple-100">
                <Lightbulb size={18} className="shrink-0 text-[#FFCB05]" aria-hidden /> <span><b>Dica:</b> {page.tip}</span>
              </p>
              {(page.href || page.section) && (
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold">
                  {page.href && <Link href={page.href} className="text-[#FFCB05] hover:underline">Ir para a página →</Link>}
                  {page.section && <a href={`#${page.section}`} onClick={close} className="text-slate-400 hover:text-white hover:underline">Ver detalhes no manual</a>}
                </div>
              )}
            </div>
          </div>
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-border p-3">
          <button type="button" disabled={index === 0} onClick={() => go(index - 1)} className="flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm text-slate-200 disabled:opacity-30">
            <ChevronLeft size={16} /> Anterior
          </button>
          <span className="text-sm tabular-nums text-slate-400">{index + 1} de {PAGES.length}</span>
          <button type="button" onClick={() => { if (last) close(); go(last ? 0 : index + 1); }} className="flex items-center gap-1 rounded-lg bg-[#FFCB05] px-4 py-2 text-sm font-black text-[#1A1A2E] hover:bg-[#FFD700]">
            {last ? "Concluir" : <>Próxima <ChevronRight size={16} /></>}
          </button>
        </footer>
      </dialog>
    </>
  );
}
