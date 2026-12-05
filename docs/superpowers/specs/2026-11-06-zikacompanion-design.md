# ZikaCompanion — desenho aprovado para implementação

## Intenção

Criar um companion para Windows que se autentica na conta Liga Zikachu e avisa, no momento certo, que expedições terminaram e que equipes da Arena Z podem atacar de novo ou ser retiradas. O valor é impedir a perda de timing sem exigir que o jogador deixe o jogo aberto.

O companion é um mascote 2D solto na área de trabalho: uma camada transparente, sem moldura e sempre acima de outras janelas. Ele passeia, fica ocioso e exibe um balão curto com som quando houver um evento relevante. Para o estudo inicial, os assets podem usar Pokémon como placeholders; a arquitetura deve permitir substituí-los por mascotes autorais depois.

## Objetivos

- Login seguro usando a conta existente da Liga Zikachu.
- Mostrar somente um mascote escolhido entre os que pertencem ao jogador.
- Receber eventos do servidor para expedição concluída, equipe apta para novo ataque e equipe elegível para sair da Arena Z.
- Manter o mascote visível por cima de outros aplicativos sem bloquear uso do desktop.
- Animar os estados `idle`, `walk`, `alert` e `celebrate`; tocar áudio configurável quando necessário.
- Abrir a página relevante do jogo ao clicar em um balão de alerta.
- Permitir pausar, silenciar, alterar tamanho/monitor e fechar pelo menu de contexto.

## Fora de escopo na primeira versão

- Companion Android em overlay; Android permanece como canal de push convencional e será uma fase separada.
- Automação ou interação com a janela do jogo.
- Distribuição na Microsoft Store, sincronização de assets e múltiplos companions simultâneos.
- Assets finais licenciados ou autorais.

## Restrições e decisões

- Alvo: Windows 10/11 x64.
- Novo executável WPF em .NET 8; o `windows-transmitter` existente é WinForms e será preservado, sem conversão ou dependência.
- Janela WPF transparente, borderless, `Topmost`; alterna para click-through durante a caminhada e volta a receber cliques sobre o mascote e o balão.
- O aplicativo não fica na barra de tarefas; o ícone de bandeja dá acesso ao menu e recupera o companion se ele sair da tela.
- A conta será ligada por fluxo de autorização iniciado no companion (browser do sistema); credenciais nunca são armazenadas pelo companion. Tokens revogáveis ficam protegidos no Windows Credential Manager/DPAPI.
- Eventos são definidos no backend da Liga Zikachu. O servidor decide se o jogador deve ser notificado e aplica preferências/cooldown, em vez de o desktop tentar inferir estado por polling.

## Abordagens consideradas

1. **WPF/.NET nativo (escolhida):** melhor suporte a janela transparente, composição, tray icon, áudio e comportamento de overlay; consumo baixo. Requer projeto novo porque o transmissor atual usa WinForms.
2. **Electron:** permitiria reaproveitar frontend web, mas é mais pesado e menos adequado para uma camada persistente e click-through.
3. **Tauri:** eficiente, porém adicionaria Rust e uma nova cadeia de ferramentas sem ganho claro para este primeiro companion.

## Arquitetura proposta

```text
Servidor Liga Zikachu
  ├─ detecta término/mudança de estado
  ├─ aplica preferências e cooldown
  └─ entrega evento autenticado ──► conexão persistente do ZikaCompanion

ZikaCompanion (WPF)
  ├─ sessão: login, token seguro, reconexão
  ├─ estado da conta: lista de mascotes e mascote selecionado
  ├─ roteador de eventos: deduplicação e fila curta
  ├─ overlay: caminhada, idle, alertas e balões
  ├─ áudio: volume, seleção e modo silencioso
  └─ tray menu: pausar, preferências, trocar mascote, sair
```

### Contratos de backend necessários

- `POST /api/companion/device-authorizations`: começa a vinculação de um desktop e retorna URL de autorização.
- `POST /api/companion/device-authorizations/{id}/exchange`: troca a aprovação por access token curto e refresh token revogável.
- `GET /api/companion/profile`: entrega mascotes disponíveis e preferências atuais.
- Canal autenticado de eventos (SSE é a escolha inicial): entrega `eventId`, `type`, `createdAt`, `title`, `message`, `deepLink`, `mascotId?`.
- `PATCH /api/companion/preferences`: atualiza mascote selecionado, áudio, categorias, silêncio e cooldown.

Eventos iniciais: `EXPEDITION_COMPLETED`, `ARENA_ATTACK_AVAILABLE`, `ARENA_EXIT_AVAILABLE`.

### Comportamento do overlay

