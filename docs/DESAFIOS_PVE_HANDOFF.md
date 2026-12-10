# Desafios PvE — handoff (protótipo admin-only)

Origem: "Proposta Desafios PVE.pdf" (sugestão dos jogadores). Rota: `/combates/desafios-pve`, só ADMIN de plataforma (nunca GM). Item de menu `adminOnly + platformAdminOnly + beta`.

## O que existe

| Parte | Onde |
|---|---|
| Regras puras e números de balanceamento | `src/lib/pve-challenge/config.ts` (`PVE_CONFIG`) + `pve-challenge.test.ts` |
| Banco / transações | `src/lib/pve-challenge/service.ts` |
| Server actions (gate admin) | `src/app/(app)/combates/desafios-pve/actions.ts` |
| UI | `.../desafios-pve/page.tsx`, `_components/pve-client.tsx` |
| Tabelas | `pve_challenge_accounts`, `pve_challenge_runs`, `pve_challenge_snapshots` (`prisma/migrations-manual/20261205_pve_challenges.sql`, aplicada à mão) |
| Mudança em código existente | `arena-z.ts`: `toArenaMascot` agora é `export`; novo `buildPveChallengeOpponent`. Arena Z não mudou de comportamento. |

Implementado: **Desafio de Resistência**, **Desafio Clones (ex-Doppelgänger)**, **Loja PvE** (moeda exclusiva, saldo persistente), **Itens de EXP I–IV**, caixas (tabelas de Johto: comum e rara).
**Não implementado:** Expedição de Combate (proposta 3). Plano: resolver ao coletar (timer on-access), simulação com `runArenaCombat` + seed, igual ao Rei do Rio.

## Decisões que cobrem lacunas do PDF

1. **Carga no banco:** uma luta por chamada, lock `pg_advisory_xact_lock('pve:<playerId>')`, nada em `arena_battles`. Guard anti duplo clique (`battles` conferido dentro do lock).
2. **Curva do inimigo:** +1 nível a cada 2 vitórias (teto +30) além do debuff do jogador (−2% a cada 2 desde 2026-12-07, teto −30%, atingido em 30 vitórias). Teto de 60 batalhas; ao chegar lá encerra sem taxa (`MAX`).
3. **Desistir também custa:** 10% do banco (derrota: 50% + equipe ao SUS).
4. **Economia:** saldo persistente + limite diário de moeda (1500). Item de EXP garantido ao encerrar, por faixa do banco final. Itens de EXP dão % do EXP do próximo nível (`expToNextLevel`).
5. **Clones (ex-Doppelgänger):** réplicas vêm das equipes escaladas por outros jogadores na **Liga Semanal** (`weekly_mascot_league_daily_teams`, últimos 7 dias, com as posturas salvas). Escolhida na faixa 0,6×–1,25× do poder do jogador, nunca a própria equipe. O nome do mascote aparece ("Réplica de <apelido>"); o dono só aparece no painel de debug. Sem equipe na faixa → bot reforçado ("reserva"), a run não trava. A tabela de snapshots foi removida.
6. **Debug (admin):** checkbox ao iniciar; ignora limite diário, não manda ao SUS, não paga moeda/item e mostra debuff, níveis extras, origem da réplica e níveis das duas equipes. Dá para começar na vitória N (ex.: 4 → próxima é Clones (ex-Doppelgänger)).
7. **Loja só fora da run.** Compra de caixa roda dentro da transação: se um item não existir, a moeda volta.

## Pontos em aberto / como testar

- Todos os números estão em `PVE_CONFIG`/`EXP_ITEMS`/`PVE_BOXES`; foram escolhidos por simulação offline grosseira (equipe nv60 sobrevive ~13 batalhas na mediana). Calibrar com times reais.
- Mascotes da run não ficam em `arenaState: ARENA` (evita mexer nos jobs da Arena); a trava é só "uma run ativa por jogador" + validação de `validateArenaMascots` no início. Se abrir ao público, travar também contra expedições/Arena durante a run.
- Botão "Liberar nova participação (teste)" marca as runs de hoje como `countsDaily=false`.
- Para abrir ao público: trocar o gate das actions/página, remover `adminOnly` do menu, avaliar o impacto na economia (ovos/caixas) e na carga de CPU/IO.
- Pendente de verificação manual: jogar uma run completa no navegador (admin) e conferir SUS ao perder.

