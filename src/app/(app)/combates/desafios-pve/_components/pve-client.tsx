"use client";

import { useState, useTransition } from "react";
import { PVE_CONFIG, EXP_ITEMS } from "@/lib/pve-challenge/config";
import type { PveKind } from "@/lib/pve-challenge/config";
import type { getPveState } from "@/lib/pve-challenge/service";
import { pveResetTodayAction, pveStartAction, pveStateAction } from "../actions";
import { HowItWorks } from "./how-it-works";
import { Bar, MODES, ModeIcon, Panel, Pill, PveStyles, type ModeTheme } from "./pve-ui";
import { HowToButton } from "./how-to-modal";
import { RankingPanel } from "./ranking-panel";
import { RunReport } from "./report";
import { runScore, SCORE_RULES } from "@/lib/pve-challenge/support";
import { RunStage } from "./run-stage";
import { ShopPanel, type ShopBox } from "./shop-panel";
import { SusPanel } from "./sus-panel";
import { TeamBuilder } from "./team-builder";

type State = Awaited<ReturnType<typeof getPveState>>;
type Tab = "play" | "shop" | "ranking" | "history" | "rules";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "play", label: "Desafios", icon: "⚔️" },
  { id: "shop", label: "Loja PvE", icon: "🛒" },
  { id: "ranking", label: "Ranking", icon: "🏆" },
  { id: "history", label: "Histórico", icon: "📜" },
  { id: "rules", label: "Regras", icon: "📖" },
];
const OUTCOME: Record<string, { icon: string; label: string; cls: string }> = {
  QUIT: { icon: "🏳️", label: "Desistiu", cls: "border-sky-400/50 bg-sky-400/10 text-sky-200" },
  DEFEAT: { icon: "💀", label: "Derrotado", cls: "border-rose-400/50 bg-rose-400/10 text-rose-200" },
  MAX: { icon: "🏆", label: "Completou!", cls: "border-emerald-400/50 bg-emerald-400/10 text-emerald-200" },
};

