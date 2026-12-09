"use client";

import { useMemo, useState } from "react";
import { getStaticSpriteUrl } from "@/lib/mascot-data";
import type { EndSummary, FightLogEntry } from "@/lib/pve-challenge/service";
import { PVE_CONFIG } from "@/lib/pve-challenge/config";
import { supportPoints, runScore } from "@/lib/pve-challenge/support";
import { Pager, Pill } from "./pve-ui";

const OUTCOME: Record<string, string> = { QUIT: "Desistiu e resgatou", DEFEAT: "Derrota", MAX: "Completou todas as batalhas" };
const nf = (n: number) => Math.round(n).toLocaleString("pt-BR");

export function RunReport({ fights, summary, compact = false }: { fights: FightLogEntry[]; summary: EndSummary | null; compact?: boolean }) {
  const [fPage, setFPage] = useState(0);
  const t = useMemo(() => {
    const per = new Map<string, { name: string; pokemonId: number; dealt: number; received: number; kos: number; guard: number; heal: number; buff: number; debuff: number }>();
    for (const f of fights) for (const [id, m] of Object.entries(f.per)) {
      const cur = per.get(id) ?? { name: m.name, pokemonId: m.pokemonId, dealt: 0, received: 0, kos: 0, guard: 0, heal: 0, buff: 0, debuff: 0 };
      cur.dealt += m.dealt; cur.received += m.received; cur.kos += m.kos;
      cur.guard += m.guard ?? 0; cur.heal += m.heal ?? 0; cur.buff += m.buff ?? 0; cur.debuff += m.debuff ?? 0;
      per.set(id, cur);
    }
    const mascots = [...per.values()].sort((a, b) => b.dealt + supportPoints(b) - (a.dealt + supportPoints(a)));
    return {
      wins: fights.filter((f) => f.won).length,
      clones: fights.filter((f) => f.won && f.clone).length,
      dealt: fights.reduce((s, f) => s + f.dealt, 0),
      received: fights.reduce((s, f) => s + f.received, 0),
      kos: fights.reduce((s, f) => s + f.kos, 0),
      turns: fights.length ? Math.round(fights.reduce((s, f) => s + f.turns, 0) / fights.length) : 0,
      debuff: fights.reduce((m, f) => Math.max(m, f.debuffPct), 0),
      maxCoins: Math.max(1, ...fights.map((f) => f.coins)),
      mascots,
      maxDealt: Math.max(1, ...mascots.map((m) => m.dealt)),
      maxSupport: Math.max(1, ...mascots.map((m) => supportPoints(m))),
      support: mascots.reduce((s, m) => s + supportPoints(m), 0),
      coins: fights.reduce((s, f) => s + f.coins, 0),
    };
  }, [fights]);

  if (fights.length === 0) return <p className="rounded-xl border border-white/10 bg-black/30 p-4 text-center text-xs text-slate-400">Este desafio não tem relatório detalhado (foi feito antes dele existir ou não teve lutas).</p>;

  const stat = (label: string, value: string, cls = "text-white") => (
    <div className="rounded-xl border border-white/10 bg-black/30 p-2.5 text-center"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p><p className={`text-lg font-black ${cls}`}>{value}</p></div>
  );

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-purple-400/30 bg-gradient-to-br from-purple-950/50 via-slate-950 to-cyan-950/30 p-4 text-center">
        <p className="text-[10px] font-black uppercase tracking-[.25em] text-purple-300">Relatório do desafio</p>
        <p className="mt-1 text-4xl font-black text-white" style={{ animation: "pveCount .6s ease-out both" }}>{nf(runScore(fights))}</p>
        <p className="text-xs font-bold text-[#FFCB05]">PONTOS</p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {stat("Vitórias", `${t.wins}/${fights.length}`, "text-emerald-300")}
        {stat("Clones vencidos", String(t.clones), "text-fuchsia-300")}
        {stat("Dano causado", nf(t.dealt))}
        {stat("Dano recebido", nf(t.received), "text-rose-300")}
        {stat("K.O.s", String(t.kos), "text-amber-300")}
        {stat("Suporte", nf(t.support), "text-cyan-300")}
      </div>

      {/* Moedas por luta: mostra a curva de ganho e onde estavam os clones */}
      <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">Moedas por batalha · coluna da direita = debuff da equipe · máx. −{Math.round(t.debuff * 100)}%</p>
        <div className="-mx-1 overflow-x-auto px-1 pb-1"><div className="min-w-[400px] space-y-[3px]">
          {fights.slice(fPage * 10, fPage * 10 + 10).map((f, i) => (
            <div key={f.n} className="relative h-6 overflow-hidden rounded bg-slate-800/60">
              <div className={`absolute inset-y-0 left-0 origin-left rounded ${f.won ? (f.elite ? "bg-amber-300/70" : f.clone ? "bg-fuchsia-500/60" : "bg-emerald-500/55") : "bg-rose-500/60"}`} style={{ width: `${f.won ? Math.max(6, (f.coins / t.maxCoins) * 100) : 100}%`, animation: `pveGrowX .5s ease-out ${Math.min(i, 30) * 20}ms both` }} />
              <div className="relative flex h-full items-center gap-2 px-2 text-[11px] font-bold text-white">
                <span className="w-7 shrink-0 text-slate-200">#{f.n}</span>
                <span className="min-w-0 flex-1 truncate">{f.elite ? "👑 " : f.clone ? "🪞 " : ""}{f.name}{f.won ? "" : " 💀"}</span>
                <span className="shrink-0 tabular-nums">{f.won ? `+${f.coins} 🪙` : "derrota"}</span>
                <span className="w-10 shrink-0 text-right tabular-nums text-slate-200">−{Math.round(f.debuffPct * 100)}%</span>
              </div>
            </div>
          ))}
        </div></div>
        <Pager page={fPage} pages={Math.ceil(fights.length / 10)} onPage={setFPage} className="mt-2" />
        <div className="mt-1 flex flex-wrap gap-3 text-[10px] text-slate-500"><span><b className="text-emerald-400">■</b> vitória</span><span><b className="text-fuchsia-400">■</b> clone</span><span><b className="text-amber-300">■</b> clone de elite</span><span><b className="text-rose-500">■</b> derrota</span></div>
      </div>

      {/* Desempenho por mascote */}
      <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Desempenho da equipe <span className="font-normal normal-case tracking-normal text-slate-500">· barra laranja = dano · azul = suporte (defesa, cura, bônus e debuffs)</span></p>
        {t.mascots.map((m, i) => (
          <div key={m.name + i} className="grid grid-cols-[auto_1fr] gap-3 rounded-xl border border-white/10 bg-black/30 p-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={getStaticSpriteUrl(m.pokemonId)} alt="" className="h-12 w-12 object-contain" style={{ imageRendering: "pixelated" }} />
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-1.5 text-sm font-black text-white">{i === 0 && "👑 "}{m.name}{i === 0 && <Pill className="border-amber-400/50 bg-amber-400/10 text-amber-200">MVP</Pill>}</p>
              <div className="my-1 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-gradient-to-r from-orange-400 to-amber-300" style={{ width: `${(m.dealt / t.maxDealt) * 100}%` }} /></div>
              <div className="mb-1 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-sky-300" style={{ width: `${(supportPoints(m) / t.maxSupport) * 100}%` }} /></div>
              <p className="text-[11px] text-slate-300">Causou <b className="text-white">{nf(m.dealt)}</b> · Recebeu <b className="text-rose-300">{nf(m.received)}</b> · <b className="text-amber-300">{m.kos}</b> K.O.</p>
              {supportPoints(m) > 0 && (
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-cyan-200">
                  <b>Suporte {nf(supportPoints(m))}</b>
                  {m.guard > 0 && <span>🛡️ {nf(m.guard)} evitado</span>}
                  {m.heal > 0 && <span>💚 {nf(m.heal)} curado</span>}
                  {m.buff > 0 && <span>📣 {nf(m.buff)} de bônus aos aliados</span>}
                  {m.debuff > 0 && <span>⬇️ {nf(m.debuff)} em debuffs</span>}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {!compact && (
        <details className="rounded-xl border border-white/10 bg-black/30 p-3">
          <summary className="cursor-pointer text-xs font-black uppercase tracking-widest text-slate-300">Luta por luta ({fights.length})</summary>
          <div className="mt-2 max-h-80 space-y-1 overflow-y-auto text-[11px]">
            {fights.map((f) => (
              <div key={f.n} className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg border px-2 py-1.5 ${f.won ? "border-white/10 bg-white/5" : "border-rose-400/30 bg-rose-500/10"}`}>
                <b className="w-8 text-slate-300">#{f.n}</b>
                <span className="min-w-0 flex-1 truncate font-bold text-white">{f.clone ? (f.elite ? "👑 " : "🪞 ") : ""}{f.name}</span>
                <span className={f.won ? "text-emerald-300" : "text-rose-300"}>{f.won ? `+${f.coins} 🪙` : "derrota"}</span>
                <span className="text-slate-400">debuff −{Math.round(f.debuffPct * 100)}% · inimigo Nv.{Math.round(f.enemyLevels.reduce((s, n) => s + n, 0) / Math.max(1, f.enemyLevels.length))} · {f.turns}t · {nf(f.dealt)}/{nf(f.received)}</span>
              </div>
            ))}
          </div>
        </details>
      )}

      {summary && (
        <div className="rounded-2xl border border-amber-400/30 bg-amber-400/5 p-3">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-amber-200">Fechamento · {OUTCOME[summary.outcome] ?? summary.outcome}</p>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div><p className="text-slate-500">Banco</p><p className="font-black text-white">{nf(summary.kept + summary.lost)}</p></div>
            <div><p className="text-slate-500">{summary.outcome === "DEFEAT" ? "Perdido na derrota" : "Taxa"}</p><p className="font-black text-rose-300">−{nf(summary.lost)}</p></div>
            <div><p className="text-slate-500">Moedas recebidas</p><p className="font-black text-amber-300">+{nf(summary.granted)}{summary.capped ? ` (limite de ${PVE_CONFIG.dailyCoinCap}/dia)` : ""}</p></div>
            <div><p className="text-slate-500">Pontuação</p><p className="font-black text-white">{nf(runScore(fights))}</p></div>
          </div>
        </div>
      )}
    </div>
  );
}
