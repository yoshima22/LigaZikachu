"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Card, CardTitle } from "@/components/ui/card";
import {
  ALL_SANTA_PRIZES, SANTA_EXPIRE_MIN, SANTA_LATE_AFTER_MIN, SANTA_LATE_BONUS_CHANCE, SANTA_LATE_PRIZES, SANTA_PRIZES,
  rollSantaPrize, santaSlotPhase, type SantaPrize,
} from "@/lib/papai-noel-prizes";
import type { SantaSetting } from "@/lib/papai-noel";
import { SANTA_RARITY, SantaFlyer, SantaReveal, type SantaRevealData } from "../../_components/papai-noel-visual";
import { getSantaDebugAction, saveSantaSettingAction, type SantaDebugData } from "../santa-actions";

const sum = (p: SantaPrize[]) => p.reduce((s, x) => s + x.weight, 0);
const BASE_TOTAL = sum(SANTA_PRIZES), LATE_TOTAL = sum(SANTA_LATE_PRIZES);
/** Chance de cada prêmio para quem viu o Papai Noel (normal) e para quem perdeu o horário (atrasado). */
const chances = (p: SantaPrize) => p.bonus
  ? { normal: 0, late: (p.weight / LATE_TOTAL) * SANTA_LATE_BONUS_CHANCE }
  : { normal: p.weight / BASE_TOTAL, late: (p.weight / BASE_TOTAL) * (1 - SANTA_LATE_BONUS_CHANCE) };
const pct = (x: number) => (x === 0 ? "—" : x >= 0.1 ? `${(x * 100).toFixed(0)}%` : `${(x * 100).toFixed(1)}%`);
const until = (iso: string, now: number) => {
  const sec = Math.round((new Date(iso).getTime() - now) / 1000), a = Math.abs(sec);
  const t = `${Math.floor(a / 3600)}h ${String(Math.floor((a % 3600) / 60)).padStart(2, "0")}min ${String(a % 60).padStart(2, "0")}s`;
  return sec >= 0 ? `em ${t}` : `há ${t}`;
};
const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const toReveal = (p: SantaPrize, missed: boolean): SantaRevealData => ({ label: p.label, emoji: p.emoji, rarity: p.rarity, missed, bonus: !!p.bonus, nextAt: new Date(Date.now() + 5 * 3_600_000).toISOString() });

