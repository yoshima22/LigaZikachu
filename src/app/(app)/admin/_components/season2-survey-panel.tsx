import { prisma } from "@/lib/prisma";
import { Card, CardTitle } from "@/components/ui/card";
import { parseSurvey, SURVEY_CHOICES, SURVEY_EXTRA_QUESTION, SURVEY_KEY_PREFIX, SURVEY_OPEN_QUESTION, SURVEY_PROMO_QUESTION, SURVEY_SCALES, SURVEY_YESNO } from "@/lib/season2-survey";

function Bar({ label, n, total }: { label: string; n: number; total: number }) {
  const pct = total ? Math.round((n / total) * 100) : 0;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-3 text-xs">
      <span className="text-slate-300">{label}</span>
      <span className="text-right tabular-nums text-slate-400">{n} ({pct}%)</span>
      <span className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-full bg-white/5"><span className="block h-full rounded-full bg-[#FFCB05]" style={{ width: `${pct}%` }} /></span>
    </div>
  );
}

function Texts({ title, items }: { title?: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-3">
      {title && <h3 className="mb-2 mt-6 text-sm font-bold text-white">{title}</h3>}
      <ul className="space-y-1.5 text-sm text-slate-300">{items.map((c, i) => <li key={i} className="whitespace-pre-wrap break-words rounded-lg bg-white/[.03] p-2">{c}</li>)}</ul>
    </div>
  );
}

/** Resultados da pesquisa da Temporada 2 (totais e comentários sem nome). */
export async function Season2SurveyPanel() {
  const rows = await prisma.appSetting.findMany({ where: { key: { startsWith: SURVEY_KEY_PREFIX } }, select: { value: true }, orderBy: { updatedAt: "desc" } });
  const all = rows.flatMap((r) => { const p = parseSurvey(r.value); return p.ok ? [p.answers] : []; });
  return (
    <Card>
      <CardTitle>Pesquisa da Temporada 2</CardTitle>
      <p className="mt-1 text-sm text-slate-400">{all.length} resposta(s). Nas perguntas com mais de uma escolha, a soma passa de 100%. <a href="/pesquisa" className="text-[#FFCB05] underline">Ver prévia</a></p>
      {all.length > 0 && (
        <>
          <div className="mt-5 grid gap-6 md:grid-cols-2">
            {SURVEY_CHOICES.map((q) => (
              <section key={q.id} className="space-y-2">
                <h3 className="text-sm font-bold text-white">{q.text}</h3>
                {q.options.map((o, i) => <Bar key={o} label={o} n={all.filter((a) => a.choices[q.id].includes(i)).length} total={all.length} />)}
              </section>
            ))}
          </div>
          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500"><tr><th className="py-1 pr-3">Concordância (1 a 5)</th><th className="px-2 text-center">Média</th>{[1, 2, 3, 4, 5].map((n) => <th key={n} className="px-2 text-center">{n}</th>)}</tr></thead>
              <tbody>
                {SURVEY_SCALES.map((q) => (
                  <tr key={q.id} className="border-t border-border/60">
                    <td className="py-1.5 pr-3 text-slate-200">{q.text}</td>
                    <td className="px-2 text-center font-bold tabular-nums text-[#FFCB05]">{(all.reduce((s, a) => s + a.scales[q.id], 0) / all.length).toFixed(1).replace(".", ",")}</td>
                    {[1, 2, 3, 4, 5].map((n) => <td key={n} className="px-2 text-center tabular-nums text-slate-400">{all.filter((a) => a.scales[q.id] === n).length}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            {SURVEY_YESNO.map((q) => (
              <section key={q.id} className="space-y-2">
                <h3 className="text-sm font-bold text-white">{q.text}</h3>
                {[true, false].map((yes) => <Bar key={String(yes)} label={yes ? "Sim" : "Não"} n={all.filter((a) => a.yesno[q.id].yes === yes).length} total={all.length} />)}
                <Texts items={all.flatMap((a) => { const r = a.yesno[q.id]; return r.note ? [`${r.yes ? "Sim" : "Não"}: ${r.note}`] : []; })} />
              </section>
            ))}
          </div>
          <Texts title={SURVEY_PROMO_QUESTION} items={all.map((a) => a.promo).filter(Boolean)} />
          <Texts title={SURVEY_OPEN_QUESTION} items={all.map((a) => a.comment).filter(Boolean)} />
          <Texts title={SURVEY_EXTRA_QUESTION} items={all.map((a) => a.extra).filter(Boolean)} />
        </>
      )}
    </Card>
  );
}
