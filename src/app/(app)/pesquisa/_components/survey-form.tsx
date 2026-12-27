"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Send } from "lucide-react";
import { SURVEY_CHOICES, SURVEY_COMMENT_MAX, SURVEY_EXTRA_QUESTION, SURVEY_OPEN_QUESTION, SURVEY_PROMO_QUESTION, SURVEY_SCALES, SURVEY_SCALE_LABELS, SURVEY_SEEN_KEY, SURVEY_YESNO, type SurveyAnswers } from "@/lib/season2-survey";
import { markAccountSeen } from "../../_components/account-seen";
import { submitSurveyAction } from "../actions";
import { SurveyEgg } from "./survey-egg";

const CSS = `
.sv-in{animation:sv-in .45s cubic-bezier(.2,.8,.3,1) both}
.sv-shake{animation:sv-shake .4s ease-out}
.sv-opt{transition:background-color .18s,border-color .18s,transform .12s}
.sv-opt:active{transform:scale(.97)}
.sv-opt .mark svg{transform:scale(0);transition:transform .25s cubic-bezier(.2,.9,.3,1.6)}
.sv-opt:has(:checked) .mark svg{transform:scale(1)}
.sv-num:has(:checked){animation:sv-pop .32s cubic-bezier(.2,.9,.3,1.5);background:var(--c);border-color:var(--c);color:#12121f}
.sv-reveal{animation:sv-reveal .3s ease-out both}
.sv-bit{animation:sv-bit 1.3s cubic-bezier(.1,.7,.4,1) .75s both}
@keyframes sv-in{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@keyframes sv-shake{20%,60%{transform:translateX(-7px)}40%,80%{transform:translateX(7px)}}
@keyframes sv-pop{40%{transform:scale(1.14)}}
@keyframes sv-reveal{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@keyframes sv-bit{0%{opacity:0;transform:translate(0,0)}10%{opacity:1}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
@media (prefers-reduced-motion:reduce){.sv-in,.sv-shake,.sv-reveal,.sv-num:has(:checked){animation:none}.sv-bit{display:none}.sv-opt,.sv-opt .mark svg,.sv-track{transition:none!important}}
`;

const STEPS = [
  { title: "Seu jogo", intro: "O que você gosta e o que falta." },
  { title: "Temporada 1", intro: "Marque o quanto você concorda com cada frase." },
  { title: "LC e Passe", intro: "Pode ser sincero: queremos melhorar." },
  { title: "O futuro", intro: "Suas ideias para a Temporada 2." },
];
const YESNO_STEP3 = SURVEY_YESNO.filter((q) => q.id !== "publico");
const YESNO_STEP4 = SURVEY_YESNO.filter((q) => q.id === "publico");
const TOTAL = SURVEY_CHOICES.length + SURVEY_SCALES.length + SURVEY_YESNO.length;
const SCALE_COLORS = ["#fb7185", "#fb9f6b", "#f5d565", "#a9d978", "#5fcf8f"];
const textareaCls = "w-full rounded-xl border border-white/10 bg-[#0c0c18] px-3 py-2.5 text-base text-slate-100 transition-colors placeholder:text-slate-500 focus:border-[#FFCB05]/70 focus:outline-none sm:text-sm";
const optionCls = "sv-opt relative flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/[.03] px-3.5 py-2.5 text-sm text-slate-200 hover:border-white/25 has-[:checked]:border-[#FFCB05] has-[:checked]:bg-[#FFCB05]/[.12] has-[:checked]:text-white has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#FFCB05] has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-[#0f0f1a]";
const BITS = Array.from({ length: 22 }, (_, i) => {
  const t = (i / 22) * Math.PI * 2, d = 90 + (i % 4) * 22;
  return { x: Math.round(Math.cos(t) * d), y: Math.round(Math.sin(t) * d) - 40, r: (i * 97) % 540, c: ["#ffcb05", "#7db46c", "#f8edcf", "#fb7185"][i % 4] };
});

function Mark({ round = false }: { round?: boolean }) {
  return <span className={`mark flex h-5 w-5 shrink-0 items-center justify-center border-2 border-current ${round ? "rounded-full" : "rounded-md"} [label:has(:checked)_&]:border-[#FFCB05] [label:has(:checked)_&]:bg-[#FFCB05]`} aria-hidden><Check size={14} strokeWidth={4} className="text-[#12121f]" /></span>;
}