export function SantaPanel({ initial, windowLabel }: { initial: SantaSetting; windowLabel: string }) {
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [late, setLate] = useState(false);
  const [flying, setFlying] = useState(false);
  const [reveal, setReveal] = useState<SantaRevealData | null>(null);
  const [sim, setSim] = useState<{ n: number; late: boolean; counts: Record<string, number> } | null>(null);
  const [live, setLive] = useState<SantaDebugData | null>(null);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());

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

  const simulate = (n: number) => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < n; i++) { const p = rollSantaPrize({ late }); counts[p.id] = (counts[p.id] ?? 0) + 1; }
    setSim({ n, late, counts });
  };

  return (
    <Card>
      <CardTitle>🎅 Papai Noel (evento de Natal)</CardTitle>
      <p className="mt-1 text-sm text-slate-400">
        Janela: {windowLabel}. Passagem a cada 4–6 h por jogador: fica {SANTA_LATE_AFTER_MIN} min com as chances normais e mais {SANTA_EXPIRE_MIN - SANTA_LATE_AFTER_MIN} min como atrasado ({Math.round(SANTA_LATE_BONUS_CHANCE * 100)}% de chance de presente especial). Depois some e não acumula.
      </p>
      <div className="mt-3 grid gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs text-slate-400">⏰ Seu próximo horário do Papai Noel</p>
          {live?.me ? (() => {
            const at = new Date(live.me.nextAvailableAt), ph = santaSlotPhase(at, new Date(now));
            const tag = ph === "waiting" ? <span className="text-sky-300">aguardando</span> : ph === "normal" ? <span className="text-emerald-400">● aparecendo agora (normal)</span> : ph === "late" ? <span className="text-amber-300">● atrasado (especial)</span> : <span className="text-rose-400">expirou (reagenda no próximo acesso)</span>;
            return <p className="font-bold">{fmt(live.me.nextAvailableAt)} <span className="font-normal text-slate-300">({until(live.me.nextAvailableAt, now)})</span> · {tag}</p>;
          })() : <p className="text-slate-300">{loading ? "Carregando…" : "Sem registro: aparece assim que você abrir qualquer página logada."}</p>}
        </div>
        <div>
          <p className="text-xs text-slate-400">🌍 Próxima passagem entre todos os jogadores</p>
          <p className="font-bold">{live?.nextGlobalAt ? <>{fmt(live.nextGlobalAt)} <span className="font-normal text-slate-300">({until(live.nextGlobalAt, now)})</span></> : "—"}{live ? <span className="ml-2 font-normal text-slate-300">· {live.openNow} com passagem aberta agora</span> : null}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={s.enabled} disabled={pending} onChange={(e) => save({ ...s, enabled: e.target.checked })} /> Evento ligado</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={s.ignoreWindow} disabled={pending} onChange={(e) => save({ ...s, ignoreWindow: e.target.checked })} /> Ignorar janela de datas (teste — desligue depois)</label>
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
            <p className="mt-1 text-xs text-slate-400">Clique no trenó para sortear de verdade (com a tabela escolhida) e ver a revelação. Ou clique em qualquer prêmio da tabela abaixo.</p>
          </section>

          {/* 2. Tabela */}
          <section>
            <h4 className="font-bold text-slate-100">2. Tabela de prêmios (clique para ver a revelação)</h4>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="text-slate-400"><tr><th className="py-1">Prêmio</th><th>Raridade</th><th className="text-right">Normal (0–15 min)</th><th className="text-right">Atrasado (15–25 min)</th>{sim && <th className="text-right">Simulado ({sim.n})</th>}</tr></thead>
                <tbody>
                  {ALL_SANTA_PRIZES.map((p) => {
                    const c = chances(p), r = SANTA_RARITY[p.rarity];
                    const simPct = sim ? (sim.counts[p.id] ?? 0) / sim.n : null;
                    return (
                      <tr key={p.id} onClick={() => setReveal(toReveal(p, p.bonus === true))} className="cursor-pointer border-t border-white/5 hover:bg-white/5">
                        <td className="py-1.5">{p.emoji} {p.label}{p.bonus && <span className="ml-1 rounded bg-yellow-300/20 px-1 text-[10px] text-yellow-200">especial</span>}</td>
                        <td><span className="rounded px-1.5 py-0.5 text-[10px] font-bold text-black" style={{ background: r.color }}>{r.name}</span></td>
                        <td className="text-right tabular-nums">{pct(c.normal)}</td>
                        <td className="text-right tabular-nums">{pct(c.late)}</td>
                        {sim && <td className="text-right tabular-nums text-sky-300">{simPct === null || simPct === 0 ? "—" : pct(simPct)}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* 3. Simulador */}
          <section>
            <h4 className="font-bold text-slate-100">3. Simulador de sorteios ({late ? "atrasado" : "normal"})</h4>
            <div className="mt-2 flex flex-wrap gap-2">
              {[100, 1000, 10000].map((n) => <button key={n} type="button" onClick={() => simulate(n)} className="rounded-lg border border-white/15 px-3 py-1 hover:bg-white/10">Sortear {n.toLocaleString("pt-BR")}×</button>)}
              {sim && <button type="button" onClick={() => setSim(null)} className="rounded-lg px-3 py-1 text-slate-400 hover:text-white">limpar</button>}
            </div>
            {sim && (
              <div className="mt-3 space-y-1">
                {ALL_SANTA_PRIZES.filter((p) => sim.counts[p.id]).sort((a, b) => sim.counts[b.id] - sim.counts[a.id]).map((p) => (
                  <div key={p.id} className="flex items-center gap-2 text-xs">
                    <span className="w-44 shrink-0 truncate">{p.emoji} {p.label}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded bg-white/10"><div className="h-full rounded" style={{ width: `${Math.max(1, (sim.counts[p.id] / sim.n) * 100 * 2)}%`, background: SANTA_RARITY[p.rarity].color }} /></div>
                    <span className="w-20 shrink-0 text-right tabular-nums">{sim.counts[p.id]} ({pct(sim.counts[p.id] / sim.n)})</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 4. Ao vivo */}
          <section>
            <h4 className="font-bold text-slate-100">4. Estado real (produção)</h4>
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
                    <p className="text-xs">{Object.entries(live.stats.byPrize).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${ALL_SANTA_PRIZES.find((p) => p.id === id)?.label ?? id}: ${n}`).join(" · ")}</p>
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

      {flying && (
        <SantaFlyer
          busy={false}
          onEnd={() => setFlying(false)}
          onGrab={() => { setFlying(false); setReveal(toReveal(rollSantaPrize({ late }), late)); }}
        />
      )}
      {reveal && <SantaReveal data={reveal} onClose={() => setReveal(null)} />}
    </Card>
  );
}