- Caminhada lenta em uma faixa configurável da tela, pausa e muda direção nas bordas.
- Balão fica visível cerca de 8 segundos; eventos posteriores entram em fila e não empilham balões.
- O áudio toca uma vez por evento deduplicado; modo silencioso mantém apenas o balão.
- Eventos ocorridos durante pausa, horário silencioso ou desconexão são retidos localmente e, ao retorno, aparecem em um único resumo sem repetir um áudio para cada evento acumulado.
- Clique no balão abre o `deepLink` da Liga Zikachu no navegador; clique direito no mascote abre menu; arrastar reposiciona a faixa.
- Usuário pode fixar o mascote, reduzir movimento e definir horário de silêncio.

## Fases

1. Criar o projeto WPF isolado e um overlay local com animações placeholder, tray icon, menu e áudio de teste.
2. Criar APIs de vinculação, perfil e preferências no Next.js; expor eventos SSE protegidos.
3. Ligar companion ao backend e suportar os três eventos, deduplicação e deep links.
4. Empacotar instalador Windows, acrescentar diagnóstico de conexão e validar em mais de um monitor.

## Critérios de aceite

- Com navegador, jogo ou outro software em primeiro plano, o companion ainda fica visível, sem moldura e sem aparecer na barra de tarefas.
- Um evento de teste move o mascote ao estado de alerta, toca um som uma única vez e mostra o balão correto.
- O clique no alerta abre a rota do jogo vinculada ao evento.
- Fechar/silenciar/pausar e trocar de mascote funcionam sem novo login.
- O usuário consegue revogar o dispositivo na conta e o companion perde acesso imediatamente.

## Pontos a resolver na implementação

- Definir os formatos finais de sprite sheet e áudio, incluindo atribuição/licença dos placeholders.
- Confirmar o meio exato de push desktop (SSE como padrão; WebSocket caso o backend já tenha infraestrutura adequada).
- Definir se alertas de Arena Z devem disparar no instante em que ficam disponíveis ou alguns minutos antes, respeitando cada preferência.

## Piloto privado contra a Liga real

### Objetivo e limite

O próximo incremento conecta o executável local à Liga Zikachu de produção para um piloto privado. Não será criada página, botão, download, anúncio ou configuração disponível aos jogadores. O backend terá endpoints privados, ativados somente quando `ZIKACOMPANION_PILOT_ENABLED=true`; cada vinculação exige que o `userId` esteja na allowlist `ZIKACOMPANION_PILOT_USER_IDS`.

### Vinculação e revogação

- O companion abre o navegador do sistema em uma URL da própria Liga que mostra uma tela mínima de aprovação, apenas para uma conta já autenticada.
- O fluxo usa um código de dispositivo de uso único, válido por 10 minutos. O desktop consulta o status no intervalo informado pelo servidor e troca o código aprovado por access token de 15 minutos e refresh token opaco rotativo de 30 dias.
- Nunca há campo de senha nem WebView no companion. Só hashes de refresh tokens são persistidos; o token local é protegido por DPAPI.
- A revogação marca o dispositivo como revogado, invalida seus refresh tokens e encerra a SSE autenticada no máximo no próximo heartbeat de 30 segundos.

### Eventos e notificações

O servidor cria e guarda eventos deduplicados para os dispositivos vinculados do piloto, depois de aplicar as preferências existentes e cooldown. A SSE autenticada faz replay por `Last-Event-ID` após reconexão.

Eventos da primeira versão: `EXPEDITION_COMPLETED`, `ARENA_ATTACK_AVAILABLE`, `ARENA_EXIT_AVAILABLE`, `WEEKLY_LEAGUE_REMINDER`, `LEAGUE_EVENT_UPDATE`, `RUSH_UPDATE` e `PUSHUP_RECEIVED` (espelho de uma notificação interna/push já produzida pelo servidor). Cada evento contém `eventId`, título, texto, rota profunda e uma lista de ações permitidas.

Os alertas são reativos ao evento real, nunca antecipados: ataque registrado/estado da Arena alterado, expedição concluída, ou atualização publicada de Liga semanal, Liga/Rush e pushup. O piloto não agenda lembretes prévios.

### Ações no companion

- Sempre segura: `OPEN_DEEP_LINK`, abre a rota da Liga no navegador.
- Permitida com confirmação local: `COLLECT_EXPEDITION` e `CONFIRM_WEEKLY_LEAGUE`; o balão mostra o botão, explica a ação e pede confirmação antes do POST.
- Fora do piloto: iniciar combate, atacar, retirar time da Arena, gastar moeda/item ou alterar elenco. Esses eventos só abrem a rota correspondente.
- A API de ação valida token, allowlist, propriedade da entidade e estado atual no servidor; é idempotente por `eventId + actionId`.

### Observabilidade e aceite

- Logs de servidor registram somente ID do dispositivo/evento/resultado, nunca token ou conteúdo sensível.
- Um usuário allowlisted consegue vincular, receber um evento real/replay e revogar o desktop; usuários fora da allowlist recebem `404` indistinguível de recurso inexistente.
- O companion exibe ações recebidas somente se pertencem à allowlist definida pelo cliente e pelo servidor; uma ação inválida nunca é executada.
