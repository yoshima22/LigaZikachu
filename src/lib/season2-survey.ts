// Pesquisa da Temporada 2: perguntas, janela e validação. Puro (sem prisma), serve ao cliente e ao servidor.
export const SURVEY_OPENS_AT = new Date("2026-12-26T00:00:00-03:00");
/** Aberta até o fim de 05/01/2027 (BRT). */
export const SURVEY_CLOSES_AT = new Date("2027-01-06T00:00:00-03:00");
export const SURVEY_INVITE_IMAGE = "https://fwxqywivezsixamietps.supabase.co/storage/v1/object/public/assets/events/temporada-2/convite-pesquisa.webp";
export const surveyOpen = (now = new Date()) => now >= SURVEY_OPENS_AT && now < SURVEY_CLOSES_AT;

/** Cada resposta é uma linha de app_settings: `survey-t2:<playerId>`. */
export const SURVEY_KEY_PREFIX = "survey-t2:";
export const SURVEY_SEEN_KEY = "survey-t2-invite";
export const SURVEY_COMMENT_MAX = 1000;

export type SurveyChoice = { id: string; text: string; max: number; options: string[] };
export type SurveyScale = { id: string; text: string };

// As respostas guardam o ÍNDICE da opção: depois de publicar, não reordenar nem remover opções.
export const SURVEY_CHOICES: SurveyChoice[] = [
  { id: "motivo", text: "O que mais te faz entrar no jogo?", max: 2, options: ["Criar mascotes", "Combates e ligas", "TCG", "Bazar e economia", "Eventos", "Comunidade"] },
  { id: "mais", text: "O que você quer ver mais na Temporada 2?", max: 3, options: ["Liga Semanal", "Rush", "PvP da Arena", "Arena Draft", "PvE e raids", "Torneios TCG", "Histórias e laços"] },
  { id: "afasta", text: "O que mais te afasta de um modo?", max: 1, options: ["Falta de tempo", "Difícil de entender", "Sem chance de ganhar", "Prêmio fraco", "Poucos jogadores", "Repetitivo"] },
  { id: "rush", text: "Por que você não joga a Rush toda semana?", max: 1, options: ["Já jogo", "Esqueço de me inscrever", "Não tenho mascotes para a regra", "Horário", "Não me interessa"] },
  { id: "novidade", text: "Qual novidade você jogaria primeiro?", max: 1, options: ["Liga com divisões (Série A, B e C)", "Rei do Rio permanente", "Modo Abismo", "Desafios PvE", "Torneios em duplas"] },
  { id: "tcg", text: "Qual formato de TCG você prefere?", max: 1, options: ["Liga longa", "Copa mensal de um dia", "Presencial", "Não jogo TCG"] },
  { id: "premio", text: "Que prêmio mais te motiva?", max: 2, options: ["ZikaCoins", "Ovos e mascotes", "Título e banner", "Itens de treino", "Álbum e Pokédex"] },
];

export const SURVEY_SCALES: SurveyScale[] = [
  { id: "satisfacao", text: "Fiquei satisfeito com a Temporada 1." },
  { id: "podio", text: "Sinto que tenho chance de chegar ao pódio da Liga Semanal." },
  { id: "combate", text: "Entendo por que ganhei ou perdi um combate." },
  { id: "acompanhar", text: "É fácil acompanhar todos os modos e sistemas." },
  { id: "diario", text: "Consigo aproveitar o jogo sem precisar entrar todo dia." },
  { id: "novato", text: "Um jogador novo consegue alcançar os veteranos." },
  { id: "economia", text: "Os preços e ganhos de ZikaCoins são equilibrados." },
  { id: "habilidades", text: "Sei montar um time usando habilidades." },
  { id: "esforco", text: "Os prêmios das ligas compensam o esforço." },
];
export const SURVEY_SCALE_LABELS = ["Discordo totalmente", "Discordo", "Neutro", "Concordo", "Concordo totalmente"];
export const SURVEY_OPEN_QUESTION = "Se pudesse mudar uma coisa na Temporada 2, o que seria?";

export const SURVEY_EXTRA_QUESTION = "Quer deixar mais alguma opinião ou dica?";

/** Sim ou não; com `note`, abre um campo de opinião opcional. */
export type SurveyYesNo = { id: string; text: string; note: boolean };
export const SURVEY_YESNO: SurveyYesNo[] = [
  { id: "lcPreco", text: "Você acha o preço dos LC justo (em reais)?", note: true },
  { id: "lcExperiencia", text: "Você acha que os LC estragam a experiência dos jogadores que não compram?", note: true },
  { id: "lcSustento", text: "Você sabia que os LC são o que mantém o jogo no ar?", note: false },
  { id: "passeBeneficios", text: "Você acha que o Passe de Apoiador ainda concede bons benefícios aos assinantes?", note: true },
  { id: "passeSugestao", text: "Recentemente houve uma queda grande nas assinaturas do Passe de Apoiador. Você tem alguma sugestão?", note: true },
  { id: "publico", text: "Você gostaria que o jogo fosse aberto ao público externo? Se sim, que benefício acha que isso traria?", note: true },
];
/** Só aparece para quem respondeu Sim em `publico`. */
export const SURVEY_PROMO_QUESTION = "Qual é a sua sugestão para divulgar o jogo?";

export type SurveyAnswers = {
  choices: Record<string, number[]>;
  scales: Record<string, number>;
  yesno: Record<string, { yes: boolean; note: string }>;
  promo: string;
  comment: string;
  extra: string;
};
const cleanText = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, SURVEY_COMMENT_MAX) : "");

/** Valida o que veio do cliente e devolve só os campos conhecidos. */
export function parseSurvey(input: unknown): { ok: true; answers: SurveyAnswers } | { ok: false; error: string } {
  const raw = (input && typeof input === "object" ? input : {}) as { choices?: Record<string, unknown>; scales?: Record<string, unknown>; yesno?: Record<string, { yes?: unknown; note?: unknown } | null>; promo?: unknown; comment?: unknown; extra?: unknown };
  const answers: SurveyAnswers = { choices: {}, scales: {}, yesno: {}, promo: "", comment: cleanText(raw.comment), extra: cleanText(raw.extra) };
  for (const q of SURVEY_CHOICES) {
    const picks = raw.choices?.[q.id];
    if (!Array.isArray(picks) || picks.length === 0) return { ok: false, error: `Falta responder: ${q.text}` };
    const unique = [...new Set(picks)];
    if (unique.length > q.max || !unique.every((i) => Number.isInteger(i) && i >= 0 && i < q.options.length)) return { ok: false, error: `Resposta inválida em: ${q.text}` };
    answers.choices[q.id] = (unique as number[]).sort((a, b) => a - b);
  }
  for (const q of SURVEY_SCALES) {
    const n = raw.scales?.[q.id];
    if (n == null) return { ok: false, error: `Falta responder: ${q.text}` };
    if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > 5) return { ok: false, error: `Resposta inválida em: ${q.text}` };
    answers.scales[q.id] = n as number;
  }
  for (const q of SURVEY_YESNO) {
    const r = raw.yesno?.[q.id];
    if (typeof r?.yes !== "boolean") return { ok: false, error: `Falta responder: ${q.text}` };
    answers.yesno[q.id] = { yes: r.yes, note: q.note ? cleanText(r.note) : "" };
  }
  if (answers.yesno.publico.yes) answers.promo = cleanText(raw.promo);
  return { ok: true, answers };
}
