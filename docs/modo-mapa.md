# World Mode: Kanto, Johto e Hoenn (em teste, só admin)

Endereço: `/mundo`, só para admin da plataforma (substituiu o World Mode antigo; `/mundo/mapa` redireciona). O progresso fica no banco (`world_map_saves`, uma linha por jogador e modo), e o servidor decide tudo: jogadas, lutas, capturas e chances. Quem jogou antes disso tem o progresso do navegador levado para a conta na primeira visita. Fora do modo, a única escrita é marcar como ferido o mascote derrotado numa tentativa de captura (`store.ts`).

Dois modos, com progresso separado:

| Modo | Quem pode ser capturado | Chave antiga no navegador |
| --- | --- | --- |
| Padrão | Mascotes da Temporada 2 | `mapa-kanto-v1` |
| Estendido | Mascotes de qualquer temporada | `mapa-kanto-estendido-v1` |

Quem tem menos de 6 mascotes para o modo recebe também os de exemplo.

## Como se joga

1. Todos começam em Pallet Town com um inicial de Johto (escolha definitiva), 200 moedas do modo, 3 Poções, 1 Lanche e 5 Pokébolas. O inicial existe só neste modo, começa no nível 5, sobe com as vitórias (treinador de estrada vale um terço) até o limite de 14 + 6 por insígnia, e evolui.
2. O time tem até 6: o inicial e os mascotes da conta que o jogador capturou neste modo. Só dá para trocá-lo em um ponto com baú.
3. Prédios e pessoas do mapa são clicáveis: cada um abre a própria tela (Centro, loja, líder, morador). Clicar no vazio desmarca o destino. Clicar num ponto mostra o que existe lá e calcula o caminho, também no meio de uma viagem (o novo caminho começa no próximo ponto). As ações só abrem para quem está no local.
4. Viajar gasta tempo real e stamina: 1,5 por minuto de viagem, máximo 100, recupera 1 a cada 5 minutos.
5. No caminho, um treinador ainda não vencido pode parar o jogador em qualquer trecho por terra ou surfando (45% por ponto, até 3 por viagem). A viagem congela até aceitar a luta ou recusar (3 de stamina) e seguir. Repelente evita; sem ninguém de pé no time, ninguém desafia. São 296 treinadores de estrada, além dos 139 da história, com time e posição tirados dos jogos.
6. Cada treinador só pode ser vencido uma vez. Quem perde pode tentar de novo.
7. Vida e estados (veneno, queimadura, congelamento, sono, paralisia) ficam depois da luta. Só itens do modo ou o Centro Pokémon curam.
8. Mochila: 15 espaços (25 com a Mochila grande), mais 40 bolas à parte, usável em qualquer lugar. Baú e troca de time: só em Centros Pokémon.
9. Vasculhar um local custa 8 de stamina e pode ser repetido a cada 12 horas.
10. Trocas entre jogadores só dentro de cidades, com itens e moedas do modo: montar, travar, confirmar. Hoje o outro lado é simulado.
11. A aba Objetivos mostra líder atual, treinadores que faltam, itens-chave e áreas. Nomes de locais levam a câmera até eles.

## Busca e captura dos próprios mascotes

1. Parado fora de uma cidade, "Procurar mascotes" gasta 3 de stamina e acha algum em 60% das vezes (80% com o Radar, 100% com Mel). Cada lugar mostra os três elementos mais comuns ali, que pesam 9, 5 e 3 vezes mais no sorteio.
   - **Níveis**: cada lugar só tem mascotes da sua faixa, pela quantidade de insígnias que abre a área (`HUNT_LEVELS` em `content.ts`): 1 a 20, 5 a 25, 10 a 30, 15 a 40, 20 a 50, 30 a 60, 40 a 70, 50 a 85 e 60 a 100. As três regiões repetem as faixas. A lista de soltos mostra os dois melhores lugares abertos para cada mascote.
