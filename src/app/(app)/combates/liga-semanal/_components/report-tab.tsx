"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowDownRight, ArrowUpRight, Lightbulb, Play } from "lucide-react";
import { getStaticSpriteUrl, getTypeLabelPt } from "@/lib/mascot-data";
import type { ReportFight, ReportGroup, ReportMascot, WeeklyReport } from "@/lib/weekly-league-report";
import { BATTLE_TIMES_BRT } from "../constants";
import { getWeeklyReportAction } from "../report-actions";
import { Pager } from "../../desafios-pve/_components/pve-ui";
import { LeagueBattleReplayModal, type TurnLog } from "./league-battle-replay";

const MASCOTS_PER_PAGE = 10;
type ReportData = { leagues: { id: string; weekStart: string; weekEnd: string }[]; leagueId: string | null; hidden: number; report: WeeklyReport | null };
const num = (n: number) => Math.round(n).toLocaleString("pt-BR");
const pct = (n: number) => `${Math.round(n * 100)}%`;
const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
const RESULT = {
  W: { letter: "V", label: "Vitória", className: "bg-emerald-500 text-emerald-950" },
  L: { letter: "D", label: "Derrota", className: "bg-rose-500 text-rose-950" },
  D: { letter: "E", label: "Empate", className: "bg-slate-400 text-slate-950" },
} as const;

