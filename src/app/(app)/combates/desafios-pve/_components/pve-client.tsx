"use client";

import { useState, useTransition } from "react";
import { PVE_CONFIG, EXP_ITEMS } from "@/lib/pve-challenge/config";
import type { PveKind } from "@/lib/pve-challenge/config";
import type { getPveState } from "@/lib/pve-challenge/service";
import { pveResetTodayAction, pveStartAction, pveStateAction } from "../actions";
import { HowItWorks } from "./how-it-works";
import { Bar, MODES, ModeIcon, Panel, Pill, PveStyles, type ModeTheme } from "./pve-ui";
import { RunStage } from "./run-stage";
import { ShopPanel } from "./shop-panel";
import { TeamBuilder } from "./team-builder";

type State = Awaited<ReturnType<typeof getPveState>>;
type Tab = "play" | "shop" | "history" | "rules";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "play", label: "Desafios", icon: "⚔️" },
  { id: "shop", label: "Loja PvE", icon: "🛒" },
  { id: "history", label: "Histórico", icon: "📜" },
  { id: "rules", label: "Regras", icon: "📖" },
];
const OUTCOME: Record<string, { label: string; cls: string }> = {
  QUIT: { label: "Desistiu", cls: "border-slate-500/50 text-slate-200" },
  DEFEAT: { label: "Derrota", cls: "border-rose-400/50 bg-rose-400/10 text-rose-200" },
  MAX: { label: "Completou!", cls: "border-emerald-400/50 bg-emerald-400/10 text-emerald-200" },
};

export function PveClient({ initial, boxes }: { initial: State; boxes: { id: string; name: string; cost: number }[] }) {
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

  const onStart = (kind: PveKind, ids: string[], roles: Record<string, string>) => start(async () => {
    setMsg(null);
    const r = await pveStartAction(kind, ids, { debug, startAt, roles });
    if (!r.ok) return setMsg(r.error);
    setBuilding(null);
    await refresh();
  });

  const runTheme = s.run ? MODES[s.run.kind] : null;
  const usedUp = s.runsToday >= s.dailyRuns && !debug;

  return (
    <div className="pve-anim space-y-5">
      <PveStyles />

      {/* Hero + carteira */}
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-900/60 via-slate-900 to-slate-950 p-5">
        <div className="pointer-events-none absolute -right-10 -top-10 h-56 w-56 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-10 h-48 w-48 rounded-full bg-fuchsia-500/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-4">
          <div className="min-w-[220px] flex-1">
            <Pill className="border-amber-400/50 bg-amber-400/10 text-amber-200">PROTÓTIPO · SÓ ADMIN</Pill>
            <h1 className="mt-2 bg-gradient-to-r from-amber-200 via-white to-fuchsia-200 bg-clip-text text-3xl font-black text-transparent sm:text-4xl">Desafios PvE</h1>
            <p className="mt-1 max-w-xl text-sm text-slate-300">Monte sua melhor equipe, aguente o máximo de batalhas e troque o banco por EXP e caixas. Qualidade da equipe vale mais que tempo online.</p>
          </div>
          <div className="grid min-w-[220px] gap-2 text-sm">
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
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/10 bg-slate-950/70 p-1.5" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => { setTab(t.id); setMsg(null); }}
            className={`flex-1 rounded-xl px-3 py-2 text-sm font-bold transition ${tab === t.id ? "bg-amber-400 text-black shadow" : "text-slate-300 hover:bg-white/5"}`}>
            <span className="mr-1">{t.icon}</span>{t.label}
          </button>
        ))}
      </div>

      {msg && <p role="status" className="pve-anim rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100" style={{ animation: "pvePop .35s ease-out both" }}>{msg}</p>}

      <div key={`${tab}-${building ?? ""}-${s.run?.id ?? ""}`} className="pve-anim" style={{ animation: "pveFadeUp .45s ease-out both" }}>
        {tab === "play" && (
          s.run && runTheme ? (
            <RunStage state={s} theme={runTheme} onRefresh={refresh} notify={setMsg} />
          ) : building ? (
            <TeamBuilder mascots={s.mascots} theme={MODES[building]} debug={debug} busy={busy} onStart={(ids, roles) => onStart(building, ids, roles)} onBack={() => setBuilding(null)} />
          ) : (
            <ModeSelect state={s} debug={debug} usedUp={usedUp} onPick={setBuilding} />
          )
        )}
        {tab === "shop" && <ShopPanel state={s} boxes={boxes} onRefresh={refresh} notify={setMsg} />}
        {tab === "history" && <History state={s} />}
        {tab === "rules" && <Rules />}
      </div>

      {/* Ferramentas de admin */}
      <details className="rounded-2xl border border-sky-400/20 bg-sky-400/5 p-3 text-sm text-slate-300">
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
      </details>
    </div>
  );
}

