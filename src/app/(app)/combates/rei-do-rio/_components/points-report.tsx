"use client";

import { fmtPts } from "@/lib/rei-do-rio/config";

type Line = { id: string; name: string; role: string; slot: number; survived: boolean; kos: number; assists: number; points: Record<string, number>; total: number };
export type PointsReport = { A: Line[]; B: Line[]; decided: { A: number; B: number } | null };

const COLS = [["ko", "KOs"], ["damage", "Dano"], ["support", "Suporte"], ["resilience", "Resist."]] as const;
const sum = (ls: Line[], k: string) => ls.reduce((a, l) => a + (l.points[k] ?? 0), 0);
const combat = (l: Line) => COLS.reduce((a, [k]) => a + (l.points[k] ?? 0), 0);

function Side({ name, lines, winner }: { name: string; lines: Line[]; winner: boolean }) {
  const rows = [...lines].sort((a, b) => a.slot - b.slot);
  const combatTotal = rows.reduce((a, l) => a + combat(l), 0);
  return (
    <section className={`min-w-0 rounded-xl border p-3 ${winner ? "border-amber-300/50 bg-amber-300/5" : "border-white/10 bg-white/5"}`}>
      <h3 className="flex flex-wrap items-center justify-between gap-2 text-sm font-black text-white"><span className="truncate">{winner ? "👑 " : ""}{name}</span><span className="text-amber-200">{fmtPts(combatTotal)} pts de combate</span></h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[420px] text-xs">
          <thead><tr className="text-left text-slate-400"><th className="py-1 pr-2 font-semibold">Mascote</th>{COLS.map(([, l]) => <th key={l} className="px-1 text-right font-semibold">{l}</th>)}<th className="pl-1 text-right font-semibold">Total</th></tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id} className="border-t border-white/5 text-slate-200">
                <td className="py-1 pr-2"><span className={l.survived ? "" : "opacity-60"}>{l.slot}. {l.name}{l.survived ? "" : " 💀"}</span><span className="block text-[10px] text-slate-500">{l.role}</span></td>
                {COLS.map(([k]) => <td key={k} className="px-1 text-right tabular-nums">{fmtPts(l.points[k] ?? 0)}</td>)}
                <td className="pl-1 text-right font-bold tabular-nums text-white">{fmtPts(combat(l))}</td>
              </tr>
            ))}
            <tr className="border-t border-white/20 font-bold text-white"><td className="py-1">Equipe</td>{COLS.map(([k]) => <td key={k} className="px-1 text-right tabular-nums">{fmtPts(sum(rows, k))}</td>)}<td className="pl-1 text-right tabular-nums text-amber-200">{fmtPts(combatTotal)}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
        Bônus pós-combate (não entram na decisão do vencedor): Vitória <b className="text-slate-200">+{fmtPts(sum(rows, "win"))}</b> · Permanência no topo <b className="text-slate-200">+{fmtPts(sum(rows, "leadership"))}</b>. Total que vale na classificação: <b className="text-amber-200">{fmtPts(rows.reduce((a, l) => a + l.total, 0))}</b>.
      </p>
    </section>
  );
}

export function PointsReportModal({ report, nameA, nameB, winnerSide, onClose }: { report: PointsReport; nameA: string; nameB: string; winnerSide: "A" | "B" | null; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-t-2xl border border-white/10 bg-slate-900 p-4 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-black text-white">📊 Relatório de pontos do combate</h2>
            <p className="mt-0.5 text-xs text-slate-400">O vencedor do 1×1 é definido pelos pontos <b>deste combate</b> (KOs, dano, suporte e resistência). Vitória e Permanência no topo são bônus somados depois.</p>
            <p className="mt-1 rounded bg-sky-400/10 px-2 py-1 text-[11px] text-sky-200">Visível só para o admin. Em combates anteriores a 17/12 o desempate por pontos incluía a Permanência no topo.</p>
          </div>
          <button onClick={onClose} className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20">Fechar</button>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Side name={nameA} lines={report.A} winner={winnerSide === "A"} />
          <Side name={nameB} lines={report.B} winner={winnerSide === "B"} />
        </div>
      </div>
    </div>
  );
}
