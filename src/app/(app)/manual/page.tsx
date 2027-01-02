import { BookOpen } from "lucide-react";
import { GLOSSARY } from "@/lib/glossary";
import { getAppSession } from "@/lib/session";
import { isAdmin } from "@/lib/auth/permissions";
import { getManualContent } from "@/lib/manual-content";
import { EditableText } from "./_components/EditableText";
import { QuickGuide } from "./_components/quick-guide";
import { CombatRoleHelpButton } from "@/components/combat-role-help";
import { COMBAT_ROLE_OPTIONS } from "@/lib/combat-roles";
import { ABILITIES } from "@/lib/abilities/data.generated";
import { buildTrainingManualCopy } from "@/lib/training-milestones";
import {
  PERSONALITY_DESIGN,
  STAT_LABEL,
  DEBUFF_RESISTANCE,
  ROLE_EFFECT_ATTRIBUTES,
} from "@/lib/personality-design";
import {
  EXP_REWARDS,
  RARE_SWEET_EXP_MULTIPLIER,
  TRAINING_EXP_MULT,
  expForLevel,
  getExpeditionEggRarityChances,
  getExpeditionOdds,
  totalExpForLevel,
} from "@/lib/mascot-data";

function Section({
  id,
  title,
  emoji,
  children,
}: {
  id: string;
  title: string;
  emoji: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="rounded-2xl border border-border bg-slate-950/60 p-6 space-y-4 scroll-mt-6"
    >
      <h2 className="flex items-center gap-2 text-base font-bold text-[#FFCB05]">
        <span>{emoji}</span> {title}
      </h2>
      {children}
    </section>
  );
}

function Sub({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
      {children}
    </div>
  );
}

