import assert from "node:assert/strict";
import test from "node:test";
import { parseSurvey, SURVEY_CHOICES, SURVEY_SCALES, SURVEY_YESNO, surveyOpen, type SurveyAnswers } from "./season2-survey";

const full = (): SurveyAnswers => ({
  choices: Object.fromEntries(SURVEY_CHOICES.map((q) => [q.id, [0]])),
  scales: Object.fromEntries(SURVEY_SCALES.map((q) => [q.id, 3])),
  yesno: Object.fromEntries(SURVEY_YESNO.map((q) => [q.id, { yes: true, note: " n " }])),
  promo: "divulgar",
  comment: "  oi ",
  extra: " dica ",
});

test("aceita completa e limpa o comentário; comentário é opcional", () => {
  const r = parseSurvey(full());
  assert.ok(r.ok && r.answers.comment === "oi");
  assert.ok(parseSurvey({ ...full(), comment: undefined, extra: undefined, promo: undefined }).ok);
  assert.ok(r.answers.extra === "dica" && r.answers.yesno.lcPreco.note === "n" && r.answers.yesno.lcSustento.note === "");
});

test("sugestão de divulgação só vale para quem respondeu Sim ao jogo aberto", () => {
  const a = full();
  const sim = parseSurvey(a);
  assert.ok(sim.ok && sim.answers.promo === "divulgar");
  a.yesno.publico.yes = false;
  const nao = parseSurvey(a);
  assert.ok(nao.ok && nao.answers.promo === "");
});

test("recusa incompleta, opção inexistente, excesso e escala fora de 1 a 5", () => {
  const bad = (f: (a: SurveyAnswers) => void) => { const a = full(); f(a); assert.equal(parseSurvey(a).ok, false); };
  bad((a) => { delete a.choices.motivo; });
  bad((a) => { a.choices.motivo = [99]; });
  bad((a) => { a.choices.motivo = [0, 1, 2]; });
  bad((a) => { a.choices.tcg = [0, 1]; });
  bad((a) => { delete a.scales.podio; });
  bad((a) => { a.scales.podio = 6; });
  bad((a) => { delete a.yesno.lcPreco; });
  bad((a) => { (a.yesno.lcPreco as { yes: unknown }).yes = "sim"; });
  assert.equal(parseSurvey(null).ok, false);
});

test("janela: 26/12 00:00 até 05/01 23:59 BRT", () => {
  assert.equal(surveyOpen(new Date("2026-12-25T23:59:00-03:00")), false);
  assert.equal(surveyOpen(new Date("2026-12-26T00:00:00-03:00")), true);
  assert.equal(surveyOpen(new Date("2027-01-05T23:59:00-03:00")), true);
  assert.equal(surveyOpen(new Date("2027-01-06T00:00:00-03:00")), false);
});
