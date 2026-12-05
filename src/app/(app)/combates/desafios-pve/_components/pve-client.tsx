"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  pveBuyBoxAction,
  pveBuyExpAction,
  pveFightAction,
  pveQuitAction,
  pveResetTodayAction,
  pveStartAction,
  pveStateAction,
  pveUseExpAction,
} from "../actions";
import type { FightView, getPveState } from "@/lib/pve-challenge/service";
import type { PveKind } from "@/lib/pve-challenge/config";

type State = Awaited<ReturnType<typeof getPveState>>;
const sprite = (id: number) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
const FRAME_MS = 650;

export function PveClient({ initial, boxes }: { initial: State; boxes: { id: string; name: string; cost: number }[] }) {
  const [s, setS] = useState<State>(initial);
  const [kind, setKind] = useState<PveKind>("RESISTENCIA");
  const [picked, setPicked] = useState<string[]>([]);
  const [debug, setDebug] = useState(false);
  const [startAt, setStartAt] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [fight, setFight] = useState<FightView | null>(null);
  const [shown, setShown] = useState(0);
  const [busy, start] = useTransition();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const playing = fight !== null && shown < fight.frames.length;
  const revealed = fight && !playing; // resultado só aparece depois da animação

  useEffect(() => {
    if (!fight) return;
    timer.current = setInterval(() => setShown((n) => n + 1), FRAME_MS);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [fight]);
  useEffect(() => {
    if (fight && shown >= fight.frames.length && timer.current) clearInterval(timer.current);
  }, [fight, shown]);

  async function refresh() {
    const r = await pveStateAction();
    if (r.ok) setS(JSON.parse(JSON.stringify(r.data)));
  }
  const run = (fn: () => Promise<void>) => start(async () => { setMsg(null); try { await fn(); } catch { setMsg("Erro inesperado."); } });

  const onStart = () => run(async () => {
    const r = await pveStartAction(kind, picked, { debug, startAt });
    if (!r.ok) return setMsg(r.error);
    setPicked([]); setFight(null); await refresh();
  });
  const onFight = () => run(async () => {
    if (!s.run) return;
    const r = await pveFightAction(s.run.id);
    if (!r.ok) return setMsg(r.error);
    setShown(0); setFight(r.data);
  });
  const onNext = () => run(async () => { setFight(null); await refresh(); });
  const onQuit = () => run(async () => {
    if (!s.run || !confirm("Desistir agora? Uma parte do banco fica como taxa.")) return;
    const r = await pveQuitAction(s.run.id);
    if (!r.ok) return setMsg(r.error);
    setMsg(`Encerrado: +${r.data.granted} moedas${r.data.capped ? " (limite diário atingido)" : ""}${r.data.expTier ? ` e Item de EXP ${r.data.expTier}` : ""}.`);
    setFight(null); await refresh();
  });

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4 text-sm">
        <span className="font-black text-amber-300">🪙 {s.coins} moedas PvE</span>
        <span className="text-slate-400">Ganhas hoje: {s.earnedToday}/{s.dailyCap}</span>
        <span className="text-slate-400">Participações hoje: {s.runsToday}/{s.dailyRuns}</span>
        <span className="text-slate-400">Equipes da Liga Semanal (7 dias): {s.replicaPool}</span>
        <button className="ml-auto rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:bg-slate-800" disabled={busy}
          onClick={() => run(async () => { await pveResetTodayAction(); await refresh(); })}>Liberar nova participação (teste)</button>
      </section>
      {msg && <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">{msg}</p>}

      {!s.run && (
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex gap-2">
            {(["RESISTENCIA", "DOPPELGANGER"] as const).map((k) => (
              <button key={k} onClick={() => setKind(k)}
                className={`rounded-lg px-3 py-2 text-sm font-bold ${kind === k ? "bg-amber-400 text-black" : "bg-slate-800 text-slate-300"}`}>
                {k === "RESISTENCIA" ? "Resistência" : "Doppelgänger"}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-400">
            {kind === "RESISTENCIA" ? "Sobreviva a batalhas seguidas. A cada 3 vitórias a equipe perde 2% de atributos e o adversário sobe de nível." : "Igual à Resistência, mas a cada 5 batalhas surge a réplica de uma equipe escalada por outro jogador na Liga Semanal (sem equipe na sua faixa de poder, entra um bot reforçado)."}
          </p>
          <p className="text-xs font-bold text-slate-300">Escolha de 1 a 6 mascotes ({picked.length}/6) — a equipe fica travada até o fim.</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {s.mascots.map((m) => {
              const on = picked.includes(m.id);
              return (
                <button key={m.id} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== m.id) : p.length < 6 ? [...p, m.id] : p))}
                  className={`rounded-xl border p-2 text-center text-[11px] ${on ? "border-amber-400 bg-amber-400/10" : "border-slate-800 bg-black/30"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={sprite(m.pokemonId)} alt="" className="mx-auto h-12 w-12 object-contain" />
                  <div className="truncate font-bold text-white">{m.name}</div>
                  <div className="text-slate-400">Nv {m.level}</div>
                </button>
              );
            })}
          </div>
          <label className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={debug} onChange={(e) => setDebug(e.target.checked)} />
            Modo debug (sem limite diário, sem SUS e sem moedas; mostra os números de cada luta)
            {debug && (
              <span className="flex items-center gap-1">
                começar na vitória
                <input type="number" min={0} max={59} value={startAt} onChange={(e) => setStartAt(Number(e.target.value))} className="w-16 rounded border border-slate-700 bg-black/40 px-1 py-0.5" />
                <span className="text-slate-500">(ex.: 4 → a próxima é Doppelgänger)</span>
              </span>
            )}
          </label>
          <button disabled={busy || picked.length === 0} onClick={onStart}
            className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-black text-black disabled:opacity-40">Iniciar desafio</button>
        </section>
      )}

      {s.run && (
        <section className="space-y-4 rounded-2xl border border-amber-400/30 bg-slate-950/70 p-4">
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <span className="font-black text-white">{s.run.kind === "RESISTENCIA" ? "Resistência" : "Doppelgänger"}</span>
            {s.run.debug && <span className="rounded bg-sky-500/20 px-2 py-0.5 text-xs font-bold text-sky-200">DEBUG</span>}
            <span className="text-slate-300">Vitórias: {s.run.battles}/{s.maxBattles}</span>
            <span className="text-amber-300">Banco: {s.run.bank} 🪙</span>
            <span className="text-rose-300">Debuff atual: −{Math.round(s.nextDebuffPct * 100)}%</span>
            {s.nextIsDoppel && !fight && <span className="rounded bg-fuchsia-500/20 px-2 py-0.5 text-xs font-bold text-fuchsia-200">Próxima: Doppelgänger</span>}
          </div>

          {fight && (
            <div className="space-y-2 rounded-xl border border-slate-800 bg-black/30 p-3">
              <p className="text-xs font-bold text-slate-300">Batalha {fight.number} vs {fight.botName}</p>
              <div className="flex flex-wrap gap-1">
                {fight.mine.map((m, i) => (<Unit key={i} m={m} />))}
                <span className="self-center px-2 text-slate-500">vs</span>
                {fight.theirs.map((m, i) => (<Unit key={i} m={m} />))}
              </div>
              {fight.debug && (
                <p className="rounded bg-sky-500/10 p-2 text-[11px] text-sky-200">
                  debug · debuff −{Math.round(fight.debug.debuffPct * 100)}% · inimigo +{fight.debug.enemyExtraLevels} níveis · origem: {fight.debug.source} · seus níveis [{fight.debug.myLevels.join(", ")}] vs [{fight.debug.enemyLevels.join(", ")}]
                </p>
              )}
              <ul className="max-h-48 space-y-0.5 overflow-y-auto text-xs">
                {fight.frames.slice(0, shown).map((f, i) => (
                  <li key={i} className={f.mine ? "text-emerald-300" : "text-rose-300"}>
                    T{f.t}: {f.actor} {f.a === "DEFEND" ? "defendeu" : f.a === "HEAL" ? `curou ${f.target}` : `atacou ${f.target} (−${f.dmg})`}{f.adv ? " ⚡" : ""}
                  </li>
                ))}
              </ul>
              {playing && <button className="text-xs text-slate-400 underline" onClick={() => setShown(fight.frames.length)}>Pular animação</button>}
              {revealed && (
                <div className={`rounded-lg p-3 text-sm font-black ${fight.won ? "bg-emerald-500/15 text-emerald-200" : "bg-rose-500/15 text-rose-200"}`}>
                  {fight.won ? `Vitória! +${fight.coins} 🪙 no banco` : "Derrota — a equipe foi para o SUS."}
                  {fight.ended && (
                    <p className="mt-1 text-xs font-normal">
                      Encerrado: banco {fight.ended.kept + fight.ended.lost} → +{fight.ended.granted} moedas (perdeu {fight.ended.lost}){fight.ended.capped ? " · limite diário atingido" : ""}{fight.ended.expTier ? ` · Item de EXP ${fight.ended.expTier}` : ""}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2">
            {!fight && <button disabled={busy} onClick={onFight} className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-black text-black disabled:opacity-40">Lutar</button>}
            {revealed && <button disabled={busy} onClick={onNext} className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-black text-black">Continuar</button>}
            {!fight && <button disabled={busy} onClick={onQuit} className="rounded-xl border border-slate-600 px-4 py-2 text-sm font-bold text-slate-200">Desistir e resgatar</button>}
          </div>
        </section>
      )}

      <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
        <h2 className="text-lg font-black text-white">Loja PvE</h2>
        {s.run && <p className="text-xs text-slate-500">A loja só abre depois que o desafio termina.</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {s.expItems.map((i) => (
            <div key={i.tier} className="flex items-center gap-2 rounded-xl border border-slate-800 bg-black/30 p-3 text-sm">
              <div className="flex-1">
                <p className="font-bold text-white">{i.name}</p>
                <p className="text-xs text-slate-400">{Math.round(i.pct * 100)}% do EXP do próximo nível · você tem {i.qty}</p>
              </div>
              <button disabled={busy || !!s.run} onClick={() => run(async () => { const r = await pveBuyExpAction(i.tier); if (!r.ok) setMsg(r.error); await refresh(); })}
                className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-black text-black disabled:opacity-40">{i.cost} 🪙</button>
            </div>
          ))}
          {boxes.map((b) => (
            <div key={b.id} className="flex items-center gap-2 rounded-xl border border-slate-800 bg-black/30 p-3 text-sm">
              <div className="flex-1"><p className="font-bold text-white">{b.name}</p><p className="text-xs text-slate-400">Mesmas tabelas das caixas de Johto</p></div>
              <button disabled={busy || !!s.run} onClick={() => run(async () => {
                const r = await pveBuyBoxAction(b.id);
                setMsg(r.ok ? `Caixa aberta: ${r.data.map((x) => `${x.quantity}× ${x.label}`).join(", ") || "vazia"}` : r.error);
                await refresh();
              })} className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-black text-black disabled:opacity-40">{b.cost} 🪙</button>
            </div>
          ))}
        </div>
        {s.expItems.some((i) => i.qty > 0) && (
          <details className="text-xs text-slate-300">
            <summary className="cursor-pointer font-bold">Usar item de EXP em um mascote</summary>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {s.mascots.slice(0, 24).map((m) => (
                <div key={m.id} className="rounded-lg border border-slate-800 p-2 text-center">
                  <div className="truncate font-bold text-white">{m.name}</div>
                  <div className="mt-1 flex justify-center gap-1">
                    {s.expItems.filter((i) => i.qty > 0).map((i) => (
                      <button key={i.tier} disabled={busy} onClick={() => run(async () => {
                        const r = await pveUseExpAction(i.tier, m.id);
                        setMsg(r.ok ? `+${r.data} EXP em ${m.name}.` : r.error); await refresh();
                      })} className="rounded bg-slate-700 px-1.5 py-0.5">I{i.tier}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </details>
        )}
      </section>
    </div>
  );
}

function Unit({ m }: { m: { pokemonId: number; name: string } }) {
  return (
    <div className="w-16 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={sprite(m.pokemonId)} alt={m.name} className="mx-auto h-10 w-10 object-contain" />
      <div className="truncate text-[10px] text-slate-300" title={m.name}>{m.name}</div>
    </div>
  );
}