function Table({
  headers,
  rows,
}: {
  headers: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-border">
            {headers.map((h) => (
              <th
                key={h}
                className="text-left px-3 py-2 text-slate-400 font-semibold whitespace-nowrap"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={i}
              className="border-b border-border/40 hover:bg-slate-900/30"
            >
              {row.map((cell, j) => (
                <td
                  key={j}
                  className="px-3 py-2 text-slate-300 whitespace-nowrap"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[#FFCB05]/20 bg-[#FFCB05]/5 px-3 py-2 text-xs text-slate-400">
      <span className="text-[#FFCB05] font-semibold">ℹ </span>
      {children}
    </div>
  );
}

// Tabelas de expedição calculadas pelas mesmas funções do jogo.
const EXPEDITION_LABELS = [
  ["30min", "30 min"],
  ["1h", "1 hora"],
  ["3h", "3 horas"],
  ["6h", "6 horas"],
] as const;
const pct = (value: number) => (value > 0 ? `~${Math.round(value)}%` : "0%");
const exampleOdds = (mode: "STANDARD" | "ITEMS", duration: (typeof EXPEDITION_LABELS)[number][0]) =>
  getExpeditionOdds({ duration, mode, level: 10, instinct: 10 });
const coinRange = (duration: (typeof EXPEDITION_LABELS)[number][0], level: number) => {
  const odds = getExpeditionOdds({ duration, mode: "STANDARD", level, instinct: 10 });
  return `${odds.coinMin}–${odds.coinMax} ZC`;
};
const eggQuality = (duration: (typeof EXPEDITION_LABELS)[number][0], luck: number) =>
  getExpeditionEggRarityChances(duration, luck)
    .filter((chance) => chance.pct > 0)
    .map((chance) => `${chance.label} ${Math.round(chance.pct)}%`)
    .join(" · ");

const EXP_LEVEL_RANGES = [
  { label: "Níveis 2–25", start: 2, end: 25 },
  { label: "Níveis 26–50", start: 26, end: 50 },
  { label: "Níveis 51–75", start: 51, end: 75 },
  { label: "Níveis 76–100", start: 76, end: 100 },
] as const;

const formatExp = (value: number) =>
  new Intl.NumberFormat("pt-BR").format(value);

function ExpProgressionTable() {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {EXP_LEVEL_RANGES.map((range, index) => (
        <details
          key={range.label}
          open={index === 0}
          className="group rounded-xl border border-border bg-slate-950/50"
        >
          <summary className="cursor-pointer select-none px-3 py-2 text-xs font-semibold text-slate-200 marker:text-[#FFCB05]">
            {range.label}
          </summary>
          <div className="max-h-80 overflow-y-auto border-t border-border/60">
            <Table
              headers={["Nível alcançado", "EXP necessária", "Total acumulado"]}
              rows={Array.from(
                { length: range.end - range.start + 1 },
                (_, offset) => {
                  const level = range.start + offset;
                  return [
                    level,
                    formatExp(expForLevel(level)),
                    formatExp(totalExpForLevel(level)),
                  ];
                },
              )}
            />
          </div>
        </details>
      ))}
    </div>
  );
}

export default async function ManualPage() {
  const session = await getAppSession();
  const admin = session?.user ? isAdmin(session.user.role) : false;
  const c = await getManualContent();
  const trainingManual = buildTrainingManualCopy();

  const tocSections = [
    { id: "mascotes", label: "Mascotes & EXP" },
    { id: "evolucoes", label: "Evoluções" },
    { id: "interacoes", label: "Interações" },
    { id: "lacos", label: "Laços & Refúgio" },
    { id: "expedicoes", label: "Expedições" },
    { id: "itens", label: "Itens & Buffs" },
    { id: "atributos-combate", label: "Atributos & Combate" },
    { id: "posturas", label: "Posturas" },
    { id: "personalidades", label: "Personalidades" },
    { id: "habilidades", label: "Habilidades" },
    { id: "arena-draft", label: "Arena Draft" },
    { id: "laboratorio-analise", label: "Lab & Análise" },
    { id: "arena", label: "Arena Z (PvP/PvE)" },
    { id: "economia", label: "Economia & ZikaCoins" },
    { id: "bazar", label: "Bazar" },
    { id: "tcg", label: "Partidas TCG" },
    { id: "torneios", label: "Torneios & Insígnias" },
    { id: "apoiador", label: "Passe Apoiador" },
  ];

  function ET(key: string, className?: string) {
    if (!admin) return <p className={className}>{c[key]}</p>;
    return <EditableText textKey={key} value={c[key]} className={className} />;
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div>
          <h1 className="font-pixel text-base text-[#FFCB05] flex items-center gap-2">
            <BookOpen size={18} /> Manual da Liga Zikachu
          </h1>
          <p className="text-xs text-slate-500">
            Referência completa dos sistemas do jogo.
            {admin && (
              <span className="ml-2 text-[#FFCB05]">
                ✎ Passe o mouse sobre os textos para editar.
              </span>
            )}
          </p>
        </div>
      </div>

      <QuickGuide />

      {/* Índice */}
      <nav className="rounded-2xl border border-border bg-slate-950/60 p-4">
        <p className="text-xs font-semibold text-slate-400 mb-3 uppercase tracking-wider">
          Índice
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
          {tocSections.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="rounded-lg px-2 py-1.5 text-xs text-slate-400 hover:text-[#FFCB05] hover:bg-[#FFCB05]/5 transition-colors"
            >
              → {s.label}
            </a>
          ))}
        </div>
      </nav>

      {/* ── 1. Mascotes & EXP ──────────────────────────────────────────────── */}
      <Section id="mascotes" title="Mascotes & EXP" emoji="⚡">
        <Sub title="Como o EXP funciona">
          {ET("mascotes.intro", "text-xs text-slate-400")}
          <p className="text-xs text-slate-500">
            A tabela mostra quanto é necessário para alcançar cada nível e o
            total acumulado desde o nível 1. Abra cada faixa para consultar até
            o nível 100.
          </p>
          <ExpProgressionTable />
        </Sub>

        <Sub title="Fontes de EXP (base, sem bônus)">
          <Table
            headers={["Atividade", "EXP base"]}
            rows={[
              [
                "Partida TCG jogada (companheiro equipado)",
                EXP_REWARDS.MATCH_PLAYED,
              ],
              [
                "Bônus adicional por vitória TCG",
                `+${EXP_REWARDS.MATCH_WIN} (vencedor recebe ${EXP_REWARDS.MATCH_PLAYED + EXP_REWARDS.MATCH_WIN} no total)`,
              ],
              [
                "Deck submetido à semana (companheiro equipado)",
                EXP_REWARDS.DECK_SUBMITTED,
              ],
              ["Brincar", `${EXP_REWARDS.PLAY_WITH} + 3 a cada 10 níveis`],
              ["Acariciar", `${EXP_REWARDS.PET} + 1 a cada 10 níveis`],
              [
                "Comida",
                `${EXP_REWARDS.FEED_FOOD} (antes de personalidade e bônus)`,
              ],
              [
                "Doce",
                `${EXP_REWARDS.FEED_SWEET} (antes de personalidade e bônus)`,
              ],
              [
                "Doce Raro",
                `${EXP_REWARDS.FEED_SWEET * RARE_SWEET_EXP_MULTIPLIER} (${RARE_SWEET_EXP_MULTIPLIER} doces)`,
              ],
              [
                "Expedição Padrão — 30 min / 1 h / 3 h / 6 h",
                "25 / 60 / 160 / 350, antes dos bônus",
              ],
              [
                "Expedição de Treino — 30 min / 1 h / 3 h / 6 h",
                `${EXP_REWARDS.EXPEDITION * TRAINING_EXP_MULT["30min"]} / ${EXP_REWARDS.EXPEDITION * TRAINING_EXP_MULT["1h"]} / ${EXP_REWARDS.EXPEDITION * TRAINING_EXP_MULT["3h"]} / ${EXP_REWARDS.EXPEDITION * TRAINING_EXP_MULT["6h"]}, antes dos bônus`,
              ],
            ]}
          />
          <p className="text-[11px] leading-relaxed text-slate-500">
            “Base” é o valor antes de posição, nível, personalidade, relações,
            itens e eventos. Expedições também aplicam bônus de nível, aliados,
            rivais e outros efeitos ativos.
          </p>
        </Sub>

        <Sub title="Multiplicadores de EXP por posição">
          <Table
            headers={["Posição", "Multiplicador"]}
            rows={[
              ["Companheiro Ativo (equipado)", "×1.5 em interações"],
              ["Equipe Favorita (favorito)", "×1.25 em interações"],
              ["Banco (não favorito)", "×1.0 em interações"],
              ["Expedições", "Sem redução por posição"],
            ]}
          />
        </Sub>

        <Note>{ET("mascotes.pos.note", "inline")}</Note>
      </Section>

      {/* ── 2. Evoluções ──────────────────────────────────────────────────── */}
      <Section id="evolucoes" title="Evoluções" emoji="🥚">
        <Sub title="Como evoluir">
          {ET("evolucoes.intro", "text-xs text-slate-400")}
        </Sub>
        <Sub title="Ovos — como obter e chocar">
          {ET("evolucoes.eggs", "text-xs text-slate-400 mb-2")}
          <Table
            headers={["Tipo de Ovo", "Pool"]}
            rows={[
              ["Ovo Comum", "Pokémon comuns de todas as gerações"],
              ["Ovo Raro", "Pokémon raros de todas as gerações"],
              ["Ovo Especial", "Pokémon épicos e lendários"],
              ["Ovo Gen 1–9", "Pokémon específicos da geração"],
              ["Ovo de Evento", "Pokémon sazonais ou especiais. Mascotes nascidos dele têm 35% de chance de vir com +3 a +6 em um atributo aleatório (não é garantido). O bônus é fixo e permanece mesmo após usar a Pena Arco-Íris."],
              ["Ovo Celestial", "Exclusivo dos banners de invocação — atributos 23~30, a melhor pool do jogo. Não é vendido na ZikaShop nem sai nos slots do Bazar."],
            ]}
          />
        </Sub>
        <Note>{ET("evolucoes.note", "inline")}</Note>
      </Section>

      {/* ── 3. Interações ─────────────────────────────────────────────────── */}
      <Section id="interacoes" title="Interações com Mascotes" emoji="🐾">
        <Sub title="Ações disponíveis">
          <Table
            headers={["Ação", "EXP base", "Felicidade", "Cooldown"]}
            rows={[
              ["Brincar", "25 + 3 por faixa", "8 + 2 por faixa", "45 min"],
              ["Acariciar", "10 + 1 por faixa", "5 + 1 por faixa", "25 min"],
              ["Alimentar — Comida", 15, "+25", "2 h"],
              ["Alimentar — Doce", 35, "+35", "2 h"],
              ["Alimentar — Doce Raro", 280, "+35", "2 h"],
            ]}
          />
          <p className="text-[11px] text-slate-500">
            Cada faixa são 10 níveis completos do mascote.
            Personalidades podem alterar EXP, felicidade ou aceitação da
            interação.
          </p>
        </Sub>
        <Sub title="Bônus social (aliados e rivais)">
          {ET("interacoes.social", "text-xs text-slate-400")}
          <Table
            headers={["Relação", "Bônus de EXP"]}
            rows={[
              ["1 amizade ativa", "+5%"],
              ["2 ou mais amizades ativas", "+10%"],
              ["Possui Super Amigo", "+10% adicional"],
              ["Possui rival", "+5%"],
              ["Possui Rival Direto", "+10% no lugar dos +5%"],
              ["Limite combinado", "+25%"],
            ]}
          />
        </Sub>
        <Note>{ET("interacoes.note", "inline")}</Note>
      </Section>

      <Section id="lacos" title="Laços & Refúgio" emoji="♥">
        <Sub title="Como as relações funcionam">
          <p className="text-xs leading-5 text-slate-400">
            Cada direção da relação vai de −100 a +100: o que um mascote sente
            pode não ser correspondido. Você gerencia no máximo 10 vínculos por
            mascote; não existe fila oculta para preencher automaticamente uma
            vaga. Iniciar um afastamento abre um prazo de 24 horas e, quando
            concluído, remove completamente a relação dos dois lados.
          </p>
          <Table
            headers={[
              "Nível",
              "Pontuação",
              "Na mesma equipe",
              "Em equipes opostas",
            ]}
            rows={[
              [
                "Super Amigo",
                "+80 a +100",
                "+3% dano e −3% dano recebido",
                "−10% no primeiro golpe direto entre eles",
              ],
              [
                "Amigo",
                "+40 a +79",
                "+2% dano e −2% dano recebido",
                "−5% no primeiro golpe direto entre eles",
              ],
              ["Colega", "+15 a +39", "+1% dano", "Sem efeito direto"],
              ["Conhecido", "−14 a +14", "Sem efeito", "Sem efeito"],
              [
                "Rival",
                "−15 a −49",
                "+2% dano",
                "+3% de dano um contra o outro",
              ],
              [
                "Inimigo",
                "−50 a −79",
                "+4% dano e +2% dano recebido",
                "+5% de dano um contra o outro",
              ],
              [
                "Nêmesis",
                "−80 a −100",
                "+7% dano e +4% dano recebido",
                "+8% nos 3 primeiros golpes diretos",
              ],
            ]}
          />
          <Note>
            Os efeitos são simétricos para a dupla. Várias amizades não somam
            entre si, e várias rivalidades também não: vale a mais forte de cada
            família enquanto o parceiro relacionado estiver lutando. Amizade e
            rivalidade podem atuar juntas, sem esconder nenhuma dupla presente.
            A abertura revela os vínculos e o botão “Laços” permite consultar
            todos durante o replay.
          </Note>
        </Sub>

        <Sub title="Espaços públicos do Refúgio">
          <Table
            headers={["Local", "Foco", "Recursos próprios"]}
            rows={[
              [
                "Horta",
                "Cooperação, cuidado e disputas pela colheita",
                "Frutinha da Partilha · Erva Apaziguadora",
              ],
              [
                "Campo de Treino",
                "Parcerias, desafios e rivalidades",
                "Ficha de Revanche · Faixa de Treino em Dupla",
              ],
              [
                "Área de Descanso",
                "Cuidado, reconciliação e ensino",
                "Almofada Compartilhada · Chá de Boa-Noite",
              ],
              [
                "Pátio",
                "Brincadeiras, encontros e grupos",
                "Brinquedo de Pátio · Convite Ilustrado",
              ],
            ]}
          />
          <p className="text-xs leading-5 text-slate-400">
            Cada jogador pode manter até 8 mascotes nos espaços públicos, no
            máximo 3 em uma mesma área. A troca de área tem recarga individual
            de 2 horas. Os ciclos e acontecimentos continuam no servidor mesmo
            sem alguém manter a página aberta.
          </p>
        </Sub>

        <Sub title="Momentos, grupos e itens">
          <p className="text-xs leading-5 text-slate-400">
            Momentos importantes apresentam decisões diferentes conforme local,
            personalidade, histórico e intensidade. Círculos de amizade
            favorecem cooperação e produção social; Clubes da Luta transformam
            rivalidades em desafios e recursos competitivos. Os itens ficam na
            Mochila de Laços e podem ser negociados entre jogadores no Bazar,
            mas não aparecem nas ofertas do Miauvadão.
          </p>
          <p className="text-xs leading-5 text-slate-400">
            A Bala de Mel continua levando a felicidade a 100 e pode criar uma
            amizade, respeitando o limite de 10 vínculos, ou abrir um evento
            social bônus. A nova amizade começa com 40 pontos de laço (Amigo) e
            nunca reduz os pontos que a dupla já tinha; o evento bônus é um
            evento comum de Laços e soma pontos normalmente.
          </p>
        </Sub>

        <Sub title="Disputa de afastamento">
          <Table
            headers={["Etapa", "Regra"]}
            rows={[
              [
                "Afastamento",
                "O iniciador abre 24 horas para encerrar completamente o vínculo.",
              ],
              [
                "Contestar",
                "O outro treinador tenta uma vez, com 50% de chance de cancelar imediatamente.",
              ],
              [
                "Amuleto de Promessa",
                "Pausa as horas restantes e, após 6 horas sem bloqueio, cancela o afastamento com 100% de chance.",
              ],
              [
                "Escudo do Desapego",
                "O iniciador remove o Amuleto, bloqueia outro e faz o prazo restante voltar a correr.",
              ],
              [
                "Conclusão",
                "Ao acabar o prazo restante, a relação é removida nos dois sentidos; as memórias continuam no histórico.",
              ],
            ]}
          />
          <Note>
            O site e o celular notificam os dois treinadores quando a disputa
            começa, quando um item é usado e quando o resultado é concluído.
          </Note>
        </Sub>

        <Sub title="Fome, estado emocional e doença">
          <p className="text-xs leading-5 text-slate-400">
            Um mascote só corre risco de adoecer quando está completamente
            faminto <strong className="text-white">e</strong> também triste
            (felicidade abaixo de 40) ou com raiva. Falta de carinho
            isoladamente não causa doença, e um mascote alimentado não adoece
            por negligência.
          </p>
          <Table
            headers={["Estado", "Efeito"]}
            rows={[
              [
                "Doente",
                "−40% em Força, Agilidade, Carisma, Instinto e Vitalidade; pode contagiar outros mascotes da conta",
              ],
              [
                "Antídoto",
                "Cura imediatamente a doença e interrompe a redução de atributos daquele mascote",
              ],
            ]}
          />
        </Sub>
      </Section>

      {/* ── 4. Expedições ─────────────────────────────────────────────────── */}
      <Section id="expedicoes" title="Expedições" emoji="🎒">
        <Sub title="Modos de expedição">
          <Table
            headers={["Modo", "Objetivo", "EXP", "Itens"]}
            rows={[
              [
                "Padrão (STANDARD)",
                "EXP + itens balanceados",
                "✓ normal",
                "✓ ovos, comida, moedas",
              ],
              [
                "Treinamento (TRAINING)",
                "Foco total em EXP",
                "✓ muito alto",
                "✗ sem itens",
              ],
              [
                "Itens (ITEMS)",
                "Foco em drops de itens",
                "✗ sem EXP",
                "✓ ovos em destaque",
              ],
            ]}
          />
        </Sub>

        <Sub title="Multiplicadores de EXP por duração (modo Padrão)">
          <Table
            headers={[
              "Duração",
              "Mult. EXP Padrão",
              "Mult. EXP Treinamento",
              "Bônus de Recompensa",
            ]}
            rows={[
              ["30 min", "0.5×", "4×", "+0%"],
              ["1 hora", "1.2×", "8×", "+5%"],
              ["3 horas", "3.2×", "20×", "+15%"],
              ["6 horas", "7.0×", "40×", "+30%"],
            ]}
          />
          {ET("expedicoes.formula", "text-xs text-slate-500 mt-1")}
        </Sub>

        <Sub title="Bônus de aliados e rivalidade">
          <Table
            headers={["Fator", "Bônus"]}
            rows={[
              ["Cada aliado (amigo)", "+10% EXP"],
              ["Cada rival", "+5% EXP (+10% com Rival Direto), até +15% no total"],
              ["Amigos no sorteio de itens", "+4 no peso de ovo e item especial por amigo, até +20"],
              ["3+ amigos", "Elimina a chance de voltar sem nada"],
            ]}
          />
        </Sub>

        <Sub title="Drops de itens em expedição — Modo Padrão">
          <Note>{ET("expedicoes.padrao.note", "inline")}</Note>
          <Table
            headers={[
              "Duração",
              "Ovo",
              "Doce",
              "Comida",
              "Moedas",
              "Item Especial",
            ]}
            rows={EXPEDITION_LABELS.map(([duration, label]) => {
              const odds = exampleOdds("STANDARD", duration);
              return [label, pct(odds.egg), pct(odds.sweet), pct(odds.food), pct(odds.coins), pct(odds.specialItem)];
            })}
          />
        </Sub>

        <Sub title="Drops de itens em expedição — Modo Itens">
          <Note>{ET("expedicoes.itens.note", "inline")}</Note>
          <Table
            headers={["Duração", "Ovo", "Doce", "Comida", "Item Especial"]}
            rows={EXPEDITION_LABELS.map(([duration, label]) => {
              const odds = exampleOdds("ITEMS", duration);
              return [label, pct(odds.egg), pct(odds.sweet), pct(odds.food), pct(odds.specialItem)];
            })}
          />
        </Sub>

        <Sub title="Qualidade dos ovos em expedição">
          <Table
            headers={["Sorte do mascote", "6 horas", "3 horas", "30 min e 1 hora"]}
            rows={[40, 65, 90, 120].map((luck) => [
              luck === 120 ? "120 ou mais" : luck,
              eggQuality("6h", luck),
              eggQuality("3h", luck),
              eggQuality("1h", luck),
            ])}
          />
          <Note>{ET("expedicoes.qualidade.note", "inline")}</Note>
        </Sub>

        <Sub title="Itens Especiais — pool de drops">
          <Note>{ET("expedicoes.especiais.note", "inline")}</Note>
          <Table
            headers={["Item", "Drop 6h", "Drop 3h", "Drop 1h/30min"]}
            rows={[
              ["Vitamina Elétrica", "22%", "29%", "49%"],
              ["Amuleto da Sorte", "18%", "18%", "25%"],
              ["Cesta de Piquenique", "14%", "14%", "—"],
              ["Política de Fraqueza", "24%", "30%", "20%"],
              ["Ovo da Sorte", "10%", "—", "—"],
            ]}
          />
        </Sub>
      </Section>

      {/* ── 5. Itens & Buffs ──────────────────────────────────────────────── */}
      <Section id="itens" title="Itens & Buffs" emoji="🧪">
        <Sub title="Buffs de EXP">
          <Table
            headers={["Item", "Efeito", "Duração", "Onde se aplica"]}
            rows={[
              [
                "⚡ Vitamina Elétrica",
                "+25% EXP em 1 mascote",
                "2h (admin config)",
                "Expedição, Arena, Interações",
              ],
              [
                "🧺 Cesta de Piquenique",
                "-30% na próxima duração; bônus de EXP/loot por modo",
                "3h para bônus; redução no próximo uso",
                "Expedições",
              ],
              [
                "🥚 Ovo da Sorte",
                "Bônus de sorte em 1 expedição: +20% (55%), +40% (30%), +80% (12%) ou +150% (3%) de EXP",
                "1 uso (recarrega em 24h)",
                "Expedição de Treinamento",
              ],
            ]}
          />
          <Note>{ET("itens.buffs.note", "inline")}</Note>
        </Sub>

        <Sub title="Cálculo final de EXP em interações (exemplo: Brincar)">
          {ET("itens.calc", "text-xs text-slate-400")}
          {ET("itens.calc.exemplo", "text-xs text-slate-500 mt-1")}
        </Sub>

        <Sub title="Outros itens">
          <Table
            headers={["Item", "Efeito"]}
            rows={[
              [
                "🍀 Amuleto da Sorte",
                "Por 6h: dobra a sorte da expedição; 15% (30 min), 20% (1h) ou 25% (3h e 6h) de chance de subir a raridade do ovo (Comum→Raro, Raro→Especial), dobrar comida/doce/item ou render +50% de moedas; +50% de chance de Pedra de Mega nas expedições de Itens; em expedições de 6h com sorte ≥ 150, o Ovo Especial pode virar Ovo de Laboratório (0,5% a 3%). O resultado avisa quando o bônus acontece.",
              ],
              [
                "💊 Proteína Zika",
                "+2 permanentes em todos os 5 atributos (máx 3 doses por mascote)",
              ],
              [
                "🍯 Bala de Mel",
                "Felicidade vai para 100 e tem 40% de chance de criar uma nova amizade (até 10 amigos) ou abrir um evento bônus com presente enviado por um amigo",
              ],
              [
                "💧 Água Fresca",
                "Sorteia uma nova personalidade aleatória, sempre diferente da atual. Nível e atributos não mudam. O mascote precisa estar livre (fora da Arena).",
              ],
              [
                "🛡️ Política de Fraqueza",
                "Consumível: use em um mascote ferido (SUS) ou em repouso para recuperá-lo na hora e colocá-lo de volta em combate. Não é equipável.",
              ],
              [
                "📡 Compartilhador de XP",
                "Distribui 50% do EXP de Treinamento para mascotes com buff ativo. Pode ser desequipado pelo card do mascote — o item volta ao inventário.",
              ],
              [
                "📡 Compartilhador Geral",
                "Distribui 10% da EXP de Treinamento a todos os outros favoritos. Apenas um Compartilhador pode ficar equipado.",
              ],
              [
                "🏖️ Ticket de Férias",
                "Ao retornar, concede 4.000 EXP + 10 EXP por nível, além das recompensas de férias",
              ],
              [
                "🌈 Pena Arco-Íris",
                "IRREVERSÍVEL — volta ao Nv.1 e ressorteia personalidade/status no intervalo do ovo original; sem registro usa Ovo Raro. Só funciona em mascotes de raridade comum (crescimento x1.0); é 25% mais barata que a Potente. O Bônus de Ovo de Evento é preservado.",
              ],
              [
                "🌈 Pena Arco-Íris Potente",
                "Mesmo efeito da Pena Arco-Íris, mas funciona em qualquer mascote, inclusive lendários, pseudo-lendários e paradoxos. Vendida na ZikaShop e no Bazar.",
              ],
            ]}
          />
        </Sub>

        <Sub title="Comida de Mascote">
          <Table
            headers={["Tipo", "Efeito", "Cooldown"]}
            rows={[
              ["Comida de Mascote (FOOD)", "+15 EXP · melhora fome", "2h"],
              [
                "Doce de Mascote (SWEET)",
                "+35 EXP · melhora fome · anima humor",
                "2h",
              ],
            ]}
          />
        </Sub>

        <Sub title="Exemplos numéricos de itens">
          <Table
            headers={["Item", "Exemplo prático"]}
            rows={[
              [
                "Vitamina Elétrica",
                "Se uma expedição renderia 240 EXP, com +25% ela rende 300 EXP.",
              ],
              [
                "Ovo da Sorte",
                "Se uma expedição de treino renderia 1.000 EXP, o Ovo da Sorte rende entre 1.200 e 2.500 EXP (média ≈ 1.370).",
              ],
              [
                "Cesta de Piquenique",
                "Treino recebe +25% EXP; Padrão +12% EXP e +1,5 ponto percentual em ovo/item especial; Itens +3 pontos percentuais em ovo/item especial.",
              ],
              [
                "Proteína Zika",
                "+2 em Força, Agilidade, Carisma, Instinto e Vitalidade. Uma dose = +10 pontos totais; 3 doses = +30.",
              ],
              [
                "Amuleto da Sorte",
                "Dobra o valor de sorte usado na expedição. Um mascote Nv.25 com 60 Instinto rola como se tivesse 130 de sorte: (60 + 5) × 2. Além disso, cada drop tem 15% (30 min), 20% (1h) ou 25% (3h e 6h) de chance de vir melhor (ovo de raridade maior, quantidade dobrada ou +50% de moedas).",
              ],
              [
                "Mega Stone",
                "Só cai em expedição de Itens de 6h. A chance vai de 0,1% a 0,5% conforme o Instinto (máximo com 80) e sobe 50% com o Amuleto da Sorte.",
              ],
            ]}
          />
          <Note>
            Os percentuais de drop são rolagens ponderadas: aumentar Instinto,
            usar Amuleto da Sorte e levar aliados melhora o peso de ovos/itens,
            mas não transforma todo resultado em item raro.
          </Note>
        </Sub>
      </Section>

      {/* ── 6. Atributos & Combate ────────────────────────────────────────── */}
      <Section
        id="atributos-combate"
        title="Atributos & Cálculo de Combate"
        emoji="🧮"
      >
        <Sub title="O que cada atributo faz">
          <Table
            headers={[
              "Atributo",
              "Uso direto no combate",
              "Posturas que mais aproveitam",
            ]}
            rows={[
              [
                "Força",
                "É o que mais pesa no dano: × 1,8. Também aumenta Atacante, Duelista e Especialista.",
                "Atacante, Duelista, Especialista",
              ],
              [
                "Agilidade",
                "Não entra no dano. Define quem age primeiro e dá 2 ações por round com +60 sobre a média adversária, ou 3 com +140. Ajuda Flanco e Batedor.",
                "Flanco, Batedor, Sabotador",
              ],
              [
                "Instinto",
                "Entra no dano com peso × 0,7 e na chance de crítico. Fortalece debuffs e a resistência a eles.",
                "Oportunista, Sabotador, Duelista, Sobrevivente",
              ],
              [
                "Vitalidade",
                "Cada ponto dá 4 de HP e corta 0,8 de cada golpe recebido. Sustenta redução de dano e proteção.",
                "Defensor, Guardião, Sobrevivente",
              ],
              [
                "Carisma",
                "Entra na chance de crítico e fortalece suporte, cura, provocação e bônus de equipe.",
                "Encorajador, Cuidador, Provocador, Guardião",
              ],
            ]}
          />
        </Sub>

        <Sub title="Fórmula base de dano">
          <Table
            headers={["Etapa", "Cálculo"]}
            rows={[
              ["HP máximo", "55 + nível × 6 + Vitalidade × 4"],
              ["Ataque", "Força × 1,8 + nível × 2 + Instinto × 0,7 + sorteio de 0 a 12"],
              ["Bônus do atacante", "Ataque × postura × bônus de equipe × personalidade × habilidade"],
              ["Defesa do alvo", "Vitalidade × 0,8 + nível"],
              ["Dano final", "(Ataque com bônus − Defesa) × tipo (até ±40%) × reduções do alvo, com mínimo de 1"],
              ["Crítico", "+15% de dano no golpe"],
            ]}
          />
          <Note>
            Na Arena Z, o tipo multiplica o ataque antes de descontar a defesa, o
            que deixa o efeito um pouco maior. Liga Semanal, Arena Sincronizada e
            Raid Boss podem aplicar modificadores por cima dessa base.
          </Note>
        </Sub>

        <Sub title="Exemplo de dano">
          <Table
            headers={["Situação", "Resultado aproximado"]}
            rows={[
              ["Atacante Nv.50: 120 Força, 60 Instinto", "Ataque = 216 + 100 + 42 = 358, mais o sorteio (média 6) = 364"],
              ["Alvo Nv.50: 100 Vitalidade", "Defesa = 80 + 50 = 130 · HP = 755"],
              ["Sem postura e sem vantagem de tipo", "364 − 130 = 234 de dano"],
              ["Com vantagem simples de tipo", "234 × 1,2 = cerca de 281"],
              ["Mesmo mascote na postura Atacante", "120 de Força dão +16,6%: 364 vira 425, e 425 − 130 = 295"],
            ]}
          />
        </Sub>

        <Sub title="Vantagens e resistências de tipo">
          <p className="text-sm leading-relaxed text-slate-300">
            Seguimos a tabela de tipos oficial. Cada <strong className="text-amber-300">vantagem</strong> dá{" "}
            <strong className="text-amber-300">+20%</strong> de dano e cada <strong className="text-sky-300">resistência</strong> tira{" "}
            <strong className="text-sky-300">−20%</strong>, somando no máximo <strong className="text-slate-200">±40%</strong>.
          </p>
          <Table
            headers={["Situação", "Efeito no dano"]}
            rows={[
              ["Vantagem simples (super efetivo)", "+20%"],
              ["Vantagem dupla (ex.: tipo fraco por dois tipos / \"×4\")", "+40% de uma vez"],
              ["Resistência simples", "−20%"],
              ["Resistência dupla ou imunidade oficial", "−40% (não existe dano 0 no jogo)"],
              ["Sem relação de tipo", "0%"],
            ]}
          />
          <Note>
            Mascotes de dois tipos usam os dois: o efeito de cada tipo se soma (ex.: Dragão/Terra contra Fada =
            −40% do Dragão + 0 da Terra = −40%; Fogo/Água contra Planta = +20% − 20% = neutro), sempre com
            limite de ±40%. A vantagem e a resistência
            são sinalizadas como o super efetivo — nos efeitos visuais, no texto do replay moderno e nos logs —
            e o dano mostra, entre parênteses, quanto o tipo somou (+) ou removeu (−). Abra a janela de tipos
            (clique na tag de tipo do mascote) para ver suas vulnerabilidades e resistências. Vale apenas
            para combates daqui em diante.
          </Note>
        </Sub>
      </Section>

      {/* ── 7. Posturas ───────────────────────────────────────────────────── */}
      <Section id="posturas" title="Posturas de Combate" emoji="🧭">
        <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3">
          <p className="text-xs font-semibold text-cyan-200">
            Abra uma postura para ver turnos, iniciativa, alvos e fórmulas
            detalhadas.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {COMBAT_ROLE_OPTIONS.map((role) => (
              <div
                key={role.value}
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/70 px-2 py-1 text-[10px] text-slate-300"
              >
                <span>{role.label}</span>
                <CombatRoleHelpButton
                  role={role.value}
                  mode="GENERAL"
                  className="h-5 w-5"
                />
              </div>
            ))}
          </div>
        </div>
        <Sub title="Efeitos por postura">
          <Table
            headers={["Postura", "Efeito em números"]}
            rows={COMBAT_ROLE_OPTIONS.slice(0, 13).map((role) => [role.label, role.description])}
          />
        </Sub>
        <Sub title="Posturas desbloqueáveis — como funcionam na batalha">
          <p className="mb-3 text-xs leading-6 text-slate-400">Estas posturas só ficam disponíveis ao concluir a respectiva Jornada de Postura. Quando houver uma faixa de porcentagem, a descrição informa exatamente quais atributos movem o efeito entre o mínimo e o máximo; atributos duplos usam a média, até 250.</p>
          <Table
            headers={["Postura", "Gatilho e alvo", "Escala, duração e limites"]}
            rows={COMBAT_ROLE_OPTIONS.filter((role) => ["EXECUTOR", "COMMANDER", "PURIFIER", "BLOODTHIRSTY", "ARTILLERY", "RETRIBUTOR", "CORROSIVE", "STRATEGIST", "UNSHAKABLE", "FORTRESS", "ACCUMULATOR", "EXPLOSIVE", "TRAPPER"].includes(role.value)).map((role) => [role.label, role.description.split(". ")[0] + ".", role.description.split(". ").slice(1).join(". ")])}
          />
          <Note>
            Comandante: só o primeiro K.O. da batalha cria a ordem. Cada aliado vivo apenas troca o alvo da sua próxima ação normal — não ganha turno adicional, não ultrapassa ninguém na fila e a Agilidade continua decidindo quando ele age.
          </Note>
        </Sub>
        <Sub title="O que é um round (rodada)">
          <p className="mb-3 text-xs leading-6 text-slate-400">
            Round é um ciclo completo do combate. No começo dele, todos os mascotes vivos dos dois lados entram em uma fila por Agilidade (maior primeiro, com uma pequena variação aleatória). Cada mascote age na sua vez; quando todos os vivos terminam suas ações, o round acaba e o próximo começa. Mascotes derrotados saem da fila. A luta termina quando um lado fica sem mascotes vivos ou quando chega ao limite de rounds (150 na Arena e nas Ligas); se o limite chegar, vence quem tem mais HP total restante.
          </p>
          <Table
            headers={["Termo", "O que significa"]}
            rows={[
              ["Ação", "Uma jogada de um mascote dentro do round. Cada um tem 1 ação por round; com Agilidade bem acima da média adversária (+60 ou +140) passa a ter 2 ou 3 ações no mesmo round."],
              ["Início do round 3", "Momento logo antes de qualquer ação do 3º round. \"Chegar vivo ao início do round 3\" significa sobreviver a tudo que aconteceu nos rounds 1 e 2."],
              ["Fim do round", "Depois que todos os mascotes vivos fizeram suas ações. \"Agir e sobreviver no round\" significa fazer ao menos uma ação e estar vivo nesse momento."],
              ["Round seguinte", "O round que começa logo depois. \"Sobreviver ao round seguinte\" significa estar vivo quando ele terminar."],
              ["Ataque direto", "O golpe normal contra um inimigo. Cura, buff e efeitos de postura (como o dano secundário do Artilheiro) não são ataques diretos."],
              ["K.O.", "O golpe que leva o HP de um inimigo a 0. Só conta para quem deu esse golpe, exceto nos objetivos que dizem \"sua equipe\"."],
              ["Super-efetivo / ultraefetivo", "Vantagem de tipo: +20% de dano (super-efetivo) ou +40% (ultraefetivo, vantagem dupla). O contrário é resistido (-20%) ou fortemente resistido (-40%)."],
              ["Foco de equipe", "Dois ou mais aliados atacando o mesmo inimigo no mesmo round."],
            ]}
          />
        </Sub>
        <Note>
          Regra geral de Agilidade: cada mascote começa com 1 ação por rodada.
          Na Arena e Liga, recebe 2 ações quando sua Agilidade supera a média
          adversária em 60 pontos e 3 ações quando supera em 140. Na Raid, a
          comparação usa a média dos companheiros. Cuidador pode trocar essas
          ações por curas; buffs de Encorajador, Batedor, Guardião, Sabotador e
          Provocador são passivos e não impedem o ataque.
        </Note>
        <Note>
          Regra geral de escala: efeitos de postura crescem continuamente com
          seus atributos principais e chegam ao teto publicado apenas em 250.
          Posturas com dois atributos usam a média dos dois. Debuffs ainda
          enfrentam a resistência do alvo: 60% do Instinto + 40% da Vitalidade
          ajustam a intensidade final entre 60% e 135% do valor-base.
        </Note>
        <Note>
          A recomendação automática usa os atributos atuais do mascote. Ela é
          boa como ponto de partida, mas você pode trocar a postura para
          encaixar melhor na estratégia do time.
        </Note>
        <Sub title="Posturas desbloqueáveis — em preparação">
          <p className="text-xs leading-6 text-slate-400">{trainingManual}</p>
          <Table headers={["Objetivo", "Meta", "Limite por combate"]} rows={[
            ["Arena-Z válida", "6 créditos", "1"],
            ["Liga Semanal ou Rush", "12 combates", "1"],
            ["Expedições", "24; ao menos 6 de cada tipo", "1"],
            ["K.O.s", "20", "2"],
            ["Proteções de aliado em perigo", "30", "2"],
            ["Buffs / curas efetivas", "40 / 35", "3"],
            ["Sobrevivência especial", "12–20 combates", "1"],
          ]} />
        </Sub>
      </Section>

      {/* ── 8. Personalidades ─────────────────────────────────────────────── */}
      <Section
        id="personalidades"
        title="Personalidades dos Mascotes"
        emoji="💬"
      >
        <Sub title="Prós e contras de cada personalidade">
          <Table
            headers={["Personalidade", "Prós", "Contras / cuidado"]}
            rows={[
              [
                "Leal",
                "Carinho dá +2 felicidade extra. No level-up, Carisma recebe peso ×1,10, então cresce melhor como suporte, Cuidador, Encorajador ou Provocador.",
                "Não melhora dano direto. Se o mascote tiver Força baixa, Leal não resolve isso sozinho.",
              ],
              [
                "Orgulhoso",
                "Reage melhor quando está feliz, confiante ou vindo de vitórias. Combina com mascotes usados em destaque, arena e eventos sociais positivos.",
                "Sofre mais narrativamente com derrotas e rivalidades. Pode exigir mais manutenção de humor/felicidade para render bem.",
              ],
              [
                "Travesso",
                "Tende a criar provocações e rivalidades leves, aumentando oportunidades de laços e eventos sociais entre mascotes.",
                "Pode acelerar rivalidades indesejadas. Bom para histórias e caos controlado; ruim se você quer um mascote sempre estável.",
              ],
              [
                "Preguiçoso",
                "Pode funcionar bem em mascotes naturalmente resistentes: Vitalidade alta compensa a tendência de cansar.",
                "Ao brincar, tende a ficar Cansado em vez de Feliz. Precisa de comida, carinho e descanso com mais atenção.",
              ],
              [
                "Competitivo",
                "Ganha 6 pontos brutos por nível em vez de 5 e favorece Força com peso ×1,10. Excelente para Atacante, Duelista e Especialista.",
                "Cresce ofensivamente, mas não dá defesa grátis. Se Vitalidade/Carisma forem baixos, pode bater forte e cair rápido.",
              ],
              [
                "Dramático",
                "Quando está feliz ou confiante, tende a render melhor em eventos emocionais e relações marcantes.",
                "Ganha 4 pontos brutos por nível em vez de 5 e Vitalidade tem peso ×0,85. É uma personalidade charmosa, mas menos eficiente para tanque puro.",
              ],
              [
                "Brincalhão",
                "Brincar dá +3 felicidade extra e +10 de EXP nessa interação. Muito bom para evoluir mantendo humor alto.",
                "Depende de interação frequente. Se ficar abandonado, perde parte do valor prático.",
              ],
              [
                "Elétrico",
                "Tem melhor ritmo em interações curtas e expedições rápidas. É bom para jogadores que entram várias vezes ao dia.",
                "O benefício aparece mais em rotina ativa. Em longos períodos parado, não substitui alimentação e cuidado.",
              ],
              [
                "Tímido",
                "Depois que ganha confiança, tende a criar laços fortes e consistentes. Bom para mascotes de longo prazo.",
                "Se felicidade estiver abaixo de 30, pode recusar carinho. No começo exige mais paciência para estabilizar.",
              ],
              [
                "Caótico",
                "Com Instinto alto, aumenta a chance de eventos sociais incomuns, viradas narrativas e interações fora do padrão entre mascotes.",
                "É menos previsível. Pode gerar situações boas ou inconvenientes; não é a melhor escolha para quem quer controle total.",
              ],
            ]}
          />
        </Sub>

        <Sub title="Pontos de atributo por nível">
          <Table
            headers={["Tipo", "Pontos brutos antes dos multiplicadores"]}
            rows={[
              [
                "Mascote comum",
                "5 pontos brutos por nível, depois ×0,55 e multiplicador de raridade/espécie.",
              ],
              ["Competitivo", "6 pontos brutos por nível e viés para Força."],
              ["Leal", "6 pontos brutos por nível e viés para Carisma."],
              [
                "Dramático",
                "4 pontos brutos por nível e viés menor para Vitalidade.",
              ],
              ["Pseudo/raros especiais", "Multiplicador de crescimento 1,1."],
              [
                "Míticos/lendários especiais",
                "Multiplicador de crescimento 1,3.",
              ],
            ]}
          />
          <Note>
            Exemplo: um mascote comum normalmente recebe arredondado perto de 3
            pontos por nível (5 × 0,55). Um Competitivo recebe perto de 3 a 4, e
            ainda tende a jogar mais desses pontos em Força.
          </Note>
        </Sub>

        <Sub title="Como ler personalidade na prática">
          <Table
            headers={["Objetivo", "Personalidades que combinam", "Por quê"]}
            rows={[
              [
                "Dano bruto",
                "Competitivo, Brincalhão",
                "Competitivo cresce melhor em Força; Brincalhão facilita EXP por interação.",
              ],
              [
                "Suporte e cura",
                "Leal, Orgulhoso",
                "Leal favorece Carisma; Orgulhoso se beneficia de humor alto e vitórias.",
              ],
              [
                "Mascote social / laços",
                "Leal, Tímido, Travesso, Caótico",
                "Geram ou aproveitam melhor relações, confiança, rivalidade e eventos sociais.",
              ],
              [
                "Tanque / sobrevivência",
                "Leal, Preguiçoso com Vitalidade alta",
                "Leal pode crescer suporte/defesa por Carisma; Preguiçoso só vale se a base defensiva já for boa.",
              ],
              [
                "Build arriscada",
                "Dramático, Caótico",
                "Podem render momentos fortes, mas exigem mais leitura de humor, laços e contexto.",
              ],
            ]}
          />
          <Note>
            Personalidade não muda a espécie nem garante vitória. Ela inclina
            crescimento, humor e eventos sociais. O melhor mascote ainda depende
            de atributos, postura, nível, itens, laços e modo de jogo.
          </Note>
        </Sub>

        {/* ── Reformulação: Personalidades com impacto real ─────────────────── */}
        <Sub title="Reformulação: personalidades com impacto real (ativa)">
          <Note>
            A personalidade agora muda decisões reais em{" "}
            <strong>interações, expedições e combate</strong> — com vantagens e
            limitações claras. As <strong>afinidades</strong> guiam o
            crescimento, e os efeitos de combate valem na Arena Z, Liga Semanal,
            Liga Rush e Arena Sincronizada (os sorteios ficam gravados no
            replay). Foram adicionadas 3 novas personalidades (Curioso, Guloso,
            Sereno). Afinidades e atributos já existentes são preservados (nada
            é recalculado retroativamente).
          </Note>
        </Sub>

        <Sub title="Afinidade de atributos por personalidade">
          <Table
            headers={["Personalidade", "Muito útil", "Útil"]}
            rows={PERSONALITY_DESIGN.map((p) => [
              p.label + (p.isNew ? " (nova)" : ""),
              p.affinity.veryUseful
                ? STAT_LABEL[p.affinity.veryUseful]
                : "Sem preferência fixa",
              p.affinity.useful
                ? STAT_LABEL[p.affinity.useful]
                : "Sem preferência fixa",
            ])}
          />
          <Note>
            Ao receber um efeito que busca um atributo &quot;útil&quot; ou
            &quot;muito útil&quot; (crescimento, buffs, debuffs inteligentes), o
            jogo consulta esta afinidade — priorizando candidatos e evitando
            apagar o atributo central da personalidade. O Caótico é a exceção:
            não respeita preferência fixa.
          </Note>
        </Sub>

        <Sub title="Efeitos por personalidade">
          <div className="space-y-2">
            {PERSONALITY_DESIGN.map((p) => (
              <div
                key={p.key}
                className="rounded-xl border border-border/60 bg-slate-900/40 p-3"
              >
                <p className="text-sm font-bold text-slate-100">
                  {p.label}
                  {p.isNew && (
                    <span className="ml-2 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-1.5 py-0.5 text-[9px] font-black uppercase text-emerald-300">
                      Nova
                    </span>
                  )}
                </p>
                <p className="mt-1 text-xs text-slate-300">
                  <span className="font-semibold text-[#FFCB05]">
                    Interações:
                  </span>{" "}
                  {p.interactions}
                </p>
                <p className="mt-0.5 text-xs text-slate-300">
                  <span className="font-semibold text-[#FFCB05]">
                    Expedições:
                  </span>{" "}
                  {p.expeditions}
                </p>
                <p className="mt-0.5 text-xs text-slate-300">
                  <span className="font-semibold text-[#FFCB05]">Combate:</span>{" "}
                  {p.combat}
                </p>
                {p.limitation && (
                  <p className="mt-0.5 text-xs text-amber-300/90">
                    <span className="font-semibold">Limitação:</span>{" "}
                    {p.limitation}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Sub>

        <Sub title="Resistência de buff/debuff">
          <Note>
            A força de um debuff usa principalmente o <strong>Instinto</strong>{" "}
            de quem aplica. A resistência do alvo usa{" "}
            {Math.round(DEBUFF_RESISTANCE.targetInstinctWeight * 100)}% de
            Instinto +{" "}
            {Math.round(DEBUFF_RESISTANCE.targetVitalityWeight * 100)}% de
            Vitalidade. O confronto ajusta o efeito base entre{" "}
            {Math.round(DEBUFF_RESISTANCE.minEffect * 100)}% e{" "}
            {Math.round(DEBUFF_RESISTANCE.maxEffect * 100)}% — resistência reduz
            a intensidade em vez de virar falha total. Efeitos iguais não somam:
            o mais forte prevalece e uma nova aplicação renova a duração;
            modificadores de atributos diferentes podem coexistir. Cada
            modificador guarda origem, fonte, alvo, atributos usados, valor
            base, resistência, valor final, duração e regra de acúmulo.
          </Note>
          <Note>
            <strong>Suportes:</strong> em todos os combates, consideram-se
            suportes o <strong>Provocador</strong>, o
            <strong> Encorajador</strong> e o <strong>Cuidador</strong>. O{" "}
            <strong>Sabotador</strong> prioriza esses suportes e reduz a
            eficácia deles (menos impulso do Encorajador, menos cura do Cuidador
            e menor chance de redirecionamento do Provocador), conforme seu
            Instinto + Agilidade.
          </Note>
          <Table
            headers={["Postura (fonte)", "Atributos principais do efeito"]}
            rows={Object.entries(ROLE_EFFECT_ATTRIBUTES).map(
              ([role, attrs]) => [
                COMBAT_ROLE_OPTIONS.find((o) => o.value === role)?.label ??
                  role,
                attrs,
              ],
            )}
          />
        </Sub>

        <Sub title="Ícones e leitura nos replays">
          <p className="flex flex-wrap gap-2 text-xs">
            {[
              ["Buff", "bg-green-500/20 text-green-300 border-green-500/30"],
              ["Debuff", "bg-red-500/20 text-red-300 border-red-500/30"],
              ["Proteção", "bg-blue-500/20 text-blue-300 border-blue-500/30"],
              [
                "Personalidade",
                "bg-purple-500/20 text-purple-300 border-purple-500/30",
              ],
              ["Item", "bg-yellow-400/20 text-yellow-300 border-yellow-400/30"],
            ].map(([label, cls]) => (
              <span
                key={label}
                className={`rounded-full border px-2 py-0.5 font-semibold ${cls}`}
              >
                {label}
              </span>
            ))}
          </p>
          <Note>
            Ao tocar/passar o mouse num efeito, o replay mostra nome e origem,
            alvo (individual ou equipe), condição, duração restante, valor base,
            resistência aplicada, valor final, atributo responsável e regra de
            acúmulo. Assistir de novo nunca refaz sorteios: o resultado fica
            gravado no combate.
          </Note>
        </Sub>
      </Section>

      {/* ── 9. Laboratório & Análise ──────────────────────────────────────── */}
      <Section
        id="laboratorio-analise"
        title="Laboratório & Análise de Potencial"
        emoji="🔬"
      >
        <Sub title="Como a previsão do Laboratório é calculada">
          <Note>
            A análise do Laboratório é uma previsão aproximada baseada nas
            regras atuais do jogo. Ela não é promessa de resultado exato:
            mudanças futuras de balanceamento, itens usados depois da análise,
            travas de evolução, Mega Evolução e eventos especiais podem alterar
            o caminho real do mascote.
          </Note>
          <Table
            headers={["Parte da análise", "Como funciona"]}
            rows={[
              [
                "Custo",
                "A primeira análise de cada mascote custa 100 ZC (50 com Passe Apoiador). Depois disso, novas simulações dele são grátis.",
              ],
              [
                "Nível-alvo",
                "A simulação projeta o mascote até o nível escolhido, limitado ao Nv.100.",
              ],
              [
                "Evolução",
                "Se evolução não estiver travada, o Lab simula a evolução no nível correto e aplica marcos de progresso.",
              ],
              [
                "Crescimento",
                "Usa a mesma regra real de level-up: pontos por personalidade × 0,55 × multiplicador da espécie.",
              ],
              [
                "Distribuição",
                "Os pontos vão para atributos com pesos baseados nos stats atuais, com variação determinística e anti-freeze para não abandonar atributo fraco.",
              ],
              [
                "Poder projetado",
                "Força ×1,1 + Vitalidade ×1,0 + Agilidade ×0,95 + Instinto ×0,95 + Carisma ×0,9.",
              ],
            ]}
          />
        </Sub>

        <Sub title="Por que é previsão, não garantia">
          <Table
            headers={[
              "Fator",
              "O que o Lab consegue prever",
              "O que pode mudar depois",
            ]}
            rows={[
              [
                "Level-up",
                "Simula o ganho de níveis com a regra atual, incluindo saltos de vários níveis.",
                "Novos itens, buffs permanentes ou ajustes de balanceamento podem mudar os atributos finais.",
              ],
              [
                "Evolução",
                "Projeta a cadeia evolutiva se ela estiver destravada.",
                "Se o jogador travar evolução, destravar depois, usar Mega Stone ou Pena Arco-Íris, a rota muda.",
              ],
              [
                "Personalidade",
                "Aplica os pesos reais: Competitivo favorece Força, Leal favorece Carisma, Dramático reduz Vitalidade.",
                "Humor, laços e escolhas do jogador ainda afetam eventos e desempenho situacional.",
              ],
              [
                "Stats iniciais",
                "Estima a qualidade do nascimento removendo crescimento já conquistado.",
                "Como o jogo não salva cada ponto histórico separadamente, essa parte é uma estimativa conservadora.",
              ],
              [
                "Combate",
                "Sugere posturas e calcula poder projetado por soma ponderada.",
                "Resultado real ainda depende de tipo, postura adversária, variação de dano, itens, laços e modificadores do modo.",
              ],
            ]}
          />
        </Sub>

        <Sub title="Nota de potencial (IV Score)">
          <Table
            headers={["Componente", "Peso no score"]}
            rows={[
              [
                "Qualidade estimada do nascimento",
                "55% do score. O Lab estima o roll inicial removendo crescimento já conquistado.",
              ],
              [
                "Teto da espécie/evolução",
                "45% do score. Considera multiplicador da espécie e quantas evoluções ainda existem.",
              ],
              [
                "Lendários/Míticos",
                "Teto de espécie tratado como alto por natureza.",
              ],
              [
                "Ratings",
                "SSS ≥92, SS ≥82, S ≥72, A ≥60, B ≥47, C ≥34, D ≥20, E abaixo de 20.",
              ],
            ]}
          />
          <Note>
            Use o IV Score como bússola de investimento, não como sentença. Um
            mascote B com boa postura e item certo pode ser mais útil em um modo
            específico do que um S mal encaixado.
          </Note>
        </Sub>

        <Sub title="Pó de Criação ao reciclar">
          <Table
            headers={["Raridade do mascote", "Pó base"]}
            rows={[
              ["Comum", "1"],
              ["Raro", "2"],
              ["Especial / Lendário / crescimento 1,1+", "3"],
            ]}
          />
          <Table
            headers={["Cópias da mesma espécie recicladas juntas", "Multiplicador"]}
            rows={[
              ["1 cópia", "×1,0"],
              ["2 cópias", "×1,5"],
              ["3 ou mais cópias", "×3,0"],
            ]}
          />
          <Note>
            Exemplo: reciclar juntos 3 mascotes Especiais da mesma espécie rende
            3 × 3,0 = 9 Pó de Criação por mascote, 27 no total. Favoritos, mascotes em Liga Semanal, Arena,
            expedição ou bazar não devem aparecer como recicláveis.
          </Note>
        </Sub>
      </Section>

      {/* ── Habilidades passivas ───────────────────────────────────────────── */}
      <Section id="habilidades" title="Habilidades Passivas" emoji="✨">
        <Sub title="O que são">
          <p className="text-xs leading-6 text-slate-400">
            Cada mascote usa uma <strong className="text-slate-200">habilidade passiva</strong> inspirada na que ele tem na Pokédex e adaptada ao combate.
            Ela dá identidade própria a cada espécie além de tipo e status: um Gyarados intimida os rivais, um Pikachu pode paralisar quem o ataca,
            um Dragonite sofre menos dano no primeiro golpe. São <strong className="text-slate-200">{Object.keys(ABILITIES).length} habilidades</strong>, todas com um efeito útil para quem as usa.
            Os nomes ficam em inglês, como na Pokédex; as descrições e os efeitos estão em português.
          </p>
          <Note>
            As habilidades valem no <strong className="text-slate-200">Arena Draft</strong>, no <strong className="text-slate-200">Rei do Rio</strong>, nos{" "}
            <strong className="text-slate-200">Desafios PvE</strong> e em <strong className="text-slate-200">todas as salas da Arena Z</strong>. Na{" "}
            <strong className="text-slate-200">Liga Semanal</strong> e na <strong className="text-slate-200">Liga Rush</strong>, valem nas ligas que começam a partir de 04/01/2027.
            A Arena Sincronizada ainda não usa habilidades. Consulte tudo na aba <a href="/habilidades" className="text-cyan-400 underline">Habilidades</a> (menu Coleção).
          </Note>
        </Sub>
        <Sub title="Características de cada habilidade">
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-6 text-slate-400">
            <li><strong className="text-slate-200">Categoria:</strong> o tipo de efeito (tabela abaixo).</li>
            <li><strong className="text-slate-200">Gatilho:</strong> quando ela ativa — início da luta, início da rodada, ao atacar, ao ser atingido, ao desviar (redirecionamento), ao proteger (Guardião), ao preparar defesa (Defensor), ao aplicar ou receber debuff, ao aplicar buff, ao remover debuff, com HP baixo, ao dar K.O. ou quando um aliado cai. Algumas são passivas e não gastam ativações.</li>
            <li><strong className="text-slate-200">Ativações por luta:</strong> quantas vezes ela pode ser usada. O número aparece no card e no log (ex.: 1/2). Quando acaba, a habilidade descansa até a próxima luta.</li>
            <li><strong className="text-slate-200">Efeito:</strong> nenhum passa de <strong className="text-slate-200">20%</strong>. O valor cresce com um atributo do mascote (indicado na descrição) e chega ao máximo quando esse atributo chega a 250, então continuar evoluindo sempre compensa.</li>
            <li><strong className="text-slate-200">Uma por vez:</strong> cada mascote usa uma habilidade por vez. Quem tem mais de uma escolhe qual usar no card. Megas usam a habilidade própria da Pokédex; só sem habilidade própria vale a da forma anterior à mega.</li>
          </ul>
          <Table
            headers={["Categoria", "O que faz", "Exemplo"]}
            rows={[
              ["Dano", "Aumenta o dano de um golpe", "Blaze: com HP baixo, golpes de Fogo causam mais dano"],
              ["Defesa", "Reduz o dano ou o debuff recebido", "Multiscale: o primeiro golpe com HP cheio causa menos dano"],
              ["Reflexo", "Devolve parte do dano a quem ataca", "Rough Skin: machuca quem acerta o mascote"],
              ["Controle", "Aplica debuff nos rivais", "Intimidate: reduz a Força dos rivais no início"],
              ["Suporte", "Buffs, cura e remoção de debuffs", "Natural Cure: reduz o pior debuff do próprio mascote"],
              ["Sobrevivência", "Impede ou adia a derrota", "Sturdy: sobrevive a um golpe fatal com 1 HP (uma vez)"],
            ]}
          />
        </Sub>
        <Sub title="Limite por categoria e prioridade das habilidades">
          <p className="text-xs leading-6 text-slate-400">
            Para ninguém montar um time só de dano, cada categoria tem um limite de habilidades ligadas entre os mascotes em campo. Vale a ordem de prioridade que você monta na tela do time (independe da posição do mascote); sem prioridade definida vale a ordem dos slots:
          </p>
          <Table
            headers={["Posição na categoria", "Efeito"]}
            rows={[
              ["1º mascote", "100% do efeito"],
              ["2º mascote", "70% do efeito"],
              ["3º em diante", "habilidade desligada"],
            ]}
          />
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-6 text-slate-400">
            <li>Em <strong className="text-slate-200">Sobrevivência</strong> só o 1º mascote liga a habilidade.</li>
            <li>Exemplo: três mascotes têm habilidades de Dano — a 1ª da sua lista de prioridade usa 100%, a 2ª usa 70% e a 3ª fica desligada, não importa em que slot cada mascote esteja.</li>
            <li>A <strong className="text-slate-200">montagem de habilidades</strong> é a mesma em todos os modos: uma lista em ordem de prioridade (arraste ou use ▲▼) com a habilidade escolhida de cada mascote e o estado de cada uma (100%, 70% ou desligada).</li>
            <li>O estado é recalculado a cada janela (turnos 20, 35 e 45) e fica fixo durante o trecho seguinte. Se o 1º mascote cair, a habilidade do 3º não liga no meio do trecho.</li>
            <li>Você vê o estado (ligada, 70% ou desligada, com o motivo) na montagem do time, na janela estratégica e no replay. A montagem tem um resumo por categoria.</li>
          </ul>
        </Sub>
        <Sub title="Acerto crítico (todos os combates)">
          <p className="text-xs leading-6 text-slate-400">
            O <strong className="text-slate-200">crítico</strong> é uma mecânica padrão de combate: vale em <strong className="text-slate-200">todos os modos</strong>, com ou sem habilidades.
            Um acerto crítico causa <strong className="text-slate-200">+15% de dano</strong> no golpe. Isso é menos que um passo de vantagem de tipo (±20%), então o crítico nunca supera a vantagem de tipo.
          </p>
          <Table
            headers={["Instinto + Carisma", "Chance de crítico por golpe"]}
            rows={[
              ["130", "4,2%"],
              ["200", "6,5%"],
              ["260", "8,5%"],
              ["400", "13%"],
              ["480 ou mais", "15,6% (teto natural)"],
            ]}
          />
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-6 text-slate-400">
            <li>A chance vem somente de <strong className="text-slate-200">Instinto + Carisma</strong> do atacante: (Instinto + Carisma) ÷ 40 em %, mais 30%.</li>
            <li>Habilidades (nos modos em que estão ligadas) somam pontos percentuais por cima, e a chance total nunca passa de <strong className="text-slate-200">20%</strong>.</li>
            <li>O crítico aparece no <strong className="text-slate-200">replay moderno</strong> (selo “CRÍTICO!”, brilho dourado e tremor) e no <strong className="text-slate-200">log</strong> (“💥 Crítico! … +15% de dano”).</li>
            <li>Habilidades que interagem com crítico (ex.: impedir críticos, aumentar a chance) entram junto da liberação das habilidades em cada modo.</li>
          </ul>
        </Sub>
        <Sub title="Estados alterados">
          <p className="text-xs leading-6 text-slate-400">
            Estados são aplicados por habilidades (nos modos com habilidades). Cada mascote tem no máximo <strong className="text-slate-200">um estado comum por vez</strong>;
            Congelado, Maldito, Amendrontado e Condenado têm regras próprias. Nas descrições das habilidades, os nomes dos estados são <strong className="text-slate-200">palavras-chave</strong>:
            passe o mouse (ou toque) para ver o efeito, a duração e os cálculos. Os números abaixo vêm direto do combate.
          </p>
          <Table
            headers={["Estado", "Como funciona"]}
            rows={GLOSSARY.filter((e) => e.group === "Estados alterados" && e.term !== "Estado alterado").map((e) => [e.term, e.body])}
          />
          <Note>
            Quem aplica estados: habilidades de contato e de toque (Static, Flame Body, Poison Point, Cute Charm, Stench…), Effect Spore (sorteia entre sono, paralisia e veneno),
            Snow Warning (congelamento no granizo) e Perish Body (condena quem o ataca primeiro). <strong className="text-slate-200">Serene Grace</strong> dobra a chance dos estados aplicados pelas
            habilidades dos seus <strong className="text-slate-200">aliados</strong> (os outros mascotes do seu time em campo), e Prankster soma pontos percentuais a essa chance.
          </Note>
        </Sub>
        <Sub title="Glossário de combate">
          <p className="text-xs leading-6 text-slate-400">
            As mesmas palavras-chave que aparecem nas descrições das habilidades.
          </p>
          <Table
            headers={["Termo", "Explicação"]}
            rows={GLOSSARY.filter((e) => e.group !== "Estados alterados").map((e) => [e.term, e.body])}
          />
        </Sub>
        <Sub title="Habilidades exclusivas de alguns mascotes">
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-6 text-slate-400">
            <li><strong className="text-slate-200">Ditto (Transform/Imposter):</strong> na primeira ação ele se transforma no rival mais forte (maior soma de atributos), assumindo o <strong className="text-slate-200">sprite e os tipos</strong> dele até o fim da luta. Os atributos continuam os do Ditto. O replay mostra a transformação.</li>
            <li><strong className="text-slate-200">Mew (Mimic):</strong> ao atacar um rival pela primeira vez, copia a <strong className="text-slate-200">habilidade</strong> dele pelo resto da luta.</li>
            <li><strong className="text-slate-200">Arceus (Multitype) e Silvally (RKS System):</strong> você escolhe o <strong className="text-slate-200">tipo</strong> do mascote no card (aba Habilidades). O tipo escolhido vale em combate enquanto a habilidade estiver equipada; equipar outra habilidade remove a escolha.</li>
          </ul>
        </Sub>
        <Sub title="Debuffs">
          <p className="text-xs leading-6 text-slate-400">
            Um debuff reduz um atributo (Força, Agilidade, Instinto ou Vitalidade) e dura a luta inteira, a não ser que uma habilidade o remova.
            Debuffs <strong className="text-slate-200">não se somam</strong>: em cada atributo vale o maior valor aplicado, e a origem mostrada é a de quem aplicou esse maior valor.
            Aplicam debuff a postura Oportunista, a personalidade Travesso e habilidades de Controle; habilidades de Defesa e Suporte podem reduzir, refletir ou remover debuffs.
            No replay, o ícone ⬇ ao lado do mascote mostra, ao passar o mouse, os atributos afetados, o valor e a origem (postura, personalidade ou habilidade, e quem aplicou).
            O ícone só aparece em lutas novas.
          </p>
        </Sub>
        <Sub title="Habilidades que interagem com estados">
          <p className="mt-2 text-xs leading-6 text-slate-400">
            Habilidades como Static, Flame Body, Poison Point, Effect Spore e Cursed Body aplicam estados ao serem atingidas; Poison Touch e Toxic Chain, ao atacar. Immunity, Insomnia, Own Tempo, Water Veil, Limber e Magma Armor bloqueiam um estado. Guts, Toxic Boost e Flare Boost ficam mais fortes sob estado; Early Bird, Shed Skin, Natural Cure e Healer removem estados.
          </p>
        </Sub>
        <Sub title="Ambiente e Aura">
          <p className="text-xs leading-6 text-slate-400">
            <strong className="text-slate-200">Ambiente</strong> é o clima ou terreno criado por habilidades como Drought, Drizzle ou Electric Surge: nas 3 primeiras rodadas, aliados do tipo correspondente causam mais dano.{" "}
            <strong className="text-slate-200">Aura</strong> é o bônus de dano que habilidades como Fairy Aura ou Dark Aura dão aos aliados de um tipo enquanto o mascote está em campo.
            Habilidades como Air Lock anulam os dois bônus nos <strong className="text-slate-200">rivais</strong> (o time inimigo fica sem eles nas 3 primeiras rodadas).
          </p>
        </Sub>
        <Sub title="Onde ver as habilidades">
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-6 text-slate-400">
            <li><strong className="text-slate-200">Aba Habilidades</strong> (menu Coleção): busque por mascote — mesmo um que você não tem, com autocompletar de nomes — ou por habilidade, com filtros de categoria e gatilho. A aba Como funciona traz as regras.</li>
            <li><strong className="text-slate-200">Card do mascote:</strong> a habilidade em uso com o efeito calculado nos status dele, a linha “Na Pokédex” (o que ela faz no jogo oficial), o seletor quando há mais de uma e o aviso da oculta bloqueada.</li>
            <li><strong className="text-slate-200">Pokédex oficial:</strong> um botão no card abre a página do mascote. Megas e formas sem página própria abrem a espécie base, e o jogo avisa quando a forma é exclusiva daqui.</li>
            <li><strong className="text-slate-200">Arena Draft:</strong> montagem de time e replay mostram nome, categoria e estado de cada habilidade.</li>
            <li>Mascotes que ainda não foram lançados não aparecem na consulta, nem suas habilidades e TMs.</li>
          </ul>
        </Sub>
        <Sub title="Habilidade oculta e TMs">
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-6 text-slate-400">
            <li>No modo <strong className="text-slate-200">Padrão</strong>, a habilidade oculta só fica disponível depois de usar o <strong className="text-slate-200">TM</strong> dela no mascote. No modo <strong className="text-slate-200">Customizado</strong> as ocultas são livres.</li>
            <li>Cada TM libera uma oculta específica e só funciona em mascotes que a têm como oculta. Hoje existem 163 TMs.</li>
            <li>O TM é consumido ao usar e o desbloqueio é permanente: continua após evoluir (valendo para a oculta da nova forma) e acompanha o mascote em trocas e vendas, com o selo “Oculta liberada” no anúncio do Bazar.</li>
            <li>Para usar: Mascotes &gt; Itens Especiais, escolha o TM e depois o mascote (a lista mostra só os compatíveis). Depois de liberada, a oculta vira mais uma opção do seletor do card.</li>
          </ul>
        </Sub>
        <Sub title="ZikaShop e Bazar">
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-6 text-slate-400">
            <li>A ZikaShop tem uma aba <strong className="text-slate-200">TMs de Habilidade</strong>, com busca. Cada TM custa 6.500 ZC; em LigaCash o valor é calculado automaticamente (cerca de 590 LC) e acompanha a economia da loja.</li>
            <li>Os cards de TM e de Pedra de Mega Evolução têm o botão <strong className="text-slate-200">Quem pode usar</strong>, que lista os Pokémon beneficiados (mascotes não lançados não aparecem).</li>
            <li>Os TMs são liberados aos poucos pela equipe, conforme o balanceamento. As Pedras de Mega também seguem a liberação de cada mega.</li>
            <li>No Bazar, os TMs ficam em uma vitrine própria, a <strong className="text-slate-200">TMs da Semana</strong>: 5 TMs diferentes que só mudam na segunda-feira, 00:00 (Brasília), sem resorteio. Todos vêm com desconto (mesmas regras das ofertas do Miauvadão, até 20% em TMs), pago pelo cofre, e cada um tem 1 cópia e, depois de comprado, o slot fica apagado até o próximo reset. Os TMs não aparecem mais nas ofertas de 6 em 6 horas.</li>
          </ul>
        </Sub>
        <Sub title="Balanceamento">
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-6 text-slate-400">
            <li>Os valores ainda não são definitivos: com mais de 300 habilidades, vamos organizá-los com o tempo, observando as partidas. Alguns efeitos vão parecer fortes ou fracos demais nesta fase.</li>
            <li>O teto de 20% por habilidade e as regras de limite por categoria são a base; percentuais, ativações e crescimento podem mudar. Mudanças valem para as partidas seguintes e não desfazem times salvos nem compras.</li>
            <li>Também vamos ajustar o preço dos TMs. O combate ainda não tem esquiva de verdade (habilidades de esquiva reduzem o dano).</li>
            <li>Se uma habilidade parecer injusta, avise a equipe com o nome dela e o que aconteceu na partida.</li>
          </ul>
        </Sub>
        <Sub title="Perguntas frequentes">
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-6 text-slate-400">
            <li><strong className="text-slate-200">Valem na Liga Semanal, Rush ou Arena Z?</strong> Na Arena Z, sim. Na Liga Semanal e na Rush, nas ligas que começam a partir de 04/01/2027.</li>
            <li><strong className="text-slate-200">Minha habilidade está desligada ou em 70%. Por quê?</strong> Já há mascotes em campo com habilidades da mesma categoria antes dele. Suba a prioridade dela na montagem de habilidades.</li>
            <li><strong className="text-slate-200">Perco o TM se o mascote evoluir?</strong> Não, o desbloqueio é permanente.</li>
            <li><strong className="text-slate-200">Posso usar um TM em qualquer mascote?</strong> Não, só em quem tem aquela habilidade como oculta; o botão “Quem pode usar” mostra antes de comprar.</li>
            <li><strong className="text-slate-200">O que é a linha “Na Pokédex”?</strong> O que a habilidade faz no jogo oficial. O texto “No combate” explica como ela foi adaptada aqui.</li>
          </ul>
        </Sub>
      </Section>

      <Section id="arena-draft" title="Arena Draft" emoji="🃏">
        <Sub title="Montagem de times">
          <ul className="list-disc space-y-1 pl-5 text-xs leading-6 text-slate-400">
            <li>Times de 12 mascotes, em dois modos: <strong className="text-slate-200">Customizado</strong> (4.500 pontos de status, habilidades livres) e <strong className="text-slate-200">Padrão</strong> (seus mascotes reais; a oculta exige o TM).</li>
            <li>Limite de <strong className="text-slate-200">5 Megas por time</strong> nos dois modos; a montagem bloqueia o excesso e mostra o contador.</li>
            <li>Não é permitido salvar dois times com o mesmo nome; o jogo avisa na hora.</li>
            <li>Na montagem você escolhe a habilidade de cada mascote e vê um resumo das habilidades por categoria.</li>
            <li>Mascotes e megas ainda não liberados pela equipe não aparecem no catálogo.</li>
          </ul>
        </Sub>
        <Sub title="Luta e janelas estratégicas">
          <ul className="list-disc space-y-1 pl-5 text-xs leading-6 text-slate-400">
            <li>A luta é automática e vai até o fim, sem limite de rodadas. Nos turnos 20, 35 e 45 cada lado reorganiza o time em segredo; o último trecho é exibido por completo antes do replay e dos destaques.</li>
            <li>Mascotes derrotados saem do campo sozinhos. Dá para travar a estratégia com menos de 6 mascotes (de 1 até o número de vivos).</li>
            <li>A prioridade das habilidades (montada na tela do time) decide quais ficam ligadas, independente da posição do mascote.</li>
            <li>O log mostra, para cada golpe, o dano, o multiplicador de tipo, a vida restante, o K.O. e as habilidades ativadas (com o n.º de ativações).</li>
            <li>Clique em qualquer mascote para ver forças e fraquezas de tipo, e use o botão “?” para a análise da equipe.</li>
          </ul>
        </Sub>
      </Section>

      {/* ── 10. Arena Z ───────────────────────────────────────────────────── */}
      <Section id="liga-semanal" title="Liga Semanal" emoji="🏆">
        <Sub title="Quem é registrado — mínimo de 18 mascotes">
          <p className="text-xs leading-6 text-slate-400">
            Só são registrados na Liga Semanal jogadores que tenham{" "}
            <strong className="text-slate-200">ao menos 18 mascotes</strong> em
            posse. Quem tiver menos que isso{" "}
            <strong className="text-slate-200">
              não é registrado automaticamente
            </strong>{" "}
            — mesmo com o modo casual desligado. A regra evita filas de W.O.
            durante a semana inteira por equipes que não conseguem ser montadas.
          </p>
          <Note>
            Se você foi removido por ter menos de 18 mascotes, é só conseguir
            mais mascotes (ovos, bazar, eventos): a partir de 18, você volta a
            ser registrado automaticamente na próxima liga.
          </Note>
        </Sub>
      </Section>

      <Section id="arena" title="Arena Z (PvP e PvE)" emoji="⚔️">
        <Sub title="Salas e limites de nível">
          {ET("arena.intro", "text-xs text-slate-400")}
        </Sub>

        <Sub title="Tipos de partida">
          <Table
            headers={["Tipo", "Descrição"]}
            rows={[
              [
                "PvP (vs jogador)",
                "Desafie times de outros jogadores. A sua equipe também pode ser atacada.",
              ],
              [
                "PvE (vs bot)",
                "Enfrente times gerados automaticamente. Limite diário de ganhos em moedas.",
              ],
            ]}
          />
        </Sub>

        <Sub title="Sistema de batalha — Cálculo de dano">
          {ET("arena.batalha", "text-xs text-slate-400")}
        </Sub>

        <Sub title="Recompensas de Arena">
          <Table
            headers={["Evento", "Recompensa"]}
            rows={[
              ["Vitória em PvP", "27% do cofre da equipe derrotada e chance de ovo"],
              ["Derrota em PvP", "A equipe é desfeita e você recebe 63% do cofre"],
              ["Vitória PvE", "ZikaCoins (com limite diário), EXP, comida e chance de ovo"],
              ["Renda passiva", "7 ZC e 14 EXP por mascote por hora, até 24h"],
              [
                "Espólios do chão",
                "Chance aleatória de item extra ao vencer PvP",
              ],
            ]}
          />
        </Sub>

        <Sub title="Limite diário de PvE">
          <Note>{ET("arena.pve.note", "inline")}</Note>
        </Sub>

        <Note>{ET("arena.note", "inline")}</Note>
      </Section>

      {/* ── 7. Economia ───────────────────────────────────────────────────── */}
      <Section id="economia" title="Economia & ZikaCoins" emoji="🪙">
        <Sub title="Fontes de ZikaCoins">
          <Table
            headers={["Fonte", "Valor aproximado"]}
            rows={[
              ...EXPEDITION_LABELS.map(([duration, label]) => [
                `Expedição Padrão — ${label}`,
                `${coinRange(duration, 1)} no Nv.1 · ${coinRange(duration, 100)} no Nv.100`,
              ]),
              ["Vitória em Arena PvP", "27% do cofre adversário"],
              ["PvE (dentro do limite diário)", "variável"],
              ["Venda no Bazar", "livre negociação"],
              ["Código de resgate", "definido pelo admin"],
            ]}
          />
        </Sub>

        <Sub title="Gastos principais">
          <Table
            headers={["Gasto", "Custo"]}
            rows={[
              [
                "Troca global de um slot do Miauvadão",
                "250 ZC (1× por rotação de 6h)",
              ],
              ["Taxa de listagem no Bazar", "definida pelo admin"],
              ["Compras na ZikaShop", "variável por item"],
              ["Pacotes de figurinhas", "definido por pacote"],
            ]}
          />
        </Sub>

        <Note>{ET("economia.note", "inline")}</Note>
      </Section>

      {/* ── 8. Bazar ──────────────────────────────────────────────────────── */}
      <Section id="bazar" title="Bazar" emoji="🏪">
        <Sub title="O que é o Bazar">
          {ET("bazar.intro", "text-xs text-slate-400")}
        </Sub>

        <Sub title="Regras gerais">
          <Table
            headers={["Regra", "Detalhe"]}
            rows={[
              [
                "Limite de anúncios simultâneos",
                "8 anúncios ativos por jogador",
              ],
              ["Duração máxima do anúncio", "30 dias"],
              [
                "Taxa de listagem",
                "cobrada ao criar o anúncio (vai ao cofre do Miauvadão)",
              ],
              [
                "Propostas de troca",
                "O anunciante aceita ou recusa manualmente",
              ],
            ]}
          />
        </Sub>

        <Sub title="Miauvadão — Ofertas especiais">
          {ET("bazar.miauvadao", "text-xs text-slate-400")}
        </Sub>

        <Sub title="Rebote do Miauvadão">
          <p className="text-xs leading-6 text-slate-400">
            Quando os jogadores mais rápidos zeram o estoque de um slot, quem ficou de fora ganha uma segunda chance: o <strong className="text-slate-200">Rebote</strong>.
            Ele aparece logo abaixo das 3 ofertas, com um cartão para cada slot esgotado, e espelha sempre o item atual do slot (se o slot for trocado, o Rebote acompanha).
          </p>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs leading-6 text-slate-400">
            <li><strong className="text-slate-200">Quando:</strong> só nos <strong className="text-slate-200">primeiros 25 minutos</strong> depois de cada rotação do Bazar (04:00, 10:00, 16:00 e 22:00). Passou esse tempo, os Rebotes desaparecem até a próxima rotação.</li>
            <li><strong className="text-slate-200">Quem pode:</strong> quem <strong className="text-slate-200">não comprou nenhum slot do Miauvadão</strong> naquela rotação. Comprar em qualquer um dos 3 slots (inclusive pela carga de compra) tira o direito ao Rebote. O slot exclusivo &quot;Só pra você&quot; e as TMs da Semana não contam.</li>
            <li><strong className="text-slate-200">Quanto custa:</strong> o mesmo item do slot com um desconto <strong className="text-slate-200">5 pontos percentuais menor</strong> que o do slot original. Dá para pagar em ZC ou LigaCash, e o desconto sai do cofre como nas compras normais.</li>
            <li><strong className="text-slate-200">Limites:</strong> só <strong className="text-slate-200">1 cópia</strong> de cada item e no máximo <strong className="text-slate-200">2 Rebotes por rotação</strong>. Depois disso, só na próxima rotação. O Rebote não gasta o estoque do Miauvadão (o limite extra existe só para jogadores elegíveis), mas <strong className="text-slate-200">consome uma das suas 2 cargas de compra</strong>, como qualquer compra do Miauvadão. Cada cartão mostra um timer até o fim da janela.</li>
            <li><strong className="text-slate-200">Vinculado à conta:</strong> o item comprado no Rebote traz a etiqueta <strong className="text-cyan-200">🔒 Vinculado à conta</strong>. Você pode usá-lo normalmente, mas ele <strong className="text-slate-200">não pode ser vendido, anunciado, leiloado, oferecido em proposta ou troca</strong> nem entrar na fusão de ovos.</li>
            <li><strong className="text-slate-200">Inventário:</strong> itens vinculados nunca se misturam com os comuns. Eles aparecem em um cartão separado (Itens Especiais), a comida e os doces têm um contador próprio e os ovos mostram a etiqueta. Se você tem unidades comuns e vinculadas do mesmo item, ao usar o item as comuns são gastas primeiro.</li>
          </ul>
        </Sub>
      </Section>

      {/* ── 9. TCG ────────────────────────────────────────────────────────── */}
      <Section id="tcg" title="Partidas TCG" emoji="🃏">
        <Sub title="Sistema de pontuação">
          <Table
            headers={["Resultado", "Pontos", "EXP ao mascote"]}
            rows={[
              ["Vitória", "+3 pontos + prêmios", `${EXP_REWARDS.MATCH_PLAYED + EXP_REWARDS.MATCH_WIN} EXP`],
              ["Derrota", "+0 pontos", `${EXP_REWARDS.MATCH_PLAYED} EXP`],
              [
                "Partida jogada (qualquer)",
                "contabiliza para streaks e conquistas",
                "—",
              ],
            ]}
          />
        </Sub>

        <Sub title="Prêmios de partida">
          {ET("tcg.premios", "text-xs text-slate-400")}
        </Sub>

        <Sub title="Insígnias de Ginásio">
          {ET("tcg.insignias", "text-xs text-slate-400")}
          <Table
            headers={["Insígnia", "Tipo"]}
            rows={[
              ["Boulder (Pedra)", "Defesa"],
              ["Cascade (Água)", "Velocidade"],
              ["Thunder (Elétrico)", "Ataque"],
              ["Rainbow (Grama)", "Cura"],
              ["Soul (Psíquico)", "Habilidade"],
              ["Marsh (Fantasma)", "Controle"],
              ["Volcano (Fogo)", "Poder Bruto"],
              ["Earth (Lutador)", "Resistência"],
            ]}
          />
        </Sub>
      </Section>

      {/* ── 10. Torneios ──────────────────────────────────────────────────── */}
      <Section id="torneios" title="Torneios & Ranking" emoji="🏆">
        <Sub title="Formatos de torneio">
          <Table
            headers={["Formato", "Descrição"]}
            rows={[
              [
                "Semana Normal",
                "Partidas livres entre jogadores. Pontuam V/D, prêmios e insígnias.",
              ],
              [
                "Guerra de Times",
                "Jogadores divididos em times. Média de pontos decide o vencedor.",
              ],
              [
                "Desafio de Insígnia",
                "Partida oficial entre detentor e desafiante de uma insígnia.",
              ],
            ]}
          />
        </Sub>

        <Sub title="Ranking Geral">
          {ET("torneios.ranking", "text-xs text-slate-400")}
        </Sub>

        <Sub title="Conquistas">
          {ET("torneios.conquistas", "text-xs text-slate-400")}
        </Sub>
      </Section>

      {/* ── 11. Passe Apoiador ────────────────────────────────────────────── */}
      <Section id="apoiador" title="Passe Apoiador" emoji="🌟">
        <Sub title="Benefícios do Passe">
          <Table
            headers={["Benefício", "Detalhe"]}
            rows={[
              [
                "Dias de bônus liberados por calendário",
                "um dia de bônus por dia corrido",
              ],
              [
                "SUS grátis",
                "o Atendimento SUS da Arena Z não custa ZC",
              ],
              [
                "Laboratório mais barato",
                "50% de desconto na primeira análise de cada mascote",
              ],
              [
                "Itens exclusivos",
                "acesso a cosméticos e itens exclusivos de apoiador",
              ],
            ]}
          />
        </Sub>
        <Note>{ET("apoiador.note", "inline")}</Note>
      </Section>

      {/* Rodapé */}
      <div className="rounded-xl border border-border/40 bg-slate-900/30 px-4 py-3 text-[11px] text-slate-500 text-center">
        {ET("footer")}
      </div>
    </div>
  );
}