2. No encontro, o jogador escolhe até 3 atacantes e de 1 a 6 turnos. A luta usa o motor da Liga; o selvagem segura a força para não esmagar um time iniciante. Um atacante parecido tira cerca de 15% da vida por turno, três tiram cerca de 25%.
3. Depois joga uma bola. A chance sobe com vida baixa, estado alterado e bola melhor, e cai com o nível e a raridade do ovo de origem: Comum 1, Raro 0,75, Especial 0,55, Laboratório 0,5, Evento 0,4, Celestial 0,25. Sem registro de origem, conta como Raro.
4. Se a bola falha, ele pode fugir (mais provável nos raros). Quem foge não se machuca e volta em outras buscas.
5. Vida zerada = derrotado: fica ferido na conta, fora do modo, e só reaparece depois de 24 horas e curado. Os de exemplo só descansam 24 horas.
6. Fechar a janela não perde o encontro: ele espera naquele ponto até o jogador voltar a ele ou deixá-lo ir.

## Itens

Prêmios de líder, na ordem: 5 e 8 Pokébolas, 5 e 5 Grandes Bolas, 3, 4 e 5 Ultra Bolas, 1 Master Bola. Preços e efeitos estão em `content.ts`; vender à toa não existe, e cada loja tem lista própria.

| Itens que mudam a viagem | Preço | Efeito |
| --- | --- | --- |
| Bicicleta | 450 | No passeio, metade do tempo por terra e menos stamina; acelerado, um terço do tempo e o dobro da stamina do passeio (`EFFORT` em `content.ts`) |
| Prancha de surfe | 900 | Atravessa a água a qualquer hora |
| Guia dos Portos | 80 | Horários de todos os barcos na aba Objetivos |
| Passe marítimo | 350 | Barcos das rotas de mar de graça |
| Radar de mascotes | 300 | +20% de chance por busca |
| Mochila grande | 300 | +10 espaços |

## Missões e Livro de Aventura

- **35 missões** em `quests.ts`, seis delas só aparecem conforme o final escolhido em outra (museu, torre queimada, túnel). Uma missão só é oferecida quando nenhum lugar por onde ela passa está na névoa.
- Cada item se consegue de um jeito: vasculhando o chão, comprando na loja do lugar ou pedindo a alguém. Quem guarda um item reage à resposta: de graça, pago, ou ofendido (aí só pagando).
- Ao aceitar: sem cobrar (metade a mais no fim) ou 50 moedas adiantadas. Ao entregar: dois finais, com prêmios e epílogos diferentes.
- Itens de missão não ocupam a mochila. Missão aberta não espera as 12 horas para vasculhar o item.
- Conversar anota pistas no livro. Quem não tem pista própria dá uma dica por dia (`tipOf` em `story.ts`).
- Pessoas, prédios, lojas e lutas só respondem a quem está no local. De longe, o clique mostra o caminho.
- O livro é um só para as três regiões; os botões Kanto, Johto e Hoenn pulam para as páginas de cada uma.
- Sinais: "!" tem um pedido, "?" espera algo de você, balão para conversar, espadas para lutar.
- `residents.ts` tem os moradores extras das rotas; entram depois dos da região, para não mudar os índices.

## Itens só de certos lugares

- **Materiais**: vasculhar fora das cidades dá 1 ou 2 do elemento mais comum do lugar.
- **Oficinas**: Kurt (Azalea), Herbalista (Lavaridge) e Artesã de amuletos (Fallarbor).
- **Especialidades**: uma por cidade com ginásio, uma compra por dia. Só um efeito ativo por vez.
- **Mercador viajante**: muda de cidade toda segunda-feira, em cada região.
- **Selos**: a primeira visita carimba o livro; a área completa paga 80 moedas e 2 Grandes Bolas.
- A Ultra Bola ficou em 7 lojas, no mercador, com o Kurt e em prêmios.

## Barcos