export function PveClient({ initial, boxes, isAdmin = false }: { initial: State; boxes: ShopBox[]; isAdmin?: boolean }) {
  const [s, setS] = useState<State>(initial);
  const [tab, setTab] = useState<Tab>("play");
  const [building, setBuilding] = useState<PveKind | null>(null);
  const [debug, setDebug] = useState(false);
  const [startAt, setStartAt] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();

  async function refresh() {
    const r = await pveStateAction();
    if (r.ok) setS(JSON.parse(JSON.stringify(r.data)));
  }

  const onStart = (kind: PveKind, ids: string[], roles: Record<string, string>, abilities: { picks: Record<string, string>; order: string[] }) => start(async () => {
    setMsg(null);
    if (usedUp && !confirm("⚠️ Esta será uma run de TREINO.\n\nSua participação de hoje já foi usada: esta run NÃO gera moedas nem EXP e, se você perder, os mascotes ficam feridos e precisam do SUS.\n\nIniciar mesmo assim?")) return;
    const r = await pveStartAction(kind, ids, { debug, startAt, roles, abilities });
    if (!r.ok) return setMsg(r.error);
    setBuilding(null);
    await refresh();
  });

  const runTheme = s.run ? MODES[s.run.kind] : null;
  const usedUp = s.runsToday >= s.dailyRuns && !debug;

  return (
    <div className="pve-anim max-w-full space-y-5 overflow-x-clip">
      <PveStyles />

      {/* Hero + carteira */}
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-900/60 via-slate-900 to-slate-950 p-5">
        <div className="pointer-events-none absolute -right-10 -top-10 h-56 w-56 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-10 h-48 w-48 rounded-full bg-fuchsia-500/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1 basis-60">
            <div className="flex flex-wrap items-center gap-2"><Pill className="border-fuchsia-400/60 bg-fuchsia-400/15 text-fuchsia-100">⚡ LIMITADO · máx. {s.maxMegas} megas por equipe</Pill><HowToButton /></div>
            <h1 className="mt-2 bg-gradient-to-r from-amber-200 via-white to-fuchsia-200 bg-clip-text text-3xl font-black text-transparent sm:text-4xl">Desafios PvE</h1>
            <p className="mt-1 max-w-xl text-sm text-slate-300">Monte sua melhor equipe, aguente o máximo de batalhas e troque o banco por EXP e caixas. Qualidade da equipe vale mais que tempo online.</p>
          </div>
          <div className="grid w-full gap-2 text-sm sm:w-auto sm:min-w-[220px]">
            <div className="flex items-center justify-between gap-6 rounded-2xl border border-amber-400/30 bg-black/40 px-4 py-2">
              <span className="text-xs font-bold text-slate-300">Moedas PvE</span>
              <span key={s.coins} className="text-xl font-black text-amber-300" style={{ animation: "pveCount .5s ease-out both" }}>🪙 {s.coins}</span>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-2">
              <p className="mb-1 flex justify-between text-[11px] font-bold text-slate-300"><span>Ganho de hoje</span><span>{s.earnedToday}/{s.dailyCap}</span></p>
              <Bar value={s.earnedToday} max={s.dailyCap} label="Ganho diário" />
            </div>
          </div>
        </div>
      </div>

      {/* Abas */}
      <div className="grid grid-cols-5 gap-1 rounded-2xl border border-white/10 bg-slate-950/70 p-1 sm:gap-1.5 sm:p-1.5" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => { setTab(t.id); setMsg(null); }}
            className={`flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-2 text-[10.5px] font-bold transition sm:flex-row sm:gap-1 sm:px-3 sm:text-sm ${tab === t.id ? "bg-amber-400 text-black shadow" : "text-slate-300 hover:bg-white/5"}`}>
            <span>{t.icon}</span>{t.label}
          </button>
        ))}
      </div>

      {msg && <p role="status" className="pve-anim rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100" style={{ animation: "pvePop .35s ease-out both" }}>{msg}</p>}

      <div key={`${tab}-${building ?? ""}-${s.run?.id ?? ""}`} className="pve-anim" style={{ animation: "pveFadeUp .45s ease-out both" }}>
        {tab === "play" && (
          s.run && runTheme ? (
            <RunStage state={s} theme={runTheme} onRefresh={refresh} notify={setMsg} />
          ) : building ? (
            <TeamBuilder mascots={s.mascots} maxMegas={s.maxMegas} theme={MODES[building]} debug={debug} busy={busy} onStart={(ids, roles, abilities) => onStart(building, ids, roles, abilities)} onBack={() => setBuilding(null)} />
          ) : (
            <ModeSelect state={s} debug={debug} usedUp={usedUp} onPick={setBuilding} onRefresh={refresh} notify={setMsg} />
          )
        )}
        {tab === "shop" && <ShopPanel state={s} boxes={boxes} onRefresh={refresh} notify={setMsg} />}
        {tab === "ranking" && <RankingPanel />}
        {tab === "history" && <History state={s} />}
        {tab === "rules" && <Rules />}
      </div>

      {/* Ferramentas de admin (só equipe) */}
      {isAdmin && <details className="rounded-2xl border border-sky-400/20 bg-sky-400/5 p-3 text-sm text-slate-300">
        <summary className="cursor-pointer text-xs font-black uppercase tracking-widest text-sky-300">🛠️ Ferramentas de admin / debug</summary>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={debug} onChange={(e) => setDebug(e.target.checked)} />
            Modo debug na próxima run (sem limite diário, sem SUS e sem moedas; mostra os números da luta)
          </label>
          {debug && (
            <label className="flex items-center gap-1.5 text-xs">
              começar na vitória
              <input type="number" min={0} max={59} value={startAt} onChange={(e) => setStartAt(Number(e.target.value))} className="w-16 rounded border border-slate-700 bg-black/40 px-1 py-0.5" />
              <span className="text-slate-500">(4 → próxima é clone)</span>
            </label>
          )}
          <button disabled={busy} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-bold hover:bg-slate-800"
            onClick={() => start(async () => { await pveResetTodayAction(); await refresh(); setMsg("Participação de hoje liberada."); })}>
            Liberar nova participação
          </button>
        </div>
      </details>}
    </div>
  );
}

