"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { LeagueBattleReplayModal } from "@/app/(app)/combates/liga-semanal/_components/league-battle-replay";
import { DAY_LABELS, PHASE_LABELS, sortEditions, type Phase } from "@/lib/rei-do-rio/schedule";
import type { Formation } from "@/lib/rei-do-rio/team";
import type { EditionSummary, EditionView } from "@/lib/rei-do-rio/view";
import { adminSendInviteAction, clearRestPlanAction, joinAction, loadEditionAction, loadReplayAction, registerAction, saveRestPlanAction, withdrawAction } from "../actions";
import { AdminPanel } from "./admin-panel";
import { PointsReportModal } from "./points-report";
import { ReportView } from "./report-view";
import { TeamBuilder } from "./team-builder";
import { PlayerIds, ReiTrainer, Avatar, Card, Countdown, Empty, Hero, Ornament, Pill, Skeleton, Title } from "./rei-ui";
import { FormationBoard } from "./views";
import { EditionNotice, HighlightsCard, Podium, TodayCard } from "./home-panels";
import { HistoryView } from "./history-view";
import { ReiIntro } from "./rei-intro";
import { Manual } from "./manual";
import { BoxesView } from "./boxes-view";
import { InviteModal } from "@/app/(app)/amigo-oculto/_components/invite-modal";
import { REI_DO_RIO_LAST_DAY, fmtPts } from "@/lib/rei-do-rio/config";
import { REI_ASSETS } from "@/lib/rei-do-rio/assets";
import { MascotRanking, ScoringExplainer, StandingsTable, TeamsGrid } from "./stats-views";

function decisionNote(r: { playerAName: string; playerBName: string; decision: { kind: string; rounds: number; pointsA: number; pointsB: number } }) {
  const { kind, rounds, pointsA, pointsB } = r.decision;
  const placar = `${r.playerAName} ${fmtPts(pointsA)} × ${fmtPts(pointsB)} ${r.playerBName}`;
  if (kind === "points" && fmtPts(pointsA) === fmtPts(pointsB)) return `Ninguém foi eliminado em ${rounds} rodadas e os dois fizeram os mesmos pontos no combate: empate. Pontos: ${placar}.`;
  if (kind === "points") return `Ninguém foi eliminado em ${rounds} rodadas, então venceu quem fez mais pontos no combate (dano, KOs, suporte e resistência; vitória e Permanência no topo são bônus pós-combate e não entram). Pontos: ${placar}.`;
  if (kind === "hp") return `Ninguém foi eliminado em ${rounds} rodadas. Nos combates anteriores à regra de pontos, vencia quem tinha mais HP total somado. Pontos do combate: ${placar}.`;
  if (kind === "walkover") return "Um dos lados não tinha mascotes em condições de lutar.";
  return `Um dos lados ficou sem mascotes em pé. Pontos do combate: ${placar}.`;
}

type Tab = "evento" | "equipe" | "ranking" | "mascotes" | "equipes" | "batalhas" | "relatorio" | "caixas" | "manual" | "admin";
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "evento", label: "Evento", icon: "🏰" }, { key: "equipe", label: "Minha equipe", icon: "🛡️" }, { key: "ranking", label: "Ranking", icon: "🏆" },
  { key: "mascotes", label: "Mascotes", icon: "🐾" }, { key: "equipes", label: "Equipes", icon: "👥" }, { key: "batalhas", label: "Batalhas", icon: "⚔️" },
  { key: "relatorio", label: "Relatório", icon: "📜" }, { key: "caixas", label: "Caixas", icon: "🎁" }, { key: "manual", label: "Manual", icon: "📖" }, { key: "admin", label: "Admin", icon: "🔧" },
];