A proa segue o rumo: a Barca (`seagallop.png`) e o S.S. Tidal (`ss-tidal.png`) têm vistas de frente e de costas desenhadas à mão, então o gerador não os baixa.

Navegam das 6h às 24h de Brasília, por 40 moedas, e aparecem no mapa no lugar em que estão, com destino e minutos que faltam. O porto mostra o próximo horário e a lista do dia.

| Região | Barco | Pontas | Viagem | Sai de cada ponta |
| --- | --- | --- | --- | --- |
| Kanto | Barca do Sul | Fuchsia e Cinnabar | 23 min | a cada 1 h |
| Kanto | Barca de Pallet | Pallet e Cinnabar | 15 min | a cada 1 h |
| Johto | Barca de Cianwood | Olivine e Cianwood | 20 min | a cada 1 h |
| Hoenn | Barco do Sr. Briney | Rota 104 e Dewford | 19 min | a cada 1 h |
| Hoenn | Barco da Peeko | Dewford e Slateport | 25 min | a cada 1 h 20 |
| Hoenn | S.S. Tidal | Lilycove e Mossdeep | 23 min | a cada 1 h |
| Hoenn | Bote da maré | Mossdeep e Shoal Cave | 5 min | a cada 40 min |
| Hoenn | Barco da cratera | Mossdeep e Sootopolis | 27 min | a cada 1 h 20 |
| Hoenn | Barca da Liga | Mossdeep e Ever Grande | 29 min | a cada 1 h 20 |
| Hoenn | Barca da correnteza | Slateport e Pacifidlog | 29 min | a cada 1 h 20 |
| Hoenn | Barca dos Corsolas | Pacifidlog e Ever Grande | 38 min | a cada 1 h 40 |

## Regiões

Kanto vem primeiro. Johto abre com as 8 insígnias de Kanto, e Hoenn com as 8 de Johto. Cada região conta as próprias insígnias e áreas; time, mochila, moedas, itens-chave e stamina são os mesmos em todas.

| Ligação | Tempo | Custo |
| --- | --- | --- |
| Portão da Liga: Viridian e New Bark | 45 min | grátis |
| Trem Magnético: Saffron e Goldenrod | 10 min | 80 moedas |
| S.S. Aqua: Vermilion e Olivine | 25 min | 60 moedas |
| Navio para Hoenn: Olivine e Littleroot | 60 min | 100 moedas |

O destino precisa estar fora da névoa. Entre regiões não se gasta stamina, ninguém intercepta e não dá para mudar de rumo. Em "Ferramentas de teste", "Ir para" leva direto a qualquer região, e "Adicionar" põe qualquer item ou item-chave na mochila, sem limite de espaço.

| Região | Líderes, na ordem | Destino final |
| --- | --- | --- |
| Johto | Falkner, Bugsy, Whitney, Morty, Chuck, Jasmine, Pryce, Clair | Red, no Mt. Silver |
| Hoenn | Roxanne, Brawly, Wattson, Flannery, Norman, Winona, Tate e Liza, Juan | Wallace, na Liga de Hoenn |

As condições de cada líder de Johto e Hoenn estão em `johto.ts` e `hoenn.ts`.

O mapa de qualquer região pode ser olhado sem sair do lugar, com a mesma névoa de quem está lá. Acima dele aparece como chegar (`waysTo` em `game.ts`): Kanto e Johto se ligam pelo Portão da Liga, Trem Magnético e S.S. Aqua; Hoenn, pelo navio de Olivine. Cada região abre depois dos 8 líderes da anterior.

## Líderes e áreas de Kanto