## Atualização — UI nova (2026-12-05)

- Página reorganizada em abas (Desafios / Loja PvE / Histórico / Regras), com os dois modos em cartões separados e tema próprio (laranja = Resistência, fúcsia = Clones (ex-Doppelgänger)). Transições por keyframes CSS em `pve-ui.tsx` (respeitam `prefers-reduced-motion`).
- Escolha de equipe (`team-builder.tsx`): busca, ordenação, filtro por tipo e origem do ovo, paginação (12 por página), card com sprite (imagem customizada/shiny via `sprite.ts`), ovo, personalidade, tipos, atributos, postura, habilidade e bloqueio. Postura por mascote (`roles` na run), ordem = slot, ajuda de postura e análise de equipe reaproveitadas da Arena.
- Luta (`run-stage.tsx`): replay moderno padrão (`ModernReplayModal` + `buildModernReplay`), igual Arena/Liga, com sprites customizados no canvas. O resultado e o banco só aparecem depois que o replay fecha (anti-spoiler); botão "Rever replay".
- `MascotInfoTrigger` ganhou prop opcional `spriteUrl` (compatível com o uso antigo).
- Migração extra: `20261205c_pve_roles.sql` (coluna `roles`).
- Não há replay "clássico": só o moderno.

## Atualização 2026-12-06 (rodada de feedback)
- **Tentativa só ao encerrar:** `startRun` conta runs `ENDED` do dia; `settle` grava `dayKey` = dia do encerramento. Run em andamento não consome nada e não acumula entre dias.
- **EXP sem banco:** compra de EXP = comprar+usar no mesmo passo (`buyExpItem(tier, mascotId)`); o item garantido do fim da run fica pendente e **bloqueia nova run** até ser distribuído (`PendingExp`). Moedas ainda sobram entre dias (limite 1500/dia). Decisão em aberto: moeda guardada também vira EXP depois.
- **Clones:** prévia do próximo clone (coluna `cloneNext`, sorteado uma vez), clone de elite a cada 15 (faixa de poder 1.0–1.6, +100 moedas), multiplicador +10%/clone vencido (teto +50%). Pool = todo o histórico da Liga Semanal (1500 equipes mais recentes).
- **SUS** igual à Arena Z (`healMascotsSus`), painel na tela inicial. **Relatório** da run (`fightLog`, `endSummary`): pontuação, dano/K.O. por mascote, moedas por luta, fechamento; histórico expansível.
- Migração: `prisma/migrations-manual/20261206_pve_report.sql` (aplicada). Botão "Como funciona?" (`how-to-modal.tsx`).

## Dificuldade (simulação 2026-12-06)
Simulado com equipes reais da Liga Semanal (17 equipes únicas, 25 runs cada, motor oficial com habilidades e debuff):
- **Resistência:** equipe fraca (Nv 43–49) mediana 9 vitórias; média (Nv 60–100) ≈ 26; topo (6× Nv 100) mediana ≈ 42, p90 ≈ 48–51, máx. 53 — ninguém completou as 60. Mantido como estava.
- **Clones (antes):** o 1º clone (batalha 5) era moeda no ar mesmo para o topo (~50% morriam com 4 vitórias) e o elite da 15 era um muro (quase todos caíam em 14).
- **Ajustes:** faixa de poder do clone progressiva (0.45–0.85 no 1º, +0.05/+0.08 por clone vencido, teto 0.8–1.25); elite a cada 20 (faixa 0.85–1.2); bot reserva reforçado só no elite e a partir do 3º clone.
- **Clones (depois):** equipe fraca mediana 9; média ≈ 19; topo mediana 19–24, p90 24–39, máx. 45. A prévia permite recuar antes de cada clone.
- **Suporte no relatório:** `support.ts` (guardião/defensor/sobrevivente = dano evitado, curandeiro = cura, encorajador = bônus ao dano dos aliados, leal = pontos fixos, debuffs aplicados = 20 pts por 1%). Parte é estimada a partir de bônus passivos.


