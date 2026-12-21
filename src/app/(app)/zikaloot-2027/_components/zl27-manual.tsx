import type { Zl27View } from "./zl27-client";
import { ItemArt } from "./zl27-scratch";

const fmt = (ms: number) => new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Block({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-2xl bg-white/5 px-4 py-3 open:bg-white/[.08]" open>
      <summary className="cursor-pointer list-none font-bold text-amber-100">
        <span className="mr-2">{icon}</span>{title}
        <span className="float-right text-indigo-300 transition group-open:rotate-180">▾</span>
      </summary>
      <div className="mt-2 space-y-1.5 text-sm leading-relaxed text-indigo-50/90">{children}</div>
    </details>
  );
}

export function Zl27Manual({ view }: { view: Zl27View }) {
  const t = view.ticket;
  const objectives = view.objectives.length;
  return (
    <section id="regras" className="zl27-glass rounded-3xl p-5">
      <h2 className="mb-1 text-xl font-black">📖 Como funciona a {view.eventName}</h2>
      <p className="mb-4 text-sm text-indigo-200/80">Leia com atenção: estas são as regras oficiais do evento. Todos os horários são de Brasília.</p>
      <div className="space-y-2">
        <Block icon="📅" title="Datas e sorteios">
          <p>• O evento começa em <b>{fmt(view.startMs)}</b>. O 1º sorteio é às <b>{fmt(view.startMs + 2 * 3600_000)}</b>.</p>
          <p>• Há um sorteio <b>a cada 2 horas</b>, em horas pares (02:00, 04:00 … 22:00, 00:00), com o último em <b>{fmt(view.endMs)}</b>.</p>
          <p>• Cada sorteio tira <b>{view.drawCount} números diferentes</b> de {view.minNumber} a {view.maxNumber}, com gerador aleatório criptográfico do servidor. Ninguém escolhe os números.</p>
          <p>• Se alguém acertar os {view.drawCount} números, o <b>evento termina na hora</b>, antes da data final.</p>
        </Block>

        <Block icon={t.icon} title={`${t.plural}: como conseguir`}>
          <p>• O <b>{t.name}</b> é o item deste evento e só vale aqui. Não aparece na loja e não pode ser comprado nem trocado.</p>
          <p>• Todo jogador começa com <b>{view.welcomeTickets} {view.welcomeTickets === 1 ? t.name : t.plural} de boas-vindas</b>.</p>
          <p>• Você ganha <b>1 {t.name} por objetivo diário</b>, até <b>{objectives} por dia</b>:</p>
          <ul className="ml-5 list-disc">{view.objectives.map((o) => <li key={o.key}>{o.icon} {o.label}</li>)}</ul>
          <p>• Os objetivos renovam à <b>meia-noite</b>. Depois de cumprir um, toque em <b>Resgatar</b> para receber o {t.name}. Objetivo não resgatado no dia é perdido.</p>
          <p>• {t.plural} acumulam até o fim do evento. Os que sobrarem no final <b>não valem mais nada</b>.</p>
        </Block>

        <Block icon="🎯" title="Como apostar">
          <p>• Escolha <b>{view.pickCount} números</b> de {view.minNumber} a {view.maxNumber} (ou use a Surpresinha) e confirme. Isso gasta <b>1 {t.name}</b>.</p>
          <p>• A aposta vale para o <b>próximo sorteio</b> e fecha no horário dele.</p>
          <p>• <b>Só 1 {t.name} por sorteio</b> para cada jogador. Assim todo mundo concorre com a mesma chance em cada rodada, não importa quantos {t.plural} tenha.</p>
          <p>• A aposta não pode ser desfeita nem alterada depois de confirmada.</p>
        </Block>

        <Block icon="🎁" title="Prêmios por acertos">
          <p>• Você recebe o prêmio da faixa que acertou (só da maior, não acumula faixas):</p>
          <ul className="ml-5 list-disc">
            {view.prizes.map((p) => (
              <li key={p.hits}><b>{p.hits} acerto{p.hits > 1 ? "s" : ""} · {p.name}:</b> {p.rewards.map((r) => r.label).join(" + ") || "—"} <span className="text-indigo-300/80">(1 em {p.odds.toLocaleString("pt-BR")})</span></li>
            ))}
          </ul>
          <p>• Os prêmios chegam na <b>Caixa de Presentes</b> logo após o sorteio. Abra a caixa para resgatar.</p>
          <p>• Se várias pessoas acertarem a mesma faixa, <b>todas</b> recebem o prêmio inteiro.</p>
        </Block>

        <Block icon="🎫" title="Raspadinha">
          <p>• Toda aposta vem com uma <b>raspadinha de 6 espaços</b>. Raspe com o dedo ou o mouse, ou use "Raspar tudo".</p>
          <p>• <b>3 símbolos iguais = você ganha aquele item</b>. Símbolos decorativos (🎈 🧦 🍪) nunca dão prêmio.</p>
          <p>• Chance de ganhar algo na raspadinha: <b>{view.scratch.winChancePct}%</b> por aposta. Itens que podem sair:</p>
          <ul className="ml-2 space-y-1">
            {view.scratch.pool.map((p) => {
              const it = view.scratch.items[p.id];
              return <li key={p.id} className="flex items-center gap-2"><ItemArt image={it.image} icon={it.icon} size={22} /> <span><b>{it.label}</b>{it.rewards.length > 1 && `: ${it.rewards.join(" + ")}`}</span> <span className="text-indigo-300/80">({p.chancePct.toFixed(1)}%)</span></li>;
            })}
          </ul>
          <p>• O resultado é definido quando você confirma a aposta. Raspar só revela. O prêmio vai para a Caixa de Presentes na hora, mesmo que você ainda não tenha raspado.</p>
        </Block>

        <Block icon="🌟" title="Prêmio de consolação">
          <p>• Se <b>ninguém acertar os {view.drawCount} números</b> até o último sorteio, acontece um sorteio de consolação logo depois dele.</p>
          <p>• Participa quem usou pelo menos <b>{view.eventDays} {t.plural}</b> no evento (um por dia de evento), em dias seguidos ou não.</p>
          <p>• Cada jogador elegível tem <b>exatamente uma chance</b>. Usar mais {t.plural} não aumenta sua chance.</p>
          <p>• Prêmio: <b>{view.consolationPrize.rewards.map((r) => r.label).join(" + ")}</b>.</p>
        </Block>

        <Block icon="⚖️" title="Regras gerais">
          <p>• Uma conta por pessoa. Contas duplicadas ou abuso de falhas podem ser desclassificadas e ter prêmios removidos.</p>
          <p>• Partidas de treino e testes do Desafio PvE não contam para os objetivos.</p>
          <p>• Em caso de instabilidade, os sorteios atrasados são feitos assim que o servidor volta, na ordem, sem perder apostas.</p>
          <p>• A organização pode ajustar prêmios antes do início do evento. Mudanças durante o evento serão avisadas.</p>
        </Block>
      </div>
    </section>
  );
}
