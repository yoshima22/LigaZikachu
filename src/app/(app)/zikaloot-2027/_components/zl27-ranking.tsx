"use client";

import { useMemo, useState } from "react";

export type Zl27RankRow = {
  playerId: string;
  name: string;
  best: number; // maior número de acertos numa aposta
  bestCount: number; // quantas apostas com esse melhor resultado (só conta de 3+)
  prized: number; // apostas com 1+ acerto
  totalHits: number;
  bets: number; // apostas já sorteadas
  scratchWins: number;
  me: boolean;
};

const PAGE = 10;
const SORTS = {
  best: { label: "🏆 Mais premiadas", hint: "Maior acerto numa aposta; empate por quantas vezes fez esse acerto e depois por acertos totais." },
  prized: { label: "🎟️ Mais apostas premiadas", hint: "Quantas apostas ganharam algum prêmio (1+ acerto); empate por acertos totais." },
  hits: { label: "🎯 Mais acertos", hint: "Soma de todos os números acertados no evento." },
} as const;
type SortKey = keyof typeof SORTS;

const compare: Record<SortKey, (a: Zl27RankRow, b: Zl27RankRow) => number> = {
  best: (a, b) => b.best - a.best || b.bestCount - a.bestCount || b.totalHits - a.totalHits || b.prized - a.prized,
  prized: (a, b) => b.prized - a.prized || b.totalHits - a.totalHits || b.best - a.best,
  hits: (a, b) => b.totalHits - a.totalHits || b.best - a.best || b.prized - a.prized,
};

const medal = (pos: number) => (pos === 1 ? "🥇" : pos === 2 ? "🥈" : pos === 3 ? "🥉" : `${pos}º`);

export function Zl27Ranking({ rows, tierNames }: { rows: Zl27RankRow[]; tierNames: Record<number, string> }) {
  const [sort, setSort] = useState<SortKey>("best");
  const [page, setPage] = useState(0);
  const sorted = useMemo(() => [...rows].sort(compare[sort]), [rows, sort]);
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
  const mine = sorted.findIndex((r) => r.me);
  const slice = sorted.slice(page * PAGE, (page + 1) * PAGE);

  return (
    <section className="zl27-glass rounded-3xl p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">🏅 Ranking de apostas</h2>
        {mine >= 0 && (
          <button className="zl27-btn-ghost !py-1 text-xs" onClick={() => setPage(Math.floor(mine / PAGE))}>
            Minha posição: {mine + 1}º
          </button>
        )}
      </div>
      <p className="mb-3 text-xs text-indigo-200/70">Conta só apostas de sorteios que já aconteceram.</p>

      <div className="mb-2 flex flex-wrap gap-2">
        {(Object.keys(SORTS) as SortKey[]).map((k) => (
          <button
            key={k}
            onClick={() => { setSort(k); setPage(0); }}
            aria-pressed={sort === k}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold transition ${sort === k ? "bg-amber-400 text-amber-950" : "bg-white/10 text-indigo-50 hover:bg-white/15"}`}
          >
            {SORTS[k].label}
          </button>
        ))}
      </div>
      <p className="mb-4 text-[11px] text-indigo-200/60">{SORTS[sort].hint}</p>

      {sorted.length === 0 ? (
        <p className="py-10 text-center text-indigo-200/80">Ninguém apareceu no ranking ainda. Ele começa no primeiro sorteio!</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-indigo-200/70">
                <th className="px-2 py-2">#</th>
                <th className="px-2 py-2">Jogador</th>
                <th className="px-2 py-2">Melhor aposta</th>
                <th className="px-2 py-2 text-right">Premiadas</th>
                <th className="px-2 py-2 text-right">Acertos</th>
                <th className="px-2 py-2 text-right">Apostas</th>
                <th className="px-2 py-2 text-right">Raspadinhas</th>
              </tr>
            </thead>
            <tbody>
              {slice.map((r, i) => {
                const pos = page * PAGE + i + 1;
                return (
                  <tr key={r.playerId} className={`border-t border-white/5 ${r.me ? "bg-amber-400/10" : ""}`}>
                    <td className="px-2 py-2 font-black tabular-nums">{medal(pos)}</td>
                    <td className="px-2 py-2 font-semibold">{r.name}{r.me && <span className="ml-1 text-xs text-amber-200">(você)</span>}</td>
                    <td className="px-2 py-2">
                      {r.best > 0 ? (
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${r.best >= 4 ? "bg-amber-400 text-amber-950" : "bg-white/10"}`}>
                          {r.best} acerto{r.best > 1 ? "s" : ""}
                          {tierNames[r.best] && <span className="font-normal opacity-80">· {tierNames[r.best]}</span>}
                          {r.bestCount > 1 && <span className="opacity-80">×{r.bestCount}</span>}
                        </span>
                      ) : <span className="text-indigo-200/50">—</span>}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.prized}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.totalHits}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-indigo-200/80">{r.bets}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.scratchWins}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav className="mt-3 flex items-center justify-center gap-2 text-sm" aria-label="Páginas do ranking">
          <button className="zl27-btn-ghost !px-3 !py-1" disabled={page === 0} onClick={() => setPage(0)} aria-label="Primeira página">«</button>
          <button className="zl27-btn-ghost !px-3 !py-1" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>‹ Anterior</button>
          <span className="px-2 tabular-nums text-indigo-100">{page + 1} / {pages}</span>
          <button className="zl27-btn-ghost !px-3 !py-1" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Próxima ›</button>
          <button className="zl27-btn-ghost !px-3 !py-1" disabled={page >= pages - 1} onClick={() => setPage(pages - 1)} aria-label="Última página">»</button>
        </nav>
      )}
    </section>
  );
}