## Rodada 2026-12-07 (megas, EXP diário, ranking)
- **Megas:** equipe aceita no máx. 2 megas (`validateBattleDivision` LIMITED + `isMegaEvolvedMascot`); o construtor bloqueia o 3º e o servidor revalida em `startRun` (debug ignora).
- **EXP:** acabou o item garantido no fim da run e o "EXP pendente". Cada item de EXP é comprado **1x/dia** (`expBoughtDay/expBoughtMask` na conta, bit = tier-1, conferido sob o lock). Moedas ficam guardadas sem validade, também para as caixas Johto. A migration converteu itens pendentes antigos em moedas pelo preço de loja.
- **Time:** 6 mascotes por página (2 colunas).
- **Ranking:** aba "Ranking" (`getPveRanking`): melhor run por jogador, top 20, filtro por modo; mostra batalha alcançada, vitórias, clones, e pontos por mascote (dano, suporte, K.O.). `PveChallengeRun.score` é gravado no `settle` (0 em debug/treino); `runScore` mora em `support.ts`.
- **Balanceamento:** referência passa a ser equipe de 6 mascotes Nv 100; a simulação anterior (topo Nv 100) não foi refeita com o limite de megas. Como Nv 100 não ganha EXP, o valor das moedas para esse público está nas caixas (1500/4000); observar o teto de 1500/dia.
- Migration: `prisma/migrations-manual/20261207_pve_daily_exp_ranking.sql` (aplicada).

### Ajustes 2026-12-07 (2ª parte)
- Debuff passou a cada **2** vitórias (teto −30% agora em 30 vitórias): run mais dura em runs longas; reavaliar com dados.
- Tag "LIMITADO · máx. 2 megas" no topo; filtro de tipos em pt-br (`TYPE_LABELS_PT`).
- Relatório: "Moedas por batalha" virou lista horizontal com nº, nome, moedas e debuff escritos em cada barra (sem tooltip).
- Histórico: pill "🏳️ Desistiu após N vitórias" / "💀 Derrotado na batalha N" / "🏆 Completou".
- Run de treino pede confirmação antes de iniciar.
- Montagem: bloqueia mascote no Refúgio/Laços (`routine ACTIVE`), em expedição e em cooldown da Arena (mesmas regras do `validateArenaMascots`).
- Habilidades: `AbilityAllocator` na montagem (escolha + prioridade). Guardadas em `PveChallengeRun.abilities` ({picks, order}) e usadas em `fightNext` via `buildTrainingAbilityPlan(members, order)`; não altera a escolha salva no mascote.
- Teto do debuff subiu para **-40%** (atingido em 40 vitórias). Habilidades da equipe saíram da coluna lateral e ocupam uma seção de largura total na montagem. Lista de batalhas do relatório paginada (10 por página).
- Economia: a partir de 10/12/2026 (BRT) moedas de vitória x0,75 (`PVE_CONFIG.coinNerf`); teto diário (1500) e preços da loja inalterados.
- Replay: agora há o clássico (mesmo da Arena Z, `BattleAnimationModal` exportado) e o moderno, com troca na hora; o padrão segue a preferência do perfil (`zc:replayStyle`). Mobile: textos 9–11px sobem de escala via media query em `PveStyles`; lista de batalhas do relatório rola na horizontal.
- 2026-12-10: caixas Johto dobraram (3000/8000) e o fator de moedas caiu de 0,75 para 0,60 (mais -20%, total -40% sobre o original), via `PVE_CONFIG.coinNerf`.