function ModeSelect({ state, debug, usedUp, onPick }: { state: State; debug: boolean; usedUp: boolean; onPick: (k: PveKind) => void }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
        <div className={`flex items-center gap-3 rounded-2xl border px-4 py-2 ${state.runsToday >= state.dailyRuns ? "border-rose-400/50 bg-rose-500/15" : "border-emerald-400/50 bg-emerald-500/15"}`}><span className="text-3xl font-black text-white">{Math.max(0, state.dailyRuns - state.runsToday)}<span className="text-lg text-slate-300">/{state.dailyRuns}</span></span><span className="text-xs font-bold leading-tight text-slate-200">participação(ões)<br />restante(s) hoje<br /><span className="font-normal text-slate-400">renova à meia-noite (BRT)</span></span></div>
        <Pill className="border-white/15 bg-white/5">Equipes da Liga Semanal disponíveis: {state.replicaPool}</Pill>
        {debug && <Pill className="border-sky-400/50 bg-sky-400/15 text-sky-200">Debug ligado</Pill>}
      </div>
      {usedUp && <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">Você já usou a participação de hoje. Volte amanhã (ou libere uma nova nas ferramentas de admin).</p>}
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
                {m.key === "DOPPELGANGER" && <Pill className="border-white/15 bg-black/30 text-slate-200">clone a cada {PVE_CONFIG.doppelEvery}</Pill>}
              </div>
              <button disabled={usedUp} onClick={() => onPick(m.key)} className={`mt-2 w-full rounded-xl px-4 py-3 text-sm font-black transition disabled:opacity-40 ${m.solid}`}>
                Escolher equipe →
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
  if (state.history.length === 0) return <Panel><p className="py-8 text-center text-sm text-slate-500">Nenhum desafio concluído ainda.</p></Panel>;
  return (
    <div className="space-y-2">
      {state.history.map((h, i) => {
        const t = MODES[h.kind];
        const o = OUTCOME[h.outcome ?? "QUIT"] ?? OUTCOME.QUIT;
        return (
          <div key={h.id} className="pve-anim flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/70 p-3" style={{ animation: `pveSlideIn .35s ease-out ${i * 40}ms both` }}>
            <ModeIcon theme={t} px={40} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black text-white">{t.title}{h.debug ? " · debug" : ""}</p>
              <p className="text-[11px] text-slate-400">{h.endedAt ? new Date(h.endedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : ""}</p>
            </div>
            <Pill className={o.cls}>{o.label}</Pill>
            <span className="text-xs text-slate-300">{h.battles} vitórias{h.kind === "DOPPELGANGER" ? ` · ${h.doppelWins} clones` : ""}</span>
            <span className="text-xs font-black text-amber-300">+{h.settledCoins} 🪙</span>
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
          <li>• Uma participação por dia, com a equipe escolhida de 1 a 6 mascotes.</li>
          <li>• Luta a luta, sem cooldown. Cada vitória soma moedas ao banco.</li>
          <li>• O adversário sobe +1 nível a cada {PVE_CONFIG.enemyLevelEveryBattles} vitórias.</li>
          <li>• Sua equipe perde {Math.round(PVE_CONFIG.debuffStepPct * 100)}% de atributos a cada {PVE_CONFIG.debuffEveryBattles} vitórias (máx. {Math.round(PVE_CONFIG.debuffCapPct * 100)}%).</li>
          <li>• Máximo de {PVE_CONFIG.maxBattles} batalhas; completar não tem taxa.</li>
          <li>• <b>Virou a meia-noite?</b> O desafio em andamento continua valendo e não expira. Ele conta como participação do dia em que começou, então a de hoje já renova; o limite diário de moedas vale pelo dia em que você encerrar.</li>
        </ul>
        <p className="mt-3 text-[11px] text-slate-500">Exemplos de debuff: {rows.join(" · ")}</p>
      </Panel>
      <Panel delay={80}>
        <h3 className="mb-2 font-black text-white">Terminando o desafio</h3>
        <ul className="space-y-1.5 text-sm text-slate-300">
          <li>• <b>Desistir:</b> {Math.round(PVE_CONFIG.quitFeePct * 100)}% do banco fica como taxa.</li>
          <li>• <b>Derrota:</b> perde {Math.round(PVE_CONFIG.defeatLossPct * 100)}% do banco e a equipe vai ao SUS.</li>
          <li>• O restante vira Moedas PvE (limite de {PVE_CONFIG.dailyCoinCap} por dia) e ainda rende 1 Item de EXP conforme o tamanho do banco.</li>
        </ul>
      </Panel>
      <Panel delay={160}>
        <h3 className="mb-2 flex items-center gap-2 font-black text-fuchsia-200"><ModeIcon theme={MODES.DOPPELGANGER} px={28} /> Desafio dos Clones</h3>
        <ul className="space-y-1.5 text-sm text-slate-300">
          <li>• A cada {PVE_CONFIG.doppelEvery} batalhas surge o clone de uma equipe escalada por outro jogador em qualquer Liga Semanal, atual ou passada.</li>
          <li>• O clone pode vir de qualquer Liga Semanal já realizada, com as posturas que o jogador usou (mesmo as que você ainda não liberou). O resto do desafio segue igual: debuffs em você e inimigos crescendo.</li>
          <li>• O clone tem espécies, níveis, atributos, habilidades e posturas do time original.</li>
          <li>• Vencer o clone paga +{PVE_CONFIG.doppelCoinBonus} moedas. Sem equipe na sua faixa de poder, entra um bot reforçado.</li>
        </ul>
      </Panel>
      <Panel delay={240}>
        <h3 className="mb-2 font-black text-white">🛒 Loja PvE</h3>
        <ul className="space-y-1.5 text-sm text-slate-300">
          <li>• Só abre fora de um desafio. O saldo é persistente.</li>
          {EXP_ITEMS.map((i) => <li key={i.tier}>• {i.name}: {Math.round(i.pct * 100)}% do EXP do próximo nível — {i.cost} 🪙</li>)}
        </ul>
      </Panel>
    </div>
  );
}
