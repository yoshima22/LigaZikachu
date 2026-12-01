"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Card, CardTitle } from "@/components/ui/card";
import {
  SANTA_EXPIRE_MIN, SANTA_LATE_AFTER_MIN, SANTA_PRIZES,
  applySantaOverrides, rollSantaPrize, sanitizeSantaOverrides, santaPhaseTotal, santaSlotPhase, type SantaOverrides, type SantaPrize,
} from "@/lib/papai-noel-prizes";
import type { SantaSetting } from "@/lib/papai-noel";
import { SANTA_RARITY, SantaFlyer, SantaReveal, type SantaRevealData } from "../../_components/papai-noel-visual";
import { getSantaDebugAction, addSantaSlotAction, saveSantaSettingAction, type SantaDebugData } from "../santa-actions";

type Draft = Record<string, { amount: number; normal: number; late: number }>;
const toDraft = (ov: SantaOverrides): Draft => Object.fromEntries(SANTA_PRIZES.map((p) => [p.id, { amount: ov[p.id]?.amount ?? p.amount, normal: ov[p.id]?.normal ?? p.chance.normal, late: ov[p.id]?.late ?? p.chance.late }]));
const fmtPct = (x: number) => `${Math.round(x * 100) / 100}%`;
/** Chance real (%) do prêmio na fase: o sorteio normaliza a coluna, então mostramos a fatia dela. */
const real = (p: SantaPrize, list: SantaPrize[], late: boolean) => { const t = santaPhaseTotal(list, late); return t ? ((late ? p.chance.late : p.chance.normal) / t) * 100 : 0; };
const pct = (x: number) => (x === 0 ? "—" : x >= 1 ? `${x.toFixed(x % 1 ? 1 : 0)}%` : `${x.toFixed(1)}%`);
const until = (iso: string, now: number) => {
  const sec = Math.round((new Date(iso).getTime() - now) / 1000), a = Math.abs(sec);
  const t = `${Math.floor(a / 3600)}h ${String(Math.floor((a % 3600) / 60)).padStart(2, "0")}min ${String(a % 60).padStart(2, "0")}s`;
  return sec >= 0 ? `em ${t}` : `há ${t}`;
};
const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const toReveal = (p: SantaPrize, missed: boolean): SantaRevealData => ({ label: p.label, emoji: p.emoji, rarity: p.rarity, missed, bonus: !!p.bonus, nextAt: new Date(Date.now() + 5 * 3_600_000).toISOString() });

