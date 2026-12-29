"use client";

import { TrainerBadge } from "@/components/trainer/trainer-badge";
import { useEffect, useState } from "react";
import type { PveKind } from "@/lib/pve-challenge/config";
import type { RankingEntry } from "@/lib/pve-challenge/service";
import { pveRankingAction } from "../actions";
import { MODES, ModeIcon, Panel, Pill } from "./pve-ui";

const nf = (n: number) => Math.round(n).toLocaleString("pt-BR");
const OUTCOME: Record<string, string> = { QUIT: "Desistiu", DEFEAT: "Derrota", MAX: "Completou!" };
const FILTERS: { v: PveKind | "ALL"; l: string }[] = [{ v: "ALL", l: "Todos" }, { v: "RESISTENCIA", l: "Resistência" }, { v: "DOPPELGANGER", l: "Clones" }];
const MEDAL = ["🥇", "🥈", "🥉"];

export function RankingPanel() {
  const [kind, setKind] = useState<PveKind | "ALL">("ALL");
  const [rows, setRows] = useState<RankingEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setRows(null); setErr(null);
    pveRankingAction(kind).then((r) => { if (alive) r.ok ? setRows(r.data) : setErr(r.error); });
    return () => { alive = false; };
  }, [kind]);

  return (
    <div className="space-y-3">
      <Panel>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto text-sm font-black uppercase tracking-widest text-slate-300">🏆 Melhores runs</h3>
          {FILTERS.map((f) => (
            <button key={f.v} onClick={() => setKind(f.v)} className={`rounded-full border px-3 py-1 text-xs font-bold ${kind === f.v ? "border-amber-400 bg-amber-400 text-black" : "border-slate-700 text-slate-300 hover:bg-slate-800"}`}>{f.l}</button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Cada jogador aparece com a sua melhor run. Treino e debug não entram. Pontuação = dano + suporte + K.O.s + vitórias + clones − 20% do dano recebido.</p>
      </Panel>
      {err && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-100">{err}</p>}
      {!rows && !err && <p className="py-8 text-center text-sm text-slate-500">Carregando…</p>}
      {rows?.length === 0 && <Panel><p className="py-8 text-center text-sm text-slate-500">Nenhuma run ranqueada ainda.</p></Panel>}
      {rows?.map((r) => {
        const t = MODES[r.kind];
        const isOpen = open === r.runId;
        return (
          <div key={r.runId} className={`overflow-hidden rounded-2xl border bg-slate-950/70 ${r.mine ? "border-amber-400/60" : isOpen ? t.border : "border-white/10"}`}>
            <button onClick={() => setOpen(isOpen ? null : r.runId)} aria-expanded={isOpen} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 p-3 text-left">
              <span className="w-9 text-center text-lg font-black text-amber-300">{MEDAL[r.rank - 1] ?? `#${r.rank}`}</span>
              <ModeIcon theme={t} px={36} />
              <div className="min-w-0 flex-1 basis-36">
                <p className="truncate text-sm font-black text-white"><TrainerBadge playerId={r.playerId} /> {r.playerName}{r.mine ? " (você)" : ""}</p>
                <p className="text-[11px] text-slate-400">{t.title} · chegou à batalha {r.reached}</p>
              </div>
              <div className="flex -space-x-2">
                {r.mascots.map((m, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={m.sprite} alt={m.name} title={m.name} className="h-8 w-8 object-contain" style={{ imageRendering: "pixelated" }} />
                ))}
              </div>
              <span className="text-right text-lg font-black text-white">{nf(r.score)}<span className="block text-[10px] font-bold uppercase text-slate-500">pontos</span></span>
            </button>
            {isOpen && (
              <div className="space-y-3 border-t border-white/10 p-3">
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <Pill className="border-white/15 bg-black/30 text-slate-200">{r.wins} vitórias</Pill>
                  {r.kind === "DOPPELGANGER" && <Pill className="border-fuchsia-400/30 bg-fuchsia-400/10 text-fuchsia-200">{r.clones} clones vencidos</Pill>}
                  <Pill className="border-white/15 bg-black/30 text-slate-200">{OUTCOME[r.outcome ?? "QUIT"] ?? r.outcome}</Pill>
                  <Pill className="border-amber-400/30 bg-amber-400/10 text-amber-200">+{nf(r.coins)} 🪙</Pill>
                  {r.endedAt && <span className="self-center text-slate-500">{new Date(r.endedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[...r.mascots].sort((a, b) => b.points - a.points).map((m, i) => (
                    <div key={i} className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={m.sprite} alt="" className="h-10 w-10 shrink-0 object-contain" style={{ imageRendering: "pixelated" }} />
                      <div className="min-w-0 flex-1 text-[11px] text-slate-300">
                        <p className="truncate text-xs font-black text-white">{m.name} <span className="font-normal text-slate-400">Nv. {m.level}</span></p>
                        <p>⚔️ {nf(m.dealt)} · 🛡️ suporte {nf(m.support)} · 💀 {m.kos} K.O.</p>
                      </div>
                      <span className="text-right text-sm font-black text-amber-300">{nf(m.points)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
