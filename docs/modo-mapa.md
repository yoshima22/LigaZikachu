# World Mode: Kanto, Johto e Hoenn (em teste, só admin)

Endereço: `/mundo`, só para admin da plataforma (substituiu o World Mode antigo; `/mundo/mapa` redireciona). O progresso fica no navegador. Nada é gravado no banco; ele só lê o personagem e os mascotes de quem abre.

Dois modos, com progresso separado (`localStorage`):

| Modo | Quem entra no time | Chave |
| --- | --- | --- |
| Padrão | Mascotes da Temporada 2 | `mapa-kanto-v1` |
| Estendido | Mascotes de qualquer temporada | `mapa-kanto-estendido-v1` |

Quem tem menos de 6 mascotes para o modo recebe também os de exemplo.

## Como se joga

1. Todos começam em Pallet Town com um inicial de Johto (escolha definitiva), 200 moedas do modo, 2 Poções e 1 Lanche. O inicial existe só neste modo, sobe 1 nível por treinador ou líder vencido e evolui.
2. O time tem até 6 mascotes: o inicial e os permitidos no modo escolhido. Só dá para trocá-lo em um ponto com baú.
3. Prédios e pessoas do mapa são clicáveis: cada um abre a própria tela (Centro, loja, líder, morador). Clicar num ponto mostra o que existe lá e calcula o caminho, também no meio de uma viagem (o novo caminho começa no próximo ponto). As ações só abrem para quem está no local.
4. Viajar gasta tempo real e stamina: 1,5 por minuto de viagem, máximo 100, recupera 1 a cada 5 minutos.
5. No caminho, um treinador ainda não vencido pode interceptar (55% por ponto). A viagem congela até lutar ou dar a volta (10 de stamina).
6. Cada treinador só pode ser vencido uma vez. Quem perde pode tentar de novo.
7. Vida e estados (veneno, queimadura, congelamento, sono, paralisia) ficam depois da luta. Só itens do modo ou o Centro Pokémon curam.
8. Mochila: 12 espaços, usável em qualquer lugar. Baú e troca de time: só em Centros Pokémon.
9. Vasculhar um local custa 8 de stamina e pode ser repetido a cada 12 horas.
10. Trocas entre jogadores só dentro de cidades, com itens e moedas do modo: montar, travar, confirmar. Hoje o outro lado é simulado.
11. A aba Objetivos mostra líder atual, treinadores que faltam, itens-chave e áreas. Nomes de locais levam a câmera até eles.

## Regiões

Kanto vem primeiro. Johto abre com as 8 insígnias de Kanto, e Hoenn com as 8 de Johto. Cada região conta as próprias insígnias e áreas; time, mochila, moedas, itens-chave e stamina são os mesmos em todas.

| Ligação | Tempo | Custo |
| --- | --- | --- |
| Portão da Liga: Viridian e New Bark | 45 min | grátis |
| Trem Magnético: Saffron e Goldenrod | 10 min | 80 moedas |
| S.S. Aqua: Vermilion e Olivine | 25 min | 60 moedas |
| Navio para Hoenn: Olivine e Littleroot | 60 min | 100 moedas |

O destino precisa estar fora da névoa. Entre regiões não se gasta stamina, ninguém intercepta e não dá para mudar de rumo. Em "Ferramentas de teste", "Ir para" leva direto a qualquer região.

| Região | Líderes, na ordem | Destino final |
| --- | --- | --- |
| Johto | Falkner, Bugsy, Whitney, Morty, Chuck, Jasmine, Pryce, Clair | Red, no Mt. Silver |
| Hoenn | Roxanne, Brawly, Wattson, Flannery, Norman, Winona, Tate e Liza, Juan | Wallace, na Liga de Hoenn |

As condições de cada líder de Johto e Hoenn estão em `johto.ts` e `hoenn.ts`.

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
| Power Plant | Mascote de Água |
| Ilex Forest (Johto) | Facão, ou mascote Planta ou Inseto |
| Rota 36 (Johto) | Regador, ou mascote de Água |
| Ice Path (Johto) | Casaco térmico, ou mascote Fogo ou Gelo |
| Atalho da Dark Cave (Johto), Granite Cave (Hoenn) | Lanterna, ou mascote Elétrico ou Fogo |
| Rota 111 e Rusturf Tunnel (Hoenn) | Picareta, ou mascote Lutador ou Pedra |
| Deserto (Hoenn) | Óculos de areia, ou mascote Terra, Pedra ou Metal |
| Rota 120 (Hoenn) | Detector, ou mascote Psíquico ou Fantasma |
| Rotas de mar | Mascote de Água, ou barco (7h–9h, 12h–14h, 18h–22h de Brasília, 40 moedas) |

## Arquivos

- `src/lib/world-map/kanto.ts`, `johto.ts`, `hoenn.ts`: tudo de cada região (líderes, treinadores, lojas, áreas, bloqueios, prédios, moradores, falas, informações).
- `src/lib/world-map/content.ts`: o que vale para todas (itens, preços, ligações entre regiões, horários, stamina).
- `src/lib/world-map/kit.ts`: tipos e atalhos para escrever uma região.
- `src/lib/world-map/game.ts`: regras. `act(save, ação, contexto)` é pura, para rodar no servidor depois.
- `src/lib/world-map/battle.ts`: luta, usando o motor da Liga com habilidades e o replay dela. O motor ganhou a opção `startingStatus`, usada só aqui.
- `src/lib/world-map/map.test.ts`: `npx tsx src/lib/world-map/map.test.ts` joga o modo inteiro.
- `scripts/build-world-map.mjs kanto|johto|hoenn|arte`: gera os mapas (`public/mundo/<região>`, `src/world-data/<região>/map.json`) ou as pessoas, líderes e insígnias. Fontes: Kanto de pret/pokefirered, Hoenn de pret/pokeemerald, Johto de evilchinesefood/PKMN-World (jogo de fãs, sem versão oficial em GBA).

## Antes de abrir aos jogadores

- Gravar o progresso no banco e rodar ações e lutas no servidor. Hoje o navegador decide tudo e dá para trapacear.
- Trocar os treinadores de exemplo por jogadores reais, inclusive na mesa de troca (reserva e confirmação no servidor).
- Tirar os mascotes de exemplo (`samples.ts`) e as ferramentas de teste.
- Decidir sobre a arte: mapas, personagens e líderes vêm dos jogos da Nintendo, e o mapa de Johto também é trabalho de fãs. Nada tem licença para uso público.
- Rever o equilíbrio com mascotes reais da Temporada 2.

## Ideias

- Bicicleta em Cerulean: viagens mais rápidas.
- Desafio amistoso entre jogadores no mesmo ponto.
- Clima por área e por dia, mudando rotas e itens encontrados.
- Tabuleiro de missões nas cidades (entregas entre pontos).