export function SantaPanel({ initial, windowLabel }: { initial: SantaSetting; windowLabel: string }) {
  const [s, setS] = useState(initial);
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial.prizes));
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [late, setLate] = useState(false);
  const [flying, setFlying] = useState(false);
  const [reveal, setReveal] = useState<SantaRevealData | null>(null);
  const [sim, setSim] = useState<{ n: number; late: boolean; counts: Record<string, number> } | null>(null);
  const [live, setLive] = useState<SantaDebugData | null>(null);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [slotInput, setSlotInput] = useState("");
  const addSlot = (d: Date) => start(async () => {
    const r = await addSantaSlotAction(d.toISOString());
    if (!r.ok) return void toast.error(r.error);
    setS((x) => ({ ...x, extraSlots: r.extraSlots }));
    toast.success("Passagem agendada (vale em até 30 s).");
    setTimeout(() => void refresh(), 1500);
    // o trenó do próprio admin também reconfere (o cache do servidor leva até 30 s)
    for (const ms of [2000, 32000]) setTimeout(() => window.dispatchEvent(new Event("santa-recheck")), ms);
  });

  const refresh = async () => {
    setLoading(true);
    const r = await getSantaDebugAction().catch(() => null);
    setLoading(false);
    if (r?.ok) setLive(r.data); else toast.error(r && !r.ok ? r.error : "Erro ao carregar.");
  };
  useEffect(() => { void refresh(); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const save = (next: SantaSetting) => {
    const prev = s;
    setS(next);
    start(async () => {
      const r = await saveSantaSettingAction(next);
      if (!r.ok) { setS(prev); toast.error(r.error ?? "Erro ao salvar."); } else toast.success("Papai Noel atualizado (vale em até 30 s).");
    });
  };

  const overrides = sanitizeSantaOverrides(draft);
  const list = applySantaOverrides(overrides);
  const dirty = JSON.stringify(overrides) !== JSON.stringify(s.prizes);
  const setField = (id: string, f: "amount" | "normal" | "late", v: string) => setDraft((d) => ({ ...d, [id]: { ...d[id], [f]: v === "" ? 0 : Number(v) } }));
  const resetDraft = () => setDraft(toDraft({}));
  /** Reescala a coluna para somar exatamente 100%. */
  const normalize = (col: "normal" | "late") => setDraft((d) => {
    const t = Object.values(d).reduce((x, v) => x + v[col], 0);
    return t ? Object.fromEntries(Object.entries(d).map(([id, v]) => [id, { ...v, [col]: Math.round((v[col] / t) * 10000) / 100 }])) : d;
  });

  const simulate = (n: number) => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < n; i++) { const p = rollSantaPrize({ late, prizes: list }); counts[p.id] = (counts[p.id] ?? 0) + 1; }
    setSim({ n, late, counts });
  };

  return (
    <Card>
      <CardTitle>🎅 Papai Noel (evento de Natal)</CardTitle>
      <p className="mt-1 text-sm text-slate-400">
        Janela: {windowLabel}. O Papai Noel passa no <b>mesmo horário para todos os jogadores</b>, a cada 4–6 h (intervalo sorteado e igual para todo mundo). Quem pega nos primeiros {SANTA_LATE_AFTER_MIN} min tem as melhores chances (inclui presentes especiais); nos {SANTA_EXPIRE_MIN - SANTA_LATE_AFTER_MIN} min seguintes (atrasado) tem chances menores. Depois ele some e não acumula.
      </p>
      <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-400">⏰ Passagem agora</p>
            {live?.current ? (
              <p className="font-bold">{live.current.phase === "normal" ? <span className="text-emerald-400">● aberta (chance total)</span> : <span className="text-amber-300">● atrasado (chances menores)</span>} <span className="font-normal text-slate-300">· começou {until(live.current.start, now)} · {live.current.claimed} já pegaram</span></p>
            ) : <p className="text-slate-300">{loading ? "Carregando…" : "Nenhuma passagem aberta."}</p>}
          </div>
          <div>
            <p className="text-xs text-slate-400">🌍 Próxima passagem (todos os jogadores)</p>
            <p className="font-bold">{live?.upcoming[0] ? <>{fmt(live.upcoming[0])} <span className="font-normal text-slate-300">({until(live.upcoming[0], now)})</span></> : "—"}</p>
          </div>
        </div>
        {live && live.upcoming.length > 1 && (
          <p className="mt-2 text-xs text-slate-400">Depois: {live.upcoming.slice(1, 6).map((d) => fmt(d).slice(0, 17)).join(" · ")}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-xs">
          <button type="button" disabled={pending} onClick={() => addSlot(new Date())} className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-500 disabled:opacity-50">🎅 Fazer passar agora (para todos)</button>
          <input type="datetime-local" value={slotInput} onChange={(e) => setSlotInput(e.target.value)} className="rounded border border-white/15 bg-black/30 px-2 py-1" />
          <button type="button" disabled={pending || !slotInput} onClick={() => { const d = new Date(slotInput); if (!Number.isNaN(+d)) { addSlot(d); setSlotInput(""); } }} className="rounded-lg border border-white/15 px-3 py-1.5 hover:bg-white/10 disabled:opacity-40">Agendar passagem extra</button>
        </div>
        {s.extraSlots.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <span className="text-slate-400">Passagens extras:</span>
            {s.extraSlots.map((iso) => (
              <span key={iso} className="inline-flex items-center gap-1 rounded-full border border-yellow-300/30 bg-yellow-300/10 px-2 py-0.5 text-yellow-100">{fmt(iso).slice(0, 17)}<button type="button" aria-label="Remover passagem extra" onClick={() => save({ ...s, extraSlots: s.extraSlots.filter((x) => x !== iso) })} className="hover:text-white">✕</button></span>
            ))}
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-col gap-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={s.enabled} disabled={pending} onChange={(e) => save({ ...s, enabled: e.target.checked })} /> Evento ligado</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={s.ignoreWindow} disabled={pending} onChange={(e) => save({ ...s, ignoreWindow: e.target.checked })} /> Ignorar janela de datas (teste — desligue depois)</label>
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-slate-100">🎛 Chances e quantidades</h4>
          <div className="flex gap-2">
            <button type="button" onClick={resetDraft} className="rounded-lg border border-white/15 px-3 py-1 text-xs hover:bg-white/10">Restaurar padrão</button>
            <button type="button" disabled={!dirty || pending} onClick={() => save({ ...s, prizes: overrides })} className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40">{dirty ? "Salvar alterações" : "Salvo"}</button>
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Digite a chance em % de cada prêmio, separada para quem pega <b>na hora</b> (0–{SANTA_LATE_AFTER_MIN} min) e <b>atrasado</b> ({SANTA_LATE_AFTER_MIN}–{SANTA_EXPIRE_MIN} min). Cada jogador sempre recebe 1 prêmio; cada coluna deve somar 100%. Se não somar, as chances são ajustadas proporcionalmente (o "chance real" mostra o resultado). 0% = não sai. Vale em até 30 s.
        </p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead className="text-slate-400">
              <tr><th className="py-1">Prêmio</th><th className="text-right">Qtd</th><th className="text-right">Na hora %</th><th className="text-right">Atrasado %</th>{sim && <th className="text-right">Sim. ({sim.late ? "atras." : "hora"})</th>}<th /></tr>
            </thead>
            <tbody>
              {list.map((p, i) => {
                const r = SANTA_RARITY[p.rarity], d = draft[p.id];
                const simPct = sim ? (sim.counts[p.id] ?? 0) / sim.n * 100 : null;
                return (
                  <tr key={p.id} className={`border-t border-white/5 ${p.bonus && !list[i - 1]?.bonus ? "border-t-2 border-t-yellow-300/30" : ""}`}>
                    <td className="py-1.5">{p.emoji} {p.label} <span className="ml-1 rounded px-1 text-[10px] font-bold text-black" style={{ background: r.color }}>{r.name}</span>{p.bonus && <span className="ml-1 text-[10px] text-yellow-200">especial</span>}</td>
                    <td className="text-right"><input type="number" min={1} step={1} value={d.amount} onChange={(e) => setField(p.id, "amount", e.target.value)} className="w-16 rounded border border-white/15 bg-black/30 px-1.5 py-0.5 text-right" /></td>
                    {(["normal", "late"] as const).map((col) => (
                      <td key={col} className="text-right">
                        <input type="number" min={0} max={100} step={0.5} value={d[col]} onChange={(e) => setField(p.id, col, e.target.value)} className="w-16 rounded border border-white/15 bg-black/30 px-1.5 py-0.5 text-right" />
                        <div className="mx-0 ml-auto mt-0.5 h-1 w-16 overflow-hidden rounded bg-white/10"><div className="h-full rounded" style={{ width: `${Math.min(100, real(p, list, col === "late"))}%`, background: r.color }} /></div>
                        {Math.abs(real(p, list, col === "late") - p.chance[col]) > 0.05 && <span className="text-[10px] text-slate-400">real {pct(real(p, list, col === "late"))}</span>}
                      </td>
                    ))}
                    {sim && <td className="text-right tabular-nums text-sky-300">{simPct ? pct(simPct) : "—"}</td>}
                    <td className="text-right"><button type="button" title="Ver a revelação" onClick={() => setReveal(toReveal(p, late))} className="px-1 hover:text-yellow-300">👁</button></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-white/15 font-bold">
                <td className="py-1.5">Total</td><td />
                {(["normal", "late"] as const).map((col) => {
                  const t = santaPhaseTotal(list, col === "late"), ok = Math.abs(t - 100) < 0.01;
                  return (
                    <td key={col} className="text-right">
                      <span className={ok ? "text-emerald-400" : "text-amber-300"}>{fmtPct(t)}</span>
                      {!ok && <button type="button" onClick={() => normalize(col)} className="ml-1 rounded border border-white/15 px-1 text-[10px] font-normal hover:bg-white/10">ajustar p/ 100%</button>}
                    </td>
                  );
                })}
                {sim && <td />}<td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <button type="button" onClick={() => setOpen((v) => !v)} className="mt-4 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm font-semibold text-slate-200 hover:bg-white/10">
        {open ? "▾" : "▸"} 🐞 Debug visual
      </button>

      {open && (
        <div className="mt-3 space-y-5 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
          {/* 1. Preview */}
          <section>
            <h4 className="font-bold text-slate-100">1. Pré-visualização (nada é entregue)</h4>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => setFlying(true)} disabled={flying} className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-500 disabled:opacity-50">▶ Papai Noel passando</button>
              <label className="flex items-center gap-2"><input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} /> Simular passagem atrasada (15–25 min)</label>
            </div>
            <p className="mt-1 text-xs text-slate-400">Clique no trenó para sortear de verdade (com as tabelas editadas) e ver a revelação. Ou use o 👁 de qualquer prêmio na tabela acima.</p>
          </section>

          {/* 2. Simulador */}
          <section>
            <h4 className="font-bold text-slate-100">2. Simulador de sorteios ({late ? "atrasado" : "normal"})</h4>
            <div className="mt-2 flex flex-wrap gap-2">
              {[100, 1000, 10000].map((n) => <button key={n} type="button" onClick={() => simulate(n)} className="rounded-lg border border-white/15 px-3 py-1 hover:bg-white/10">Sortear {n.toLocaleString("pt-BR")}×</button>)}
              {sim && <button type="button" onClick={() => setSim(null)} className="rounded-lg px-3 py-1 text-slate-400 hover:text-white">limpar</button>}
            </div>
            {sim && (
              <div className="mt-3 space-y-1">
                {list.filter((p) => sim.counts[p.id]).sort((a, b) => sim.counts[b.id] - sim.counts[a.id]).map((p) => (
                  <div key={p.id} className="flex items-center gap-2 text-xs">
                    <span className="w-44 shrink-0 truncate">{p.emoji} {p.label}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded bg-white/10"><div className="h-full rounded" style={{ width: `${Math.max(1, (sim.counts[p.id] / sim.n) * 100 * 2)}%`, background: SANTA_RARITY[p.rarity].color }} /></div>
                    <span className="w-20 shrink-0 text-right tabular-nums">{sim.counts[p.id]} ({pct(sim.counts[p.id] / sim.n)})</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. Ao vivo */}
          <section>
            <h4 className="font-bold text-slate-100">3. Estado real (produção)</h4>
            <button type="button" onClick={refresh} disabled={loading} className="mt-2 rounded-lg border border-white/15 px-3 py-1 hover:bg-white/10 disabled:opacity-50">{loading ? "Carregando…" : live ? "Atualizar" : "Carregar"}</button>
            {live && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-white/10 p-2">
                  <p className="text-xs text-slate-400">Evento agora</p>
                  <p className={`font-bold ${live.active ? "text-emerald-400" : "text-rose-400"}`}>{live.active ? "● Ativo (passando)" : "○ Inativo"}</p>
                </div>
                <div className="rounded-lg border border-white/10 p-2">
                  <p className="text-xs text-slate-400">Resgates (todos os jogadores)</p>
                  <p className="font-bold">{live.stats.claims} resgates · {live.stats.players} jogadores</p>
                  {live.bonusCanes !== null && <p className="text-xs text-slate-300">🍬 Bengalas dadas pelo Papai Noel (edição ativa): <b>{live.bonusCanes}</b></p>}
                </div>
                <div className="rounded-lg border border-white/10 p-2 sm:col-span-2">
                  <p className="text-xs text-slate-400">Seu cooldown</p>
                  {live.me ? (
                    <p>Último: {fmt(live.me.lastClaimAt)} ({live.me.lastPrize ?? "—"}) · Próximo: <b>{fmt(live.me.nextAvailableAt)}</b> {new Date(live.me.nextAvailableAt) <= new Date() ? <span className="text-emerald-400">— disponível</span> : null} · {live.me.totalClaims} resgates</p>
                  ) : <p>Você ainda não pegou nenhum presente (o primeiro está disponível).</p>}
                </div>
                {Object.keys(live.stats.byPrize).length > 0 && (
                  <div className="rounded-lg border border-white/10 p-2 sm:col-span-2">
                    <p className="text-xs text-slate-400">Último prêmio de cada jogador</p>
                    <p className="text-xs">{Object.entries(live.stats.byPrize).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${SANTA_PRIZES.find((p) => p.id === id)?.label ?? id}: ${n}`).join(" · ")}</p>
                  </div>
                )}
                {live.missingItems.length > 0 && (
                  <div className="rounded-lg border border-amber-400/40 bg-amber-400/10 p-2 text-amber-200 sm:col-span-2">
                    ⚠ Itens da tabela especial sem cadastro na loja (não saem no sorteio): {live.missingItems.join(", ")}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Portal: o Card pode ter transform/overflow que prende e corta elementos fixed. */}
      {(flying || reveal) && createPortal(
        <>
          {flying && (
            <SantaFlyer
              late={late}
              busy={false}
              onEnd={() => setFlying(false)}
              onGrab={() => { setFlying(false); const p = rollSantaPrize({ late, prizes: list }); setReveal(toReveal(p, late)); }}
            />
          )}
          {reveal && <SantaReveal data={reveal} onClose={() => setReveal(null)} />}
        </>,
        document.body,
      )}
    </Card>
  );
}