export function SurveyForm({ initial, preview }: { initial: SurveyAnswers | null; preview: boolean }) {
  const [a, setA] = useState<SurveyAnswers>(initial ?? { choices: {}, scales: {}, yesno: {}, promo: "", comment: "", extra: "" });
  const [step, setStep] = useState(0);
  const [missing, setMissing] = useState<{ id: string; n: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // Quem abriu a pesquisa não precisa mais do convite.
  useEffect(() => { if (!preview) markAccountSeen(SURVEY_SEEN_KEY); }, [preview]);
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo({ top: 0 });
    titleRef.current?.focus({ preventScroll: true });
  }, [step, done]);

  const isAnswered = (id: string) => Boolean(a.choices[id]?.length || a.scales[id] || a.yesno[id]);
  const stepIds = [SURVEY_CHOICES, SURVEY_SCALES, YESNO_STEP3, YESNO_STEP4].map((qs) => qs.map((q) => q.id));
  const answered = stepIds.flat().filter(isAnswered).length;
  const wantsPublic = a.yesno.publico?.yes === true;
  const last = step === STEPS.length - 1;

  const answer = (id: string, update: (p: SurveyAnswers) => SurveyAnswers) => { setA(update); if (missing?.id === id) setMissing(null); };
  const pick = (id: string, max: number, i: number, on: boolean) => answer(id, (p) => {
    const cur = p.choices[id] ?? [];
    return { ...p, choices: { ...p.choices, [id]: max === 1 ? [i] : on ? [...cur, i] : cur.filter((x) => x !== i) } };
  });
  const setYesNo = (id: string, patch: { yes?: boolean; note?: string }) => answer(id, (p) => ({ ...p, yesno: { ...p.yesno, [id]: { ...(p.yesno[id] ?? { yes: false, note: "" }), ...patch } } }));
  const go = (to: number) => { moved.current = true; setMissing(null); setError(null); setStep(to); };

  const next = () => {
    const gap = stepIds[step].find((id) => !isAnswered(id));
    if (gap) {
      setMissing((m) => ({ id: gap, n: (m?.n ?? 0) + 1 }));
      const el = document.getElementById(`sv-${gap}`);
      el?.scrollIntoView({ block: "center" });
      el?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
      return;
    }
    if (!last) return go(step + 1);
    moved.current = true;
    if (preview) return setDone(true);
    start(async () => {
      setError(null);
      const r = await submitSurveyAction(a).catch(() => ({ ok: false, error: "Sem conexão. Tente de novo." }));
      if (r.ok) setDone(true); else setError(r.error ?? "Não foi possível enviar.");
    });
  };

  const question = (id: string, i: number, text: string, hint: string | null, body: ReactNode) => {
    const bad = missing?.id === id;
    return (
      <div key={id} className="sv-in" style={{ animationDelay: `${Math.min(i, 7) * 55}ms` }}>
        <fieldset id={`sv-${id}`} key={bad ? missing.n : 0} className={`min-w-0 rounded-2xl border bg-[#15152a] p-4 sm:p-6 ${bad ? "sv-shake border-rose-400/70" : "border-white/[.07]"}`}>
          <legend className="sr-only">{text}</legend>
          <p className="mb-3.5 text-pretty text-base font-bold leading-snug text-white" aria-hidden>{text}{hint && <span className="ml-1.5 whitespace-nowrap text-sm font-normal text-slate-400">{hint}</span>}</p>
          {body}
          {bad && <p role="alert" className="mt-3 text-sm font-semibold text-rose-300">Escolha uma resposta para continuar.</p>}
        </fieldset>
      </div>
    );
  };

  const yesNo = (q: (typeof SURVEY_YESNO)[number], i: number) => {
    const cur = a.yesno[q.id];
    return question(q.id, i, q.text, null, (
      <>
        <div className="grid grid-cols-2 gap-2.5">
          {[true, false].map((yes) => (
            <label key={String(yes)} className={optionCls}>
              <input type="radio" name={q.id} checked={cur?.yes === yes} onChange={() => setYesNo(q.id, { yes })} className="sr-only" />
              <Mark round />{yes ? "Sim" : "Não"}
            </label>
          ))}
        </div>
        {q.note && cur && (
          <label className="sv-reveal mt-3.5 block text-sm text-slate-400">Quer explicar? (opcional)
            <textarea rows={2} maxLength={SURVEY_COMMENT_MAX} value={cur.note} onChange={(e) => setYesNo(q.id, { note: e.target.value })} className={`mt-1.5 ${textareaCls}`} />
          </label>
        )}
      </>
    ));
  };

  const textQuestion = (id: "promo" | "comment" | "extra", i: number, text: string) => (
    <div key={id} className="sv-in rounded-2xl border border-white/[.07] bg-[#15152a] p-4 sm:p-6" style={{ animationDelay: `${i * 55}ms` }}>
      <label htmlFor={`sv-text-${id}`} className="mb-3 block text-pretty text-base font-bold leading-snug text-white">{text}<span className="ml-1.5 whitespace-nowrap text-sm font-normal text-slate-400">(opcional)</span></label>
      <textarea id={`sv-text-${id}`} rows={4} maxLength={SURVEY_COMMENT_MAX} value={a[id]} onChange={(e) => setA((p) => ({ ...p, [id]: e.target.value }))} className={textareaCls} />
    </div>
  );

  if (done) return (
    <div className="mx-auto max-w-xl px-2 py-10 text-center sm:py-16">
      <style>{CSS}</style>
      <div className="relative mx-auto w-36 sm:w-44">
        <SurveyEgg open className="relative w-full" />
        <div className="pointer-events-none absolute left-1/2 top-1/2" aria-hidden>
          {BITS.map((b, i) => <span key={i} className="sv-bit absolute h-2 w-2 rounded-sm" style={{ background: b.c, ["--x" as string]: `${b.x}px`, ["--y" as string]: `${b.y}px`, ["--r" as string]: `${b.r}deg` }} />)}
        </div>
      </div>
      <h1 ref={titleRef} tabIndex={-1} className="font-pixel mt-8 text-balance text-lg leading-relaxed text-[#FFCB05] focus:outline-none sm:text-xl">Você ajudou a chocar a Temporada 2!</h1>
      <p className="mx-auto mt-3 max-w-md text-pretty text-base text-slate-300">{preview ? "Prévia de admin: nada foi gravado." : "Suas respostas foram enviadas. Você pode mudar de ideia e editar até 05/01."}</p>
      {preview && <a href="/admin#pesquisa" className="mr-2 mt-6 inline-flex h-12 items-center rounded-xl bg-[#FFCB05] px-5 text-sm font-bold text-[#12121f] transition-colors hover:bg-[#ffd83d]">Ver resultados</a>}
      <button type="button" onClick={() => { setDone(false); go(0); }} className="mt-6 inline-flex h-12 items-center rounded-xl border border-white/15 px-5 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/5">Rever respostas</button>
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl">
      <style>{CSS}</style>
      {step === 0 ? (
        <header className="flex items-center gap-4 pb-6 pt-2 sm:gap-8 sm:pb-8">
          <div className="min-w-0 flex-1">
            <h1 ref={titleRef} tabIndex={-1} className="font-pixel text-balance text-lg leading-relaxed text-[#FFCB05] focus:outline-none sm:text-2xl sm:leading-relaxed">Ajude a chocar a Temporada 2</h1>
            <p className="mt-2 text-pretty text-sm leading-relaxed text-slate-300 sm:text-base">São 4 etapas curtas. Suas respostas ajudam a decidir o que entra no jogo em 2027.</p>
          </div>
          <div className="sv-idle w-20 shrink-0 sm:w-32"><SurveyEgg progress={answered / TOTAL} className="w-full" /></div>
        </header>
      ) : (
        <header className="pb-5 pt-1">
          <h1 ref={titleRef} tabIndex={-1} className="font-pixel text-base leading-relaxed text-[#FFCB05] focus:outline-none sm:text-xl">{STEPS[step].title}</h1>
          <p className="mt-1 text-sm text-slate-300 sm:text-base">{STEPS[step].intro}</p>
        </header>
      )}
      {preview && <p className="mb-4 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm text-amber-200">Prévia de admin: o envio não é gravado. <a href="/admin#pesquisa" className="font-bold text-[#FFCB05] underline">Ver resultados</a></p>}

      <form noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
        <div key={step} className="space-y-3.5 sm:space-y-4">
          {step === 0 && SURVEY_CHOICES.map((q, n) => {
            const cur = a.choices[q.id] ?? [];
            return question(q.id, n, q.text, q.max > 1 ? `(até ${q.max})` : null, (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {q.options.map((o, i) => (
                  <label key={o} className={optionCls}>
                    <input type={q.max === 1 ? "radio" : "checkbox"} name={q.id} checked={cur.includes(i)} disabled={q.max > 1 && cur.length >= q.max && !cur.includes(i)} onChange={(e) => pick(q.id, q.max, i, e.target.checked)} className="sr-only" />
                    <Mark round={q.max === 1} />{o}
                  </label>
                ))}
              </div>
            ));
          })}

          {step === 1 && SURVEY_SCALES.map((q, n) => {
            const cur = a.scales[q.id];
            return question(q.id, n, q.text, null, (
              <>
                <div className="grid grid-cols-5 gap-2 sm:gap-3">
                  {SURVEY_SCALE_LABELS.map((label, i) => (
                    <label key={label} className="sv-opt sv-num relative flex h-12 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[.03] text-base font-bold tabular-nums text-slate-200 hover:border-white/25 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white" style={{ ["--c" as string]: SCALE_COLORS[i] }}>
                      <input type="radio" name={q.id} aria-label={`${i + 1}: ${label}`} checked={cur === i + 1} onChange={() => answer(q.id, (p) => ({ ...p, scales: { ...p.scales, [q.id]: i + 1 } }))} className="sr-only" />
                      {i + 1}
                    </label>
                  ))}
                </div>
                <div className="mt-2 flex h-5 items-center justify-between text-xs text-slate-400" aria-hidden>
                  {cur ? <span key={cur} className="sv-reveal mx-auto text-sm font-semibold" style={{ color: SCALE_COLORS[cur - 1] }}>{SURVEY_SCALE_LABELS[cur - 1]}</span> : <><span>Discordo totalmente</span><span>Concordo totalmente</span></>}
                </div>
              </>
            ));
          })}

          {step === 2 && YESNO_STEP3.map(yesNo)}

          {step === 3 && <>
            {YESNO_STEP4.map(yesNo)}
            {wantsPublic && textQuestion("promo", 0, SURVEY_PROMO_QUESTION)}
            {textQuestion("comment", 1, SURVEY_OPEN_QUESTION)}
            {textQuestion("extra", 2, SURVEY_EXTRA_QUESTION)}
          </>}
        </div>

        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-400/40 bg-rose-400/10 p-3 text-sm text-rose-200">{error}</p>}

        <div className="sticky bottom-[max(.75rem,env(safe-area-inset-bottom))] z-30 mt-6 flex items-center gap-3 rounded-2xl border border-white/10 bg-[#1d1d38] p-2.5 shadow-[0_12px_32px_rgba(0,0,0,.55)]">
          {step > 0
            ? <button type="button" onClick={() => go(step - 1)} aria-label="Voltar" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/10"><ArrowLeft size={20} /></button>
            : <div key={answered} className={`w-9 shrink-0 pl-1 ${answered ? "sv-wobble" : ""}`}><SurveyEgg progress={answered / TOTAL} className="w-full" /></div>}
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-2 text-xs text-slate-300"><span className="truncate">Etapa {step + 1} de {STEPS.length}</span><span className="shrink-0 tabular-nums max-[359px]:hidden">{answered}/{TOTAL}</span></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/40" role="progressbar" aria-label="Perguntas respondidas" aria-valuemin={0} aria-valuemax={TOTAL} aria-valuenow={answered}>
              <div className="sv-track h-full w-full origin-left rounded-full bg-[#FFCB05] transition-transform duration-500 ease-out" style={{ transform: `scaleX(${answered / TOTAL})` }} />
            </div>
          </div>
          <button type="submit" disabled={pending} className="sv-opt inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-[#FFCB05] px-4 text-sm font-bold text-[#12121f] hover:bg-[#ffd83d] disabled:opacity-60 sm:px-6">
            {pending ? "Enviando..." : last ? <>Enviar <Send size={17} /></> : <>Continuar <ArrowRight size={18} /></>}
          </button>
        </div>
        <p className="mt-4 text-pretty text-center text-xs leading-relaxed text-slate-400">A resposta fica ligada à sua conta para garantir uma por jogador. A equipe vê os totais e os comentários sem o seu nome.</p>
      </form>
    </div>
  );
}