function ModeSelect({ state, debug, usedUp, onPick, onRefresh, notify }: { state: State; debug: boolean; usedUp: boolean; onPick: (k: PveKind) => void; onRefresh: () => Promise<void>; notify: (m: string | null) => void }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
        <div className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-2 sm:w-auto ${state.runsToday >= state.dailyRuns ? "border-rose-400/50 bg-rose-500/15" : "border-emerald-400/50 bg-emerald-500/15"}`}><span className="text-3xl font-black text-white">{Math.max(0, state.dailyRuns - state.runsToday)}<span className="text-lg text-slate-300">/{state.dailyRuns}</span></span><span className="text-xs font-bold leading-tight text-slate-200">participação(ões)<br />restante(s) hoje<br /><span className="font-normal text-slate-400">gasta ao encerrar · renova à meia-noite (BRT)</span></span></div>
        {debug && <Pill className="border-sky-400/50 bg-sky-400/15 text-sky-200">Debug ligado</Pill>}
      </div>
      <SusPanel state={state} onRefresh={onRefresh} notify={notify} />
      {usedUp && <p className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-sm text-rose-100">⚠️ <b>Participação de hoje já usada.</b> Você ainda pode jogar em <b>modo treino</b>: <b>nenhuma recompensa</b> (moedas ou EXP) e, se perder, os mascotes caem no SUS como numa run normal. Volte amanhã para uma participação com recompensas.</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {(Object.values(MODES) as ModeTheme[]).map((m, i) => (
          <div key={m.key} className={`pve-anim group relative overflow-hidden rounded-3xl border ${m.border} bg-gradient-to-br ${m.grad} p-5 transition hover:-translate-y-1`} style={{ animation: `pveFadeUp .5s ease-out ${i * 120}ms both` }}>
            <div className="pointer-events-none absolute -right-8 -top-8 opacity-25 transition duration-500 group-hover:scale-110 group-hover:opacity-40"><ModeIcon theme={m} size="big" px={200} /></div>
            <div className="relative space-y-3">
              <ModeIcon theme={m} size="big" px={96} float />
              <h2 className="text-2xl font-black text-white">{m.title}</h2>
              <p className={`text-sm font-semibold ${m.text}`}>{m.tagline}</p>
              <ul className="space-y-1 text-sm text-slate-200">
                {m.bullets.map((b) => <li key={b} className="flex gap-2"><span className={m.text}>▸</span>{b}</li>)}
              </ul>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Pill className="border-white/15 bg-black/30 text-slate-200">até {PVE_CONFIG.maxBattles} batalhas</Pill>
                <Pill className="border-white/15 bg-black/30 text-slate-200">1 a 6 mascotes</Pill>
                <Pill className="border-fuchsia-400/30 bg-fuchsia-400/10 text-fuchsia-200">⚡ máx. {state.maxMegas} megas</Pill>
                {m.key === "DOPPELGANGER" && <Pill className="border-white/15 bg-black/30 text-slate-200">clone a cada {PVE_CONFIG.doppelEvery}</Pill>}
              </div>
              <button onClick={() => onPick(m.key)} className={`mt-2 w-full rounded-xl px-4 py-3 text-sm font-black transition disabled:opacity-40 ${m.solid}`}>
                {usedUp ? "Escolher equipe (treino) →" : "Escolher equipe →"}
              </button>
            </div>
          </div>
        ))}
      </div>
      <HowItWorks />
    </div>
  );
}

function History({ state }: { state: State }) {
  const [open, setOpen] = useState<string | null>(null);
  if (state.history.length === 0) return <Panel><p className="py-8 text-center text-sm text-slate-500">Nenhum desafio concluído ainda.</p></Panel>;
  const real = state.history.filter((h) => !h.debug && !h.practice);
  const best = real.reduce((m, h) => Math.max(m, h.battles), 0);
  const totalCoins = real.reduce((sum, h) => sum + h.settledCoins, 0);
  const totalClones = real.reduce((sum, h) => sum + h.doppelWins, 0);
  const byId = new Map(state.mascots.map((m) => [m.id, m]));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Desafios", String(real.length)], ["Melhor sequência", `${best} vitórias`], ["Clones vencidos", String(totalClones)], ["Moedas ganhas", `🪙 ${totalCoins}`]].map(([l, v]) => (
          <div key={l} className="rounded-2xl border border-white/10 bg-slate-950/70 p-3 text-center"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{l}</p><p className="text-lg font-black text-white">{v}</p></div>
        ))}
      </div>
      {state.history.map((h, i) => {
        const t = MODES[h.kind];
        const o = OUTCOME[h.outcome ?? "QUIT"] ?? OUTCOME.QUIT;
        const isOpen = open === h.id;
        const mins = h.endedAt ? Math.max(1, Math.round((new Date(h.endedAt).getTime() - new Date(h.createdAt).getTime()) / 60000)) : null;
        return (
          <div key={h.id} className={`pve-anim overflow-hidden rounded-2xl border bg-slate-950/70 ${isOpen ? t.border : "border-white/10"}`} style={{ animation: `pveSlideIn .35s ease-out ${i * 40}ms both` }}>
            <button onClick={() => setOpen(isOpen ? null : h.id)} aria-expanded={isOpen} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 p-3 text-left">
              <ModeIcon theme={t} px={40} />
              <div className="min-w-0 flex-1 basis-40">
                <p className="text-sm font-black text-white">{t.title}{h.debug ? " · debug" : ""}{h.practice ? " · treino" : ""}</p>
                <p className="text-[11px] text-slate-400">{h.endedAt ? new Date(h.endedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : ""}{mins ? ` · ${mins} min` : ""}</p>
              </div>
              <Pill className={`!px-2.5 !py-1 !text-[11px] ${o.cls}`}>{o.icon} {o.label}{h.outcome === "DEFEAT" ? ` na batalha ${Math.max(h.fightLog.length, h.battles + 1)}` : h.outcome === "QUIT" ? ` após ${h.battles} vitórias` : ""}</Pill>
              <span className="text-xs text-slate-300">{h.battles} vitórias{h.kind === "DOPPELGANGER" ? ` · ${h.doppelWins} clones` : ""}</span>
              <span className="text-xs font-black text-amber-300">+{h.settledCoins} 🪙</span>
              <span className="text-xs text-slate-500">{isOpen ? "▲" : "▼ relatório"}</span>
            </button>
            {isOpen && (
              <div className="space-y-3 border-t border-white/10 p-3" style={{ animation: "pveFadeUp .35s ease-out both" }}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-400">Equipe:</span>
                  {h.mascotIds.map((id) => { const m = byId.get(id); return m ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={id} src={m.sprite} alt={m.name} title={`${m.name} Nv. ${m.level}`} className="h-9 w-9 object-contain" style={{ imageRendering: "pixelated" }} />
                  ) : <span key={id} className="text-[11px] text-slate-600">?</span>; })}
                  {h.fightLog.length > 0 && <span className="ml-auto text-[11px] text-slate-400">Pontuação <b className="text-white">{runScore(h.fightLog).toLocaleString("pt-BR")}</b></span>}
                </div>
                <RunReport fights={h.fightLog} summary={h.endSummary} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Rules() {
  const rows = [3, 9, 15, 30].map((n) => `${n} vitórias → −${Math.round(Math.min(PVE_CONFIG.debuffCapPct, Math.floor(n / PVE_CONFIG.debuffEveryBattles) * PVE_CONFIG.debuffStepPct) * 100)}%`);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel>
        <h3 className="mb-2 font-black text-white">Como funciona</h3>
        <ul className="space-y-1.5 text-sm text-slate-300">
          <li>• Uma participação por dia, com a equipe escolhida de 1 a 6 mascotes (no máximo 2 megas). Ela só é gasta quando o desafio <b>termina</b> e não acumula para o dia seguinte.</li>
          <li>• Luta a luta, sem cooldown. Cada vitória soma moedas ao banco.</li>
          <li>• O adversário sobe +1 nível a cada {PVE_CONFIG.enemyLevelEveryBattles} vitórias.</li>
          <li>• Sua equipe perde {Math.round(PVE_CONFIG.debuffStepPct * 100)}% de atributos a cada {PVE_CONFIG.debuffEveryBattles} vitórias (máx. {Math.round(PVE_CONFIG.debuffCapPct * 100)}%).</li>
          <li>• Máximo de {PVE_CONFIG.maxBattles} batalhas; completar não tem taxa.</li>
          <li>• <b>Virou a meia-noite?</b> O desafio em andamento continua valendo e não expira. Ele conta como a participação do dia em que for <b>encerrado</b>, e o limite diário de moedas também vale pelo dia do encerramento.</li>
        </ul>
        <p className="mt-3 text-[11px] text-slate-500">Exemplos de debuff: {rows.join(" · ")}</p>
      </Panel>
      <Panel delay={80}>
        <h3 className="mb-2 font-black text-white">Terminando o desafio</h3>
        <ul className="space-y-1.5 text-sm text-slate-300">
          <li>• <b>Desistir:</b> {Math.round(PVE_CONFIG.quitFeePct * 100)}% do banco fica como taxa.</li>
          <li>• <b>Derrota:</b> perde {Math.round(PVE_CONFIG.defeatLossPct * 100)}% do banco e a equipe vai ao SUS.</li>
          <li>• O restante vira Moedas PvE (limite de {PVE_CONFIG.dailyCoinCap} ganhas por dia). As moedas podem ser guardadas para gastar quando quiser.</li>
        </ul>
      </Panel>
      <Panel delay={120} className="md:col-span-2">
        <h3 className="mb-2 font-black text-white">🏆 Como a pontuação é calculada</h3>
        <p className="mb-2 text-sm text-slate-300">A pontuação do <b>Ranking</b> é calculada quando o desafio termina, somando todas as batalhas lutadas:</p>
        <ul className="space-y-1.5 text-sm text-slate-300">
          <li>• <b>+1 por ponto de dano</b> causado pela sua equipe.</li>
          <li>• <b>+1 por ponto de suporte</b>: dano absorvido pelo Guardião/Defensor/Sobrevivente, cura feita, buffs dados (Encorajador etc.) e debuffs aplicados nos inimigos.</li>
          <li>• <b>+{SCORE_RULES.ko} por K.O.</b> em um mascote inimigo.</li>
          <li>• <b>+{SCORE_RULES.win} por batalha vencida</b> e <b>+{SCORE_RULES.clone} extras por clone vencido</b>.</li>
          <li>• <b>−{Math.round(SCORE_RULES.receivedPenalty * 100)}% do dano recebido</b> é descontado (a pontuação nunca fica abaixo de 0).</li>
        </ul>
        <p className="mt-3 text-[11px] font-black uppercase tracking-widest text-slate-400">Desistir ou ser derrotado</p>
        <ul className="mt-1 space-y-1.5 text-sm text-slate-300">
          <li>• <b>Não existe punição direta na pontuação.</b> Nada é subtraído por desistir ou perder: o que você já somou até ali fica.</li>
          <li>• <b>Desistir</b> encerra antes da próxima batalha: você não arrisca levar dano nem perder a equipe, mas também deixa de ganhar o que ela renderia (dano, K.O.s, +{SCORE_RULES.win} da vitória e o clone).</li>
          <li>• <b>Ser derrotado</b> conta a batalha perdida: o dano que você causou e os K.O.s dela entram, mas <b>sem o bônus de vitória</b>, e o dano recebido nela é descontado. Fora a pontuação, a derrota custa {Math.round(PVE_CONFIG.defeatLossPct * 100)}% do banco e leva a equipe ao SUS.</li>
          <li>• Desistir custa só {Math.round(PVE_CONFIG.quitFeePct * 100)}% do banco. Então a decisão é entre o risco de uma nova batalha e o que ela pode render.</li>
          <li>• Treino e debug não pontuam. O Ranking mostra a melhor run de cada jogador.</li>
        </ul>
      </Panel>
      <Panel delay={160}>
        <h3 className="mb-2 flex items-center gap-2 font-black text-fuchsia-200"><ModeIcon theme={MODES.DOPPELGANGER} px={28} /> Desafio dos Clones</h3>
        <ul className="space-y-1.5 text-sm text-slate-300">
          <li>• A cada {PVE_CONFIG.doppelEvery} batalhas surge o clone de uma equipe escalada por outro jogador em qualquer Liga Semanal, atual ou passada.</li>
          <li>• O clone pode vir de qualquer Liga Semanal já realizada, com as posturas que o jogador usou (mesmo as que você ainda não liberou). O resto do desafio segue igual: debuffs em você e inimigos crescendo.</li>
          <li>• O clone tem espécies, níveis, atributos, habilidades e posturas do time original.</li>
          <li>• Antes de lutar você vê a <b>prévia</b> do clone (equipe, níveis e % do seu poder) e pode desistir.</li>
          <li>• Cada clone vencido soma +{Math.round(PVE_CONFIG.cloneMultStep * 100)}% nas moedas das próximas vitórias (até +{Math.round(PVE_CONFIG.cloneMultCap * 100)}%).</li>
          <li>• A cada {PVE_CONFIG.eliteEvery} batalhas o clone é de <b>elite</b>: equipe mais forte e +{PVE_CONFIG.eliteBonus} moedas extras.</li>
          <li>• Vencer o clone paga +{PVE_CONFIG.doppelCoinBonus} moedas. Sem equipe na sua faixa de poder, entra um bot reforçado.</li>
        </ul>
      </Panel>
      <Panel delay={240}>
        <h3 className="mb-2 font-black text-white">🛒 Loja PvE</h3>
        <ul className="space-y-1.5 text-sm text-slate-300">
          <li>• Só abre fora de um desafio. O saldo é persistente: guarde moedas à vontade.</li>
          <li>• Cada item de EXP pode ser comprado <b>1 vez por dia</b> e é usado na hora, em qualquer mascote. As moedas você pode guardar para os itens e para as caixas Johto.</li>
          {EXP_ITEMS.map((i) => <li key={i.tier}>• {i.name}: {Math.round(i.pct * 100)}% do EXP que falta para o próximo nível — {i.cost} 🪙</li>)}
        </ul>
      </Panel>
    </div>
  );
}