function Sprite({ id, className = "h-12 w-12" }: { id: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={getStaticSpriteUrl(id)} alt="" loading="lazy" className={`${className} shrink-0 object-contain`} />;
}

function Panel({ title, note, children, className = "" }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-slate-700/60 bg-[#0e1322] p-4 sm:p-5 ${className}`}>
      <h3 className="text-base font-black text-white">{title}</h3>
      {note && <p className="mt-0.5 text-xs text-slate-400">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function RateRow({ group, label }: { group: ReportGroup; label: string }) {
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-bold text-slate-100">{label}</span>
        <span className="shrink-0 text-xs text-slate-300"><strong className="text-sm text-white">{pct(group.rate)}</strong> de vitória</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sky-400/15"><div className="h-full rounded-full bg-sky-400" style={{ width: pct(group.rate) }} /></div>
      <p className="mt-1 text-[11px] text-slate-400">usado {group.fights}× · {num(group.damage / group.fights)} de dano por luta</p>
    </li>
  );
}

function BestWorst({ split, label }: { split: { best: ReportGroup[]; worst: ReportGroup[] }; label: (key: string) => string }) {
  const column = (title: string, groups: ReportGroup[], up: boolean) => (
    <div>
      <p className={`mb-2 flex items-center gap-1 text-xs font-bold ${up ? "text-emerald-300" : "text-rose-300"}`}>{up ? <ArrowUpRight size={14} aria-hidden /> : <ArrowDownRight size={14} aria-hidden />}{title}</p>
      {groups.length ? <ul className="space-y-3">{groups.map((g) => <RateRow key={g.key} group={g} label={label(g.key)} />)}</ul> : <p className="text-xs text-slate-400">Nenhum por enquanto.</p>}
    </div>
  );
  return <div className="grid gap-5 sm:grid-cols-2">{column("Acima da sua média", split.best, true)}{column("Abaixo da sua média", split.worst, false)}</div>;
}

export function ReportView({ report, onReplay, busy = false }: { report: WeeklyReport; onReplay?: (fight: ReportFight) => void; busy?: boolean }) {
  const [page, setPage] = useState(0);
  const { record, totals, fights } = report;
  const played = fights.length;
  const days = [...new Set(fights.map((f) => f.battleDate))];
  const rate = played ? (record.wins + record.draws / 2) / played : 0;
  const maxRival = Math.max(1, ...report.rivalTypes.map((t) => t.share));
  const replayButton = (fight: ReportFight) => onReplay && (
    <button disabled={busy} onClick={() => onReplay(fight)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-50"><Play size={13} aria-hidden /> Ver replay</button>
  );

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-2xl border border-[#3b5ba5]/50 bg-[#0d1530]">
        <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-[auto_1fr] md:items-center">
          <div>
            <p className="text-5xl font-black leading-none text-[#FFCB05] sm:text-6xl">{pct(rate)}</p>
            <p className="mt-2 text-sm text-slate-200">de aproveitamento em {played} {played === 1 ? "luta" : "lutas"}</p>
            <p className="mt-1 text-xs text-slate-400">{record.wins}V {record.losses}D{record.draws > 0 && ` ${record.draws}E`}{record.byes > 0 && ` · ${record.byes} ${record.byes === 1 ? "folga" : "folgas"}`}{record.walkovers > 0 && ` · ${record.walkovers} W/O`}</p>
          </div>
          <ol className="flex flex-wrap gap-x-4 gap-y-3 md:justify-end" aria-label="Suas lutas, dia a dia">
            {days.map((day) => (
              <li key={day}>
                <p className="mb-1 text-center text-[11px] font-bold text-slate-400">{weekday(day)}</p>
                <div className="flex gap-1">
                  {fights.filter((f) => f.battleDate === day).map((f) => <span key={f.id} title={`${RESULT[f.result].label} contra ${f.opponentName}, às ${BATTLE_TIMES_BRT[f.battleSlot - 1]}`} className={`grid h-8 w-8 place-items-center rounded-lg text-sm font-black ${RESULT[f.result].className}`}>{RESULT[f.result].letter}</span>)}
                </div>
              </li>
            ))}
          </ol>
        </div>
        <dl className="grid grid-cols-2 gap-px border-t border-white/10 bg-white/10 sm:grid-cols-4">
          {[["Dano por luta", num(totals.damage / Math.max(1, played))], ["Dano sofrido por luta", num(totals.taken / Math.max(1, played))], ["Nocautes", num(totals.kos)], ["De pé no fim, por luta", (totals.survived / Math.max(1, played)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })]].map(([label, value]) => (
            <div key={label} className="bg-[#0d1530] px-4 py-3"><dt className="text-[11px] text-slate-400">{label}</dt><dd className="mt-0.5 text-lg font-black text-white">{value}</dd></div>
          ))}
        </dl>
      </section>

      {report.tips.length > 0 && (
        <section className="rounded-2xl border border-[#FFCB05]/40 bg-[#FFCB05]/[0.07] p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-base font-black text-[#FFCB05]"><Lightbulb size={18} aria-hidden /> O que mudar no próximo combate</h3>
          <ul className="mt-3 space-y-2.5">{report.tips.map((tip) => <li key={tip} className="text-sm leading-relaxed text-slate-100">{tip}</li>)}</ul>
        </section>
      )}

      {report.categories.length > 0 && (
        <Panel title="Destaques do seu time">
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {report.categories.map(({ title, detail, mascot }) => (
              <li key={title} className="flex flex-col items-center gap-1 rounded-xl bg-white/[0.05] p-3 text-center sm:flex-row sm:gap-3 sm:text-left">
                <Sprite id={mascot.pokemonId} className="h-14 w-14" />
                <div className="min-w-0"><p className="text-xs font-bold text-[#FFCB05]">{title}</p><p className="break-words text-sm font-black text-white">{mascot.name}</p><p className="text-xs text-slate-300">{detail}</p></div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Seus tipos" note="Resultado das lutas em que cada tipo esteve no seu time."><BestWorst split={report.types} label={getTypeLabelPt} /></Panel>
        <Panel title="Suas posturas" note="Resultado das lutas em que alguém usou a postura."><BestWorst split={report.stances} label={(key) => key} /></Panel>
        <Panel title="O que mais machuca seu time" note="Parte do dano sofrido que veio de cada tipo de golpe.">
          <ul className="space-y-3">
            {report.rivalTypes.map((t) => (
              <li key={t.type}>
                <div className="flex items-baseline justify-between text-sm"><span className="font-bold text-slate-100">{getTypeLabelPt(t.type)}</span><span className="text-xs text-slate-300"><strong className="text-sm text-white">{pct(t.share)}</strong> · {num(t.damage)} de dano</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sky-400/15"><div className="h-full rounded-full bg-sky-400" style={{ width: pct(t.share / maxRival) }} /></div>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Seus times por horário" note="Onde a sua semana rende e onde falta força.">
          <ul className="space-y-3">{report.slots.map((s) => <RateRow key={s.key} group={s} label={`Time das ${BATTLE_TIMES_BRT[Number(s.key) - 1]}`} />)}</ul>
        </Panel>
      </div>

      {report.moments.length > 0 && (
        <Panel title="Lutas que contam a semana">
          <ul className="grid gap-3 lg:grid-cols-3">
            {report.moments.map(({ title, fight }) => (
              <li key={title} className="flex flex-col rounded-xl bg-white/[0.05] p-4">
                <p className="text-xs font-bold text-[#FFCB05]">{title}</p>
                <p className="mt-1 text-base font-black text-white">contra {fight.opponentName}</p>
                <p className="text-xs text-slate-400">{weekday(fight.battleDate)}, {dayMonth(fight.battleDate)} às {BATTLE_TIMES_BRT[fight.battleSlot - 1]}</p>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-200">{RESULT[fight.result].label} com {fight.survivors} de pé contra {fight.rivalSurvivors}.{fight.star && ` ${fight.star.name} causou ${num(fight.star.damage)} de dano${fight.star.kos ? ` e ${fight.star.kos} ${fight.star.kos === 1 ? "nocaute" : "nocautes"}` : ""}.`}</p>
                <div className="mt-3">{replayButton(fight)}</div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Ficha dos mascotes" note="Médias por luta, de quem causou mais dano na semana para quem causou menos.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead><tr className="text-left text-xs text-slate-400"><th className="pb-2 font-semibold">Mascote</th><th className="pb-2 text-right font-semibold">Lutas</th><th className="pb-2 text-right font-semibold">Vitória</th><th className="pb-2 text-right font-semibold">Dano</th><th className="pb-2 text-right font-semibold">Sofrido</th><th className="pb-2 text-right font-semibold">Nocautes</th><th className="pb-2 text-right font-semibold">De pé</th></tr></thead>
            <tbody className="divide-y divide-white/[0.06]">
              {report.mascots.slice(page * MASCOTS_PER_PAGE, (page + 1) * MASCOTS_PER_PAGE).map((m: ReportMascot) => (
                <tr key={m.key} className="text-slate-200">
                  <td className="py-1.5"><span className="flex items-center gap-2"><Sprite id={m.pokemonId} className="h-9 w-9" /><span className="min-w-0"><span className="block font-bold text-white">{m.name}</span><span className="block text-[11px] text-slate-400">{m.role}</span></span></span></td>
                  <td className="text-right tabular-nums">{m.fights}</td><td className="text-right tabular-nums">{pct(m.rate)}</td><td className="text-right tabular-nums">{num(m.damage / m.fights)}</td><td className="text-right tabular-nums">{num(m.taken / m.fights)}</td><td className="text-right tabular-nums">{m.kos}</td><td className="text-right tabular-nums">{m.survived}/{m.fights}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={page} pages={Math.ceil(report.mascots.length / MASCOTS_PER_PAGE)} onPage={setPage} className="mt-4" />
      </Panel>
    </div>
  );
}

export function ReportTab({ playerId, playerName, replayStyle }: { playerId: string; playerName: string; replayStyle: "classic" | "modern" }) {
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [replay, setReplay] = useState<{ fight: ReportFight; replayJson: unknown; replayLineupA: any[]; replayLineupB: any[] } | null>(null);

  const load = (leagueId?: string) => start(async () => {
    setError(null);
    try {
      const res = await getWeeklyReportAction(leagueId);
      if ("error" in res) setError(res.error ?? "Não foi possível montar o relatório.");
      else setData(res);
    } catch { setError("Não foi possível montar o relatório. Tente de novo."); }
  });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openReplay = (fight: ReportFight) => start(async () => {
    try {
      const { getWeeklyReplayAction } = await import("../replay-actions");
      setReplay({ fight, ...(await getWeeklyReplayAction(fight.id)) });
    } catch { toast.error("Não foi possível carregar o replay. Tente novamente."); }
  });

  if (error) return <div className="rounded-2xl border border-rose-500/40 p-8 text-center"><p className="text-sm text-slate-200">{error}</p><button onClick={() => load()} className="mt-4 rounded-xl bg-[#FFCB05] px-4 py-2.5 text-sm font-bold text-[#1A1A2E]">Tentar de novo</button></div>;
  if (!data) return <div role="status" className="rounded-2xl border border-slate-700/60 bg-[#0e1322] p-10 text-center text-sm text-slate-300">Lendo os replays da sua semana...</div>;
  if (!data.report) return <div className="rounded-2xl border border-dashed border-slate-700 p-10 text-center text-sm text-slate-300">Seu relatório aparece aqui depois da sua primeira luta na Liga Semanal.</div>;

  const fight = replay?.fight;
  return (
    <div className="space-y-4" aria-busy={pending}>
      {replay && fight && (
        <LeagueBattleReplayModal
          playerAName={playerName} playerBName={fight.opponentName} playerAId={playerId}
          winnerId={fight.result === "W" ? playerId : fight.result === "L" ? fight.opponentId : null} isDraw={fight.result === "D"}
          replay={replay.replayJson as TurnLog[]} {...myLineups(replay, playerId)}
          playerASurvivors={fight.survivors} playerBSurvivors={fight.rivalSurvivors}
          onFinish={() => setReplay(null)} defaultStyle={replayStyle}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-black text-white">Relatório da semana</h2>
        <label className="flex items-center gap-2 text-xs text-slate-300">Liga
          <select value={data.leagueId ?? ""} disabled={pending} onChange={(e) => load(e.target.value)} className="min-h-10 rounded-xl border border-slate-600 bg-slate-900 px-3 text-sm font-semibold text-white">
            {data.leagues.map((l) => <option key={l.id} value={l.id}>{dayMonth(l.weekStart)} a {dayMonth(l.weekEnd)}</option>)}
          </select>
        </label>
      </div>
      {data.hidden > 0 && <p className="rounded-xl bg-white/[0.06] px-4 py-3 text-xs text-slate-300">{data.hidden === 1 ? "1 luta de hoje ficou de fora porque você ainda não revelou o resultado." : `${data.hidden} lutas de hoje ficaram de fora porque você ainda não revelou os resultados.`}</p>}
      {data.report.fights.length ? <ReportView key={data.leagueId} report={data.report} onReplay={openReplay} busy={pending} /> : <p className="rounded-2xl border border-dashed border-slate-700 p-10 text-center text-sm text-slate-300">Revele um resultado na aba Resultados para ver o relatório.</p>}
    </div>
  );
}

// O replay vem na ordem da partida (A/B); aqui o jogador sempre aparece à esquerda.
function myLineups(r: { replayLineupA: any[]; replayLineupB: any[] }, playerId: string) {
  return r.replayLineupB[0]?.ownerId === playerId ? { lineupA: r.replayLineupB, lineupB: r.replayLineupA } : { lineupA: r.replayLineupA, lineupB: r.replayLineupB };
}