/** "dd/mm" de (segunda + n dias); mondayDate = YYYY-MM-DD. */
const dayDm = (monday: string, n: number) => { const d = new Date(Date.parse(`${monday}T12:00:00Z`) + n * 86_400_000); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

type ReplayData = Extract<Awaited<ReturnType<typeof loadReplayAction>>, { ok: true }>["replay"];

const NO_PLAYERS = {};

export function ReiClient({ editions: initialEditions, banner = null, isAdmin = true }: { editions: EditionSummary[]; banner?: string | null; isAdmin?: boolean }) {
  // Em andamento primeiro, depois a próxima com inscrições, depois as encerradas; abre sempre na primeira (a ativa).
  const [editions, setEditionsRaw] = useState(() => sortEditions(initialEditions));
  const setEditions = (u: typeof editions | ((p: typeof editions) => typeof editions)) => setEditionsRaw((p) => sortEditions(typeof u === "function" ? u(p) : u));
  const [editionId, setEditionId] = useState<string | null>(() => sortEditions(initialEditions)[0]?.id ?? null);
  const [view, setView] = useState<EditionView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!initialEditions.length);
  const [tab, setTab] = useState<Tab>(initialEditions.length || !isAdmin ? "evento" : "admin");
  // Celular: mantém a aba ativa visível na barra rolável (e volta ao topo ao trocar de seção).
  useEffect(() => { document.getElementById(`rdr-tab-${tab}`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); }, [tab]);
  const [replay, setReplay] = useState<ReplayData | null>(null);
  const [reportOf, setReportOf] = useState<ReplayData | null>(null); // relatório de pontos, aberto ao fechar o replay
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, start] = useTransition();
  const [builderKey, setBuilderKey] = useState(0);
  const [introKey, setIntroKey] = useState(0);
  const [restInit, setRestInit] = useState<Formation | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);

  const refresh = useCallback(async (id = editionId) => {
    if (!id) { setView(null); setLoading(false); return; }
    setLoading(true);
    const r = await loadEditionAction(id);
    if (r.ok) { setView(r.view); setError(null); } else { setError(r.error ?? "Falha ao carregar."); }
    setLoading(false);
  }, [editionId]);

  useEffect(() => { void refresh(); }, [refresh]);
  const flash = (ok: boolean, text: string) => { setToast({ ok, text }); setTimeout(() => setToast(null), 5000); };

  const ed = view?.edition;
  const me = view?.me ?? null;
  // A inscrição só adiciona o jogador; a montagem do time abre na segunda (00:00) e vai até as 21h. Testes ignoram a data.
  const buildOpen = !!ed && (ed.isTest || Date.now() >= new Date(ed.buildOpensAt).getTime());
  const join = () => start(async () => { const r = await joinAction(ed!.id); flash(r.ok, r.ok ? "Inscrição confirmada! Você monta o time na segunda-feira." : r.error ?? "Não foi possível se inscrever."); void refresh(); });
  const doneDays = useMemo(() => {
    if (!view) return [] as number[];
    const days = new Set<number>();
    for (const d of [1, 2, 3, 4]) if (view.rounds.filter((r) => r.dayIndex === d).every((r) => r.status === "DONE")) days.add(d);
    return [...days];
  }, [view]);

  async function openReplay(matchId: string) {
    const r = await loadReplayAction(matchId);
    if (r.ok) setReplay(r.replay); else flash(false, r.error ?? "Replay indisponível.");
  }

  const nextEvent = useMemo(() => {
    if (!ed) return null;
    if (ed.phase === "PREPARATION") return { to: ed.lockAt, label: "Inscrições fecham (seg 21h)" };
    if (ed.phase === "REST" && ed.freezeAt) return { to: ed.freezeAt, label: `Formação de ${DAY_LABELS[ed.restDay ?? 1]} congela (08h)` };
    if (ed.nextRoundAt && ed.phase !== "FINISHED") return { to: ed.nextRoundAt, label: "Próxima rodada" };
    return null;
  }, [ed]);

  const [regSaving, setRegSaving] = useState(false);
  const [confirmBox, setConfirmBox] = useState<{ title: string; text: string } | null>(null);
  // Devolve true se salvou (o montador usa isso para travar o botão enquanto nada mudar).
  const saveRegistration = async (f: Formation): Promise<boolean> => {
    setRegSaving(true);
    const r = await registerAction(ed!.id, f).catch(() => null);
    setRegSaving(false);
    if (r?.ok) { setConfirmBox({ title: "Equipe enviada!", text: "Sua formação foi registrada para o Trono de Natal. Você pode ajustar até segunda às 21h; se nada mudar, não precisa enviar de novo." }); void refresh(); return true; }
    flash(false, r && !r.ok ? r.error ?? "Não foi possível salvar." : "Não foi possível salvar.");
    return false;
  };
  const saveRest = async (f: Formation): Promise<boolean> => {
    setRegSaving(true);
    const r = await saveRestPlanAction(ed!.id, f).catch(() => null);
    setRegSaving(false);
    if (r?.ok) { setConfirmBox({ title: "Formação salva!", text: `A formação de ${DAY_LABELS[ed!.restDay ?? 1]} foi salva e vale a partir das 09h.` }); void refresh(); return true; }
    flash(false, r && !r.ok ? r.error ?? "Não foi possível salvar." : "Não foi possível salvar.");
    return false;
  };

  return (
    <PlayerIds.Provider value={view?.playerIds ?? NO_PLAYERS}>
    <div className="space-y-4">
      <Hero
        name={ed?.name ?? "Trono de Natal"} banner={banner} phase={ed?.phase ?? "PREPARATION"} restDay={ed?.restDay ?? null} isTest={!!ed?.isTest}
        right={nextEvent && <Countdown to={nextEvent.to} label={nextEvent.label} className="min-w-[210px]" />}
      />

      {(() => {
        const open = editions.find((e) => !e.isTest && e.phase === "PREPARATION" && e.id !== editionId);
        return open && ed && ed.phase !== "PREPARATION" ? (
          <button type="button" onClick={() => setEditionId(open.id)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-left text-sm text-amber-100 hover:bg-amber-300/15">
            <span>📝 <b>{open.name}</b> está com inscrições abertas.</span><span className="text-xs font-bold underline">Ver</span>
          </button>
        ) : null;
      })()}
      <button type="button" onClick={() => setTab("caixas")} className="flex w-full items-center justify-between gap-2 rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-left text-sm text-amber-100 hover:bg-amber-300/15">
        <span>🎁 A edição de 28/12 é a <b>última do Rei do Rio</b>. Troque seus pontos por caixas até <b>{REI_DO_RIO_LAST_DAY}</b>; depois disso a página fecha.</span><span className="shrink-0 text-xs font-bold underline">Ver caixas</span>
      </button>
      {editions.length > 1 && (
        <label className="flex items-center gap-2 text-xs text-slate-400">Edição
          <select value={editionId ?? ""} onChange={(e) => setEditionId(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-white">
            {editions.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.isTest ? "teste" : "real"} · {PHASE_LABELS[e.phase as Phase] ?? e.phase}</option>)}
          </select>
        </label>
      )}

      <nav className="-mx-1 flex snap-x gap-1 overflow-x-auto scroll-px-3 px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Seções do Rei do Rio">
        {TABS.filter((t) => isAdmin || t.key !== "admin").map((t) => (
          <button key={t.key} id={`rdr-tab-${t.key}`} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={`shrink-0 snap-start rounded-full px-3.5 py-2.5 text-xs font-bold transition ${tab === t.key ? "bg-amber-400 text-slate-900 shadow-lg shadow-amber-500/20" : "bg-slate-800/80 text-slate-300 hover:text-white"}`}>
            <span aria-hidden>{t.icon}</span> {t.label}
          </button>
        ))}
        <button onClick={() => setIntroKey((k) => k + 1)} className="ml-auto shrink-0 rounded-full border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-300/20">📘 Como funciona</button>
        <button onClick={() => void refresh()} className="shrink-0 rounded-full border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:text-white" aria-label="Atualizar dados">↻</button>
      </nav>

      {confirmBox && (
        <div role="dialog" aria-modal="true" aria-label={confirmBox.title} className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-sm rounded-3xl border-2 border-emerald-400/60 bg-gradient-to-b from-slate-900 to-slate-950 p-6 text-center shadow-[0_0_60px_rgba(52,211,153,.25)]">
            <button type="button" onClick={() => setConfirmBox(null)} aria-label="Fechar" className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-black/40 text-lg font-bold text-white/80 hover:bg-black/60">×</button>
            <div aria-hidden className="text-5xl">✅</div>
            <h2 className="mt-2 text-2xl font-black text-white">{confirmBox.title}</h2>
            <p className="mt-2 text-sm text-slate-300">{confirmBox.text}</p>
            <button type="button" onClick={() => setConfirmBox(null)} className="mt-4 w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-black text-white shadow-lg hover:brightness-110">OK</button>
          </div>
        </div>
      )}

      {toast && <div role="status" className={`rounded-xl border p-3 text-sm ${toast.ok ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200" : "border-red-400/30 bg-red-500/10 text-red-200"}`}>{toast.text}</div>}
      {error && <div role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">{error} <button className="underline" onClick={() => void refresh()}>Tentar de novo</button></div>}

      {tab === "caixas" ? <BoxesView onToast={flash} /> : tab === "admin" && isAdmin ? (
        <div className="space-y-4">
          <Card><Title sub="Pré-visualiza o convite com efeito que os jogadores verão quando o modo for aberto (clicar na imagem leva a esta página). Hoje não aparece para ninguém.">🎬 Convite (debug)</Title>
            <button onClick={() => setShowInvite(true)} className="rounded-xl border border-amber-300/40 bg-amber-300/10 px-4 py-2 text-sm font-black text-amber-200 hover:bg-amber-300/20">▶ Mostrar convite</button>
          </Card>
          {ed && !ed.isTest && ed.phase === "PREPARATION" && (
            <Card><Title sub="Envia 1 push de convite a TODOS os jogadores (respeita as preferências de anúncios). Só uma vez por edição. Use só quando o modo estiver aberto aos jogadores.">📣 Convite de inscrição</Title>
              <button disabled={saving} onClick={() => confirm("Enviar o convite para todos os jogadores agora?") && start(async () => { const r = await adminSendInviteAction(ed.id); flash(r.ok, r.ok ? r.message : r.error ?? "Falha ao enviar."); })} className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-black text-slate-900 hover:bg-amber-300 disabled:opacity-40">Enviar convite para todos</button>
            </Card>
          )}
        <AdminPanel view={view} onChanged={() => { void refresh(); }} onCreated={(id) => { setEditions((p) => [{ id, name: "Nova edição", isTest: true, phase: "PREPARATION", mondayDate: "", participants: 0, autoRun: false, createdAt: new Date().toISOString() }, ...p]); setEditionId(id); setTab("evento"); }} />
        </div>
      ) : loading && !view ? <Skeleton rows={6} /> : !view || !ed ? (
        <Empty icon="🎄" title="Nenhuma edição criada">{isAdmin ? "Abra a aba Admin e crie uma edição de teste para começar a montar o Trono de Natal." : "O Rei do Rio não tem edições no momento."}</Empty>
      ) : (
        <>
          {tab === "evento" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="min-w-0 space-y-4 lg:col-span-2">
                {ed.phase === "PREPARATION" && ed.registrationOpen && (() => {
                  const ready = !!me?.formationReady;
                  const tone = !me ? "border-amber-300/70 bg-gradient-to-br from-amber-400/25 via-amber-300/10 to-slate-950" : ready ? "border-emerald-400/50 bg-gradient-to-br from-emerald-500/15 to-slate-950" : buildOpen ? "border-amber-300/70 bg-gradient-to-br from-amber-400/25 via-amber-300/10 to-slate-950" : "border-sky-300/40 bg-gradient-to-br from-sky-500/15 to-slate-950";
                  const eyebrow = !me ? "Inscrições abertas" : ready ? "✓ Time confirmado" : buildOpen ? "⏰ Falta montar o time" : "✓ Inscrição confirmada";
                  const title = !me ? "Entre na disputa pelo Trono" : ready ? "Você está pronto para o Trono!" : buildOpen ? "Hora de montar seu time!" : "Você está na lista!";
                  const text = !me
                    ? `Inscrição rápida: é só entrar na lista. O time de 18 mascotes você monta na segunda, ${dayDm(ed.mondayDate, 0)}, a partir das 00:00 e até as 21h. As lutas começam terça, ${dayDm(ed.mondayDate, 1)}.`
                    : ready ? "Pode ajustar sua equipe quantas vezes quiser até segunda às 21h."
                    : buildOpen ? `A montagem está aberta até hoje às 21h. Quem não montar recebe um time equilibrado automático, mas escolher você mesmo é melhor!`
                    : `A montagem do time abre segunda, ${dayDm(ed.mondayDate, 0)}, às 00:00 e vai até as 21h. Até lá, é só esperar — veja quem já entrou abaixo.`;
                  return (
                    <div className={`relative overflow-hidden rounded-3xl border-2 p-5 shadow-[0_0_40px_rgba(251,191,36,.25)] sm:p-6 ${tone}`}>
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-[10px] font-black uppercase tracking-[.3em] text-amber-200">{eyebrow}</p>
                          <h2 className="mt-1 font-serif text-2xl font-black text-white sm:text-3xl">{title}</h2>
                          <p className="mt-1 text-sm text-slate-300">{text}</p>
                          {me && !buildOpen && <Countdown to={ed.buildOpensAt} label="Montagem abre em" className="mt-3 max-w-xs" />}
                        </div>
                        {!me && <button disabled={saving} onClick={join} className="shrink-0 animate-pulse rounded-2xl bg-amber-400 px-8 py-3.5 text-base font-black text-slate-900 shadow-lg transition hover:scale-[1.03] hover:animate-none active:scale-95 disabled:opacity-50">👑 Quero me inscrever</button>}
                        {me && buildOpen && <button onClick={() => setTab("equipe")} className={`shrink-0 rounded-2xl px-8 py-3.5 text-base font-black shadow-lg transition hover:scale-[1.03] active:scale-95 ${ready ? "bg-emerald-400 text-emerald-950" : "animate-pulse bg-amber-400 text-slate-900 hover:animate-none"}`}>{ready ? "Ajustar minha equipe" : "🛡️ Montar meu time"}</button>}
                      </div>
                    </div>
                  );
                })()}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {([
                    ["Participantes", view.standings.length, "🧑‍🤝‍🧑"],
                    ["Rodadas", `${ed.doneRounds}/20`, "⏱️"],
                    ["Combates", Math.round(view.standings.reduce((a, r) => a + r.wins + r.losses + r.draws, 0) / 2), "⚔️"],
                    ["Líder", view.standings[0] ? (view.standings[0].score / 100).toFixed(1) + " pts" : "–", "👑"],
                  ] as [string, string | number, string][]).map(([l, v, i]) => (
                    <div key={l} className="rounded-2xl border border-sky-200/10 bg-slate-950/70 p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500"><span aria-hidden>{i}</span> {l}</p><p className="mt-0.5 text-xl font-black tabular-nums text-white">{v}</p></div>
                  ))}
                </div>
                <EditionNotice ed={ed} />
                {ed.phase === "PREPARATION" && (
                  <Card>
                    <Title sub={`Inscrições até segunda, ${dayDm(ed.mondayDate, 0)} às 21h. As lutas começam na terça, ${dayDm(ed.mondayDate, 1)}, às 09h.`}>👥 Inscritos aguardando o início ({view.standings.length})</Title>
                    {view.standings.length === 0 ? <p className="text-sm text-slate-400">Ninguém se inscreveu ainda. Seja o primeiro: aba “Minha equipe”.</p> : (
                      <ul className="flex flex-wrap gap-2">
                        {view.standings.map((r) => <li key={r.pid} className="flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900/70 py-1 pl-1 pr-3 text-sm text-slate-200"><Avatar src={view.avatars[r.pid]} name={r.name} size={26} /><ReiTrainer pid={r.pid} />{r.name}{view.readyPids.includes(r.pid) && <span title="Time confirmado" className="rounded-full bg-emerald-400/20 px-1.5 py-px text-[10px] font-black text-emerald-300">✓ OK</span>}{r.pid === me?.participantId && <span className="text-[10px] font-bold text-emerald-300">você</span>}</li>)}
                      </ul>
                    )}
                  </Card>
                )}
                {ed.phase === "FINISHED" && ed.championName && <Card glow><div className="flex items-center justify-center gap-3"><Ornament k="crown" size={56} /><p className="text-center text-2xl font-black text-amber-200">{ed.championName} é o campeão!</p></div></Card>}
                <Card><Title orn="crown" sub="Líder atual e os principais participantes.">Trono</Title><Podium rows={view.standings} avatars={view.avatars} /><div className="mt-4"><StandingsTable rows={view.standings.slice(0, 8)} cfg={ed.cfg} meId={me?.participantId} breakdown={view.breakdown} avatars={view.avatars} /></div></Card>
                {view.today && <TodayCard today={view.today} meId={me?.participantId} avatars={view.avatars} onReplay={openReplay} onSeeAll={() => setTab("batalhas")} />}
                <HighlightsCard highlights={view.highlights} avatars={view.avatars} />
              </div>
              <div className="min-w-0 space-y-4">
                <Card>
                  <Title orn="snowflake" sub="Horários em Brasília.">Calendário</Title>
                  <div className="mb-3 rounded-xl border border-amber-300/40 bg-amber-300/10 p-2.5 text-sm"><p className="text-[10px] font-black uppercase tracking-widest text-amber-200/80">🚀 Início das lutas</p><p className="font-black text-white">Terça, {dayDm(ed.mondayDate, 1)} às 09h</p><p className="text-[11px] text-slate-400">Semana de {dayDm(ed.mondayDate, 0)} a {dayDm(ed.mondayDate, 4)} · coroação na sexta às 21h</p></div>
                  <ol className="space-y-1.5 text-sm">
                    <li className="flex items-center gap-2"><Pill tone={ed.phase === "PREPARATION" ? "gold" : "green"}>Seg</Pill><span className="text-slate-200"><b className="tabular-nums text-white">{dayDm(ed.mondayDate, 0)}</b> · Montagem do time (00:00–21h)</span></li>
                    {[1, 2, 3, 4].map((d) => {
                      const rs = view.rounds.filter((r) => r.dayIndex === d); const done = rs.filter((r) => r.status === "DONE").length;
                      return <li key={d} className="flex items-center gap-2"><Pill tone={done === 5 ? "green" : done > 0 ? "gold" : "slate"}>{DAY_LABELS[d].slice(0, 3)}</Pill><span className="text-slate-200"><b className="tabular-nums text-white">{dayDm(ed.mondayDate, d)}</b> · 5 rodadas (09h · 12h · 15h · 18h · 21h)</span><span className="ml-auto text-xs tabular-nums text-slate-500">{done}/5</span></li>;
                    })}
                    <li className="text-[11px] text-slate-500">Descanso entre 21h e 08h: edite ordem e posturas do dia seguinte.</li>
                  </ol>
                </Card>
              </div>
            </div>
          )}

          {tab === "equipe" && (
            <div className="space-y-4">
              {ed.phase === "PREPARATION" && view.pool && (
                <>
                  <Card><Title sub={me ? (buildOpen ? "Monte (ou deixe o montador automático), confira e confirme. Você pode mudar tudo até as 21h de segunda." : `A montagem do time abre segunda, ${dayDm(ed.mondayDate, 0)}, às 00:00 e vai até as 21h.`) : "A inscrição só coloca você na lista. O time é montado na segunda-feira da semana do evento."}>{me ? "✓ Você está inscrito" : "Entre na disputa"}</Title>
                    {me && <div className="flex flex-wrap items-center gap-2"><Pill tone="green">Inscrição registrada</Pill>{me.formationReady && <Pill tone="gold">Time montado</Pill>}<button onClick={() => start(async () => { const r = await withdrawAction(ed.id); flash(r.ok, r.ok ? "Inscrição cancelada." : r.error ?? ""); void refresh(); })} className="text-xs text-red-300 underline">Cancelar inscrição</button></div>}
                    {me && !buildOpen && <Countdown to={ed.buildOpensAt} label="Montagem abre em" className="mt-3 max-w-xs" />}
                    {!me && ed.registrationOpen && <button disabled={saving} onClick={join} className="mt-2 rounded-2xl bg-amber-400 px-6 py-2.5 text-sm font-black text-slate-900 hover:bg-amber-300 disabled:opacity-50">👑 Quero me inscrever</button>}
                    {!ed.registrationOpen && <p className="mt-2 text-sm text-amber-300">As inscrições estão fechadas pelo admin.</p>}
                  </Card>
                  {me && buildOpen && ed.registrationOpen && <TeamBuilder key={`reg-${builderKey}-${me?.participantId ?? "new"}`} pool={view.pool} lockedIds={null} initial={me?.formationReady ? me.original : null} mode="register" hpMult={ed.cfg.hpMultiplier} onSave={saveRegistration} saving={saving || regSaving} />}
                </>
              )}
              {ed.phase !== "PREPARATION" && !me && <Empty icon="🚪" title="Você não está nesta edição">A inscrição é voluntária e encerrou às 21h de segunda. Ainda dá para acompanhar tudo pelas outras abas.</Empty>}
              {ed.phase !== "PREPARATION" && me && me.formation && (
                <>
                  {ed.phase === "REST" ? (
                    <Card glow>
                      <Title sub={`Descanso: edite a formação de ${DAY_LABELS[ed.restDay ?? 1]}. A seleção dos 18 mascotes continua travada e a original de segunda fica guardada.`}>🌙 Configuração noturna</Title>
                      <div className="flex flex-wrap items-center gap-3">
                        {ed.freezeAt && !ed.isTest && <Countdown to={ed.freezeAt} label="Congela às 08h em" />}
                        {ed.isTest && <Pill tone="purple">Modo teste: sem prazo de 08h</Pill>}
                        {me.restPlan ? <Pill tone="gold">Formação personalizada salva</Pill> : <Pill>Usará a formação original</Pill>}
                      </div>
                    </Card>
                  ) : (
                    <Card><Title sub="Estado atual de cada slot. Trocas só acontecem entre uma batalha e outra.">Equipe em combate{me.day ? ` · ${DAY_LABELS[me.day]}` : ""}</Title></Card>
                  )}
                  {ed.phase === "REST" ? (
                    <TeamBuilder
                      key={`rest-${builderKey}`} pool={me.roster} lockedIds={new Set(me.roster.map((m) => m.id))} initial={restInit ?? me.restPlan ?? me.original} mode="rest" hpMult={ed.cfg.hpMultiplier} onSave={saveRest} saving={saving || regSaving}
                      extraActions={<>
                        <button onClick={() => { setRestInit(me.original); setBuilderKey((k) => k + 1); }} className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:text-white">↺ Restaurar original de segunda</button>
                        {me.yesterday && <button onClick={() => { setRestInit(me.yesterday); setBuilderKey((k) => k + 1); }} className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:text-white">⟲ Reaproveitar a de ontem</button>}
                        {me.restPlan && <button onClick={() => start(async () => { await clearRestPlanAction(ed.id); setRestInit(null); setBuilderKey((k) => k + 1); flash(true, "Voltou para a formação original."); void refresh(); })} className="rounded-xl border border-red-400/30 px-3 py-2 text-xs font-bold text-red-300">Descartar personalização</button>}
                      </>}
                    />
                  ) : (
                    <FormationBoard formation={me.formation} state={me.state} roster={me.roster} />
                  )}
                </>
              )}
            </div>
          )}

          {tab === "ranking" && <div className="space-y-4"><ScoringExplainer cfg={ed.cfg} /><Card><Title sub="Toque numa linha para ver de onde vêm os pontos. 👑 Pressão do Trono · 🔥 Calor da Lareira.">Classificação geral</Title><StandingsTable rows={view.standings} cfg={ed.cfg} meId={me?.participantId} breakdown={view.breakdown} /></Card></div>}
          {tab === "mascotes" && <Card><Title sub="Top 30 por critério, com a origem dos pontos de cada mascote.">Ranking de mascotes</Title><MascotRanking rows={view.mascotRanking} meId={me?.participantId} /></Card>}
          {tab === "equipes" && <TeamsGrid teams={view.teams} meId={me?.participantId} restDay={ed.phase === "REST" ? ed.restDay : null} avatars={view.avatars} />}
          {tab === "manual" && <Manual cfg={ed.cfg} />}
          {tab === "batalhas" && <Card><Title orn="lantern" sub="Combates de cada dia, 10 por página. Cada replay é o combate real já resolvido — nada é sorteado de novo.">Histórico de batalhas</Title><HistoryView editionId={ed.id} rounds={view.rounds} hasMe={!!me} meId={me?.participantId} avatars={view.avatars} onReplay={openReplay} /></Card>}
          {tab === "relatorio" && (me ? <ReportView editionId={ed.id} participantId={me.participantId} doneDays={doneDays} onReplay={openReplay} /> : <Empty icon="📜" title="Sem relatório">Só participantes recebem o relatório diário.</Empty>)}
        </>
      )}

      {showInvite && <InviteModal onClose={() => setShowInvite(false)} href="/combates/rei-do-rio" image={REI_ASSETS.invite} alt="Convite: Rei do Rio — Trono de Natal" label="Conhecer o Rei do Rio — Trono de Natal" />}

      {ed && <ReiIntro cfg={ed.cfg} forceKey={introKey} />}

      {reportOf?.report && <PointsReportModal report={reportOf.report} nameA={reportOf.playerAName} nameB={reportOf.playerBName} winnerSide={reportOf.isDraw ? null : reportOf.winnerId === reportOf.playerAId ? "A" : "B"} onClose={() => setReportOf(null)} />}

      {replay && (
        <LeagueBattleReplayModal
          playerAName={replay.playerAName} playerBName={replay.playerBName} playerAId={replay.playerAId} winnerId={replay.winnerId} isDraw={replay.isDraw}
          replay={replay.replay} playerASurvivors={replay.survivorsA} playerBSurvivors={replay.survivorsB}
          specialRule={replay.modifiers.length ? { name: "Equilíbrio do Rei do Rio", description: replay.modifiers.join(" · ") } : null}
          lineupA={replay.lineupA} lineupB={replay.lineupB} onFinish={() => { setReportOf(replay.report ? replay : null); setReplay(null); }} defaultSpeed={2} resultNote={decisionNote(replay)}
          arenaBg="https://fwxqywivezsixamietps.supabase.co/storage/v1/object/public/assets/arenas/rei-do-rio-v1.webp"
        />
      )}
    </div>
    </PlayerIds.Provider>
  );
}
