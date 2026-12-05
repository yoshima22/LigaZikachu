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
2. **Curva do inimigo:** +1 nível a cada 2 vitórias (teto +30) além do debuff do jogador (−2% a cada 3, teto −30%). Teto de 60 batalhas; ao chegar lá encerra sem taxa (`MAX`).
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