| Ordem | Líder | Condições | Vencer libera |
| --- | --- | --- | --- |
| 1 | Brock | Até nível 20; terminar com 20% da vida do time | Montanhas do norte |
| 2 | Misty | Sem Fogo, Pedra ou Terra; levar Água, Planta ou Elétrico | Porto de Vermilion |
| 3 | Lt. Surge | Só posturas de ataque; até nível 28; até 9 rodadas | Leste e Celadon |
| 4 | Erika | Sem tipos repetidos; levar uma personalidade gentil | Costa sul |
| 5 | Koga | Time entra envenenado; até nível 38 | Saffron |
| 6 | Sabrina | Uma postura por mascote; levar Sombrio, Fantasma ou Inseto | Ilhas do sul |
| 7 | Blaine | Charada (erro tira 30% da vida); levar Água, Pedra ou Terra | Nada novo |
| 8 | Giovanni | Pelo menos 3 mascotes; uma personalidade ambiciosa; vencer com 2 de pé | Caminho da Liga |

## Passagens bloqueadas

| Onde | Abre com |
| --- | --- |
| Rock Tunnel | Lanterna, ou mascote Elétrico ou Fogo |
| Diglett's Cave | Facão, ou mascote Planta ou Inseto |
| Portões de Saffron | Chá gelado |
| Snorlax (Rotas 12 e 16) | Flauta |
| Power Plant | Prancha de surfe, ou mascote de Água |
| Ilex Forest (Johto) | Facão, ou mascote Planta ou Inseto |
| Rota 36 (Johto) | Regador, ou mascote de Água |
| Ice Path (Johto) | Casaco térmico, ou mascote Fogo ou Gelo |
| Atalho da Dark Cave (Johto), Granite Cave (Hoenn) | Lanterna, ou mascote Elétrico ou Fogo |
| Rota 111 e Rusturf Tunnel (Hoenn) | Picareta, ou mascote Lutador ou Pedra |
| Deserto (Hoenn) | Óculos de areia, ou mascote Terra, Pedra ou Metal |
| Rota 120 (Hoenn) | Detector, ou mascote Psíquico ou Fantasma |
| Rotas de mar | Prancha de surfe, mascote de Água, ou barco |
| Rota 23 (Kanto), Rotas 27 e 42 (Johto), Rota 118 (Hoenn) | Prancha de surfe, mascote de Água, ou o balseiro (preço de um barco, sai na hora) |
| Seafoam, Mt. Mortar, Whirl Islands, Tohjo Falls, Rotas 103 e 115 (também por Meteor Falls), Mt. Pyre, navio abandonado, New Mauville, Rota 125, Sky Pillar | Prancha de surfe, ou mascote de Água |

Caminhos: `node scripts/build-world-map.mjs <região> caminhos` refaz os traçados. Eles seguem o chão livre do jogo; portões, cavernas e túneis são atravessados de porta a porta, e esses segmentos ficam em `under` no `map.json` (linha pontilhada, personagem apagado). Exceções ficam em `exits` e `detour`, na região. Se há volta por terra, troca; se não, marca a parte molhada em `water` no `map.json`. Ligação com `water` precisa de bloqueio com a prancha (o teste confere), e o jogador só aparece surfando dentro dela. Bloqueio com `boat: true` onde nenhuma linha de barco passa vira balseiro.

## Painel do admin

`/admin/mundo`, com botão no Admin, só para admin da plataforma:

- **Jogadores**: mover de lugar, moedas, stamina, insígnias, itens-chave, mochila, baú e materiais. Se o jogador mexer no mesmo campo durante a edição, o painel recusa e pede para recarregar.
- **Textos, mercado e chances**: descrição, níveis, chances e mercado de cada lugar; falas; missões; itens e preços; regras gerais. O original fica no código e o banco guarda só as diferenças (`app_settings`, chave `mundo-conteudo`), então "Voltar ao original" sempre funciona.
- **Histórico**: quem mudou, quando, o valor de antes e o de depois (`audit_logs`).

O que não dá para mudar ali: nomes de moradores e líderes, times das lutas, caminhos do mapa e missões novas.

## Arquivos

