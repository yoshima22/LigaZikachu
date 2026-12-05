"use client";

import { useMemo } from "react";
import { getStaticSpriteUrl } from "@/lib/mascot-data";
import type { EndSummary, FightLogEntry } from "@/lib/pve-challenge/service";
import { PVE_CONFIG } from "@/lib/pve-challenge/config";
import { Pill } from "./pve-ui";

const OUTCOME: Record<string, string> = { QUIT: "Desistiu e resgatou", DEFEAT: "Derrota", MAX: "Completou todas as batalhas" };
const nf = (n: number) => Math.round(n).toLocaleString("pt-BR");

/** Pontuação do relatório (só comparativa, não paga nada): dano + K.O.s + vitórias + clones − 20% do dano recebido. */
export function runScore(fights: FightLogEntry[]) {
  const wins = fights.filter((f) => f.won).length;
  const clones = fights.filter((f) => f.won && f.clone).length;
  const dealt = fights.reduce((s, f) => s + f.dealt, 0);
  const received = fights.reduce((s, f) => s + f.received, 0);
  const kos = fights.reduce((s, f) => s + f.kos, 0);
  return Math.max(0, Math.round(dealt + kos * 500 + wins * 300 + clones * 1000 - received * 0.2));
}

export function RunReport({ fights, summary, compact = false }: { fights: FightLogEntry[]; summary: EndSummary | null; compact?: boolean }) {
  const t = useMemo(() => {
    const per = new Map<string, { name: string; pokemonId: number; dealt: number; received: number; kos: number }>();
    for (const f of fights) for (const [id, m] of Object.entries(f.per)) {
      const cur = per.get(id) ?? { name: m.name, pokemonId: m.pokemonId, dealt: 0, received: 0, kos: 0 };
      cur.dealt += m.dealt; cur.received += m.received; cur.kos += m.kos;
      per.set(id, cur);
    }
    const mascots = [...per.values()].sort((a, b) => b.dealt - a.dealt);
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
        {stat("Turnos/luta", String(t.turns))}
      </div>

      {/* Moedas por luta: mostra a curva de ganho e onde estavam os clones */}
      <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">Moedas por batalha · debuff máx. −{Math.round(t.debuff * 100)}%</p>
        <div className="flex h-24 items-end gap-[3px] overflow-x-auto pb-5">
          {fights.map((f, i) => (
            <div key={f.n} title={`#${f.n} ${f.name} — ${f.won ? `+${f.coins} 🪙` : "derrota"} · debuff −${Math.round(f.debuffPct * 100)}%`} className="relative flex h-full min-w-[14px] flex-1 flex-col justify-end">
              <div className={`w-full origin-bottom rounded-t ${f.won ? (f.elite ? "bg-amber-300" : f.clone ? "bg-fuchsia-400" : "bg-emerald-400") : "bg-rose-500"}`} style={{ height: `${f.won ? Math.max(8, (f.coins / t.maxCoins) * 100) : 100}%`, animation: `pveGrow .5s ease-out ${i * 25}ms both`, opacity: f.won ? 1 : 0.55 }} />
              {(f.clone || !f.won) && <span className="absolute -bottom-5 left-1/2 -translate-x-1/2 text-[11px]">{f.won ? (f.elite ? "👑" : "🪞") : "💀"}</span>}
            </div>
          ))}
        </div>
        <div className="mt-1 flex flex-wrap gap-3 text-[10px] text-slate-500"><span><b className="text-emerald-400">■</b> vitória</span><span><b className="text-fuchsia-400">■</b> clone</span><span><b className="text-amber-300">■</b> clone de elite</span><span><b className="text-rose-500">■</b> derrota</span></div>
      </div>

      {/* Desempenho por mascote */}
      <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Desempenho da equipe</p>
        {t.mascots.map((m, i) => (
          <div key={m.name + i} className="grid grid-cols-[auto_1fr] gap-3 rounded-xl border border-white/10 bg-black/30 p-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={getStaticSpriteUrl(m.pokemonId)} alt="" className="h-12 w-12 object-contain" style={{ imageRendering: "pixelated" }} />
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-1.5 text-sm font-black text-white">{i === 0 && "👑 "}{m.name}{i === 0 && <Pill className="border-amber-400/50 bg-amber-400/10 text-amber-200">MVP</Pill>}</p>
              <div className="my-1 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-gradient-to-r from-orange-400 to-amber-300" style={{ width: `${(m.dealt / t.maxDealt) * 100}%` }} /></div>
              <p className="text-[11px] text-slate-300">Causou <b className="text-white">{nf(m.dealt)}</b> · Recebeu <b className="text-rose-300">{nf(m.received)}</b> · <b className="text-amber-300">{m.kos}</b> K.O.</p>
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
            <div><p className="text-slate-500">EXP garantido</p><p className="font-black text-white">{summary.expTier ? `Item de EXP ${summary.expTier}` : "—"}</p></div>
          </div>
        </div>
      )}
    </div>
  );
}