- `src/lib/world-map/kanto.ts`, `johto.ts`, `hoenn.ts`: tudo de cada região (líderes, treinadores, lojas, áreas, bloqueios, prédios, moradores, falas, informações).
- `src/lib/world-map/content.ts`: o que vale para todas (itens, preços, ligações entre regiões, horários, stamina).
- `src/lib/world-map/kit.ts`: tipos e atalhos para escrever uma região.
- `src/lib/world-map/game.ts`: regras. `act(save, ação, contexto)` é pura.
- `src/lib/world-map/play.ts`: a jogada como o servidor a aceita. Valida, resolve lutas e capturas e chama `act`. Teste: `npx tsx src/lib/world-map/play.test.ts`.
- `src/lib/world-map/store.ts`: leitura e gravação no banco, com trava por jogador e modo; também o painel e o histórico.
- `src/lib/world-map/edit.ts`: lista do que o painel pode mudar. Campo novo no conteúdo aparece no painel com uma linha `add(...)` ali.
- `src/lib/world-map/battle.ts`: luta, usando o motor da Liga com habilidades e o replay dela. O motor ganhou a opção `startingStatus`, usada só aqui.
- `src/lib/world-map/map.ts`: mapa, caminhos, horários e posição dos barcos.
- `src/lib/world-map/life.ts`: treinadores de estrada e elementos de cada lugar, lidos de `src/world-data/<região>/life.json`, gerado por `npx tsx scripts/build-world-trainers.ts`.
- `src/app/(app)/mundo/hunt-dialog.tsx` e `ball-stage.tsx`: janela da captura, com os golpes e a bola animados na mesma cena.
- `src/lib/world-map/scene.ts`: escolhe o cenário da captura (imagens em `public/mundo/cenas/`) conforme o lugar (campo, floresta, montanha, praia, deserto, caverna, gelo, lava, interior) e a hora de Brasília.
- `src/lib/world-map/map.test.ts`: `npx tsx src/lib/world-map/map.test.ts` joga o modo inteiro.
- `scripts/build-world-map.mjs kanto|johto|hoenn|arte`: gera os mapas (`public/mundo/<região>`, `src/world-data/<região>/map.json`) ou as pessoas, líderes e insígnias. Fontes: Kanto de pret/pokefirered, Hoenn de pret/pokeemerald, Johto de evilchinesefood/PKMN-World (jogo de fãs, sem versão oficial em GBA). O espaço entre os mapas originais é preenchido com terreno montado só com peças do próprio jogo, em combinações que ele já usa (mata, serra, mar, lagos), para nada terminar cortado. Também gera `agua.webp` e `agua-mapa.webp` (peças que se mexem) e `lanes.json` (rota de cada barco, só pela água; `beach` em `LINES` diz onde ele encosta).
- `src/app/(app)/mundo/scenery.tsx`: água e flores animadas, nuvens sobre o que ainda não foi revelado e sombras de nuvem.
- Imagens de `public/mundo` ficam um ano no navegador. Sempre monte o endereço com `art()` (`content.ts`): ele leva a versão calculada em `next.config.mjs`, que muda quando qualquer imagem muda.

## Antes de abrir aos jogadores

- Em `mundo/actions.ts`: ignorar o relógio de teste que o navegador manda (usar 0) e deixar `replaceAction` só para admin.
- Trocar os treinadores de exemplo por jogadores reais, inclusive na mesa de troca (reserva e confirmação no servidor).
- Tirar os mascotes de exemplo (`samples.ts`) e as ferramentas de teste.
- Decidir sobre a arte: mapas, personagens e líderes vêm dos jogos da Nintendo, e o mapa de Johto também é trabalho de fãs. Nada tem licença para uso público.
- Rever o equilíbrio com mascotes reais da Temporada 2.

## Ideias

- Desafio amistoso entre jogadores no mesmo ponto.
- Clima por área e por dia, mudando rotas e itens encontrados.
- Tabuleiro de missões nas cidades (entregas entre pontos).
