"use client";

import { useState } from "react";
import { drawBetsAction, type Zl27DrawBet } from "../actions";
import type { Zl27View } from "./zl27-client";

const DRAWS_PAGE = 8;
const PLAYERS_PAGE = 10;

export const pad = (n: number) => String(n).padStart(2, "0");
export const fmtTime = (ms: number) => new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function Ball({ n, small, hit }: { n: number; small?: boolean; hit?: boolean }) {
  return (
    <span className={`zl27-ball ${small ? "zl27-ball-sm" : ""} ${hit ? "zl27-ball-hit" : ""}`}>{pad(n)}</span>
  );
}

function Pager({ page, pages, onPage, prev, next, label }: { page: number; pages: number; onPage: (p: number) => void; prev: string; next: string; label: string }) {
  if (pages <= 1) return null;
  const btn = "zl27-btn-ghost !px-3 !py-1";
  return (
    <nav className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm" aria-label={label}>
      <button className={btn} disabled={page === 0} onClick={() => onPage(0)} aria-label="Primeira página">«</button>
      <button className={btn} disabled={page === 0} onClick={() => onPage(page - 1)}>‹ {prev}</button>
      <span className="px-2 tabular-nums text-indigo-100">{page + 1} / {pages}</span>
      <button className={btn} disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>{next} ›</button>
      <button className={btn} disabled={page >= pages - 1} onClick={() => onPage(pages - 1)} aria-label="Última página">»</button>
    </nav>
  );
}

/** Todos os sorteios já feitos; cada um abre o desempenho de quem apostou nele. */
export function Zl27History({ view, onReplay }: { view: Zl27View; onReplay: (d: Zl27View["draws"][number]) => void }) {
  const [rawPage, setPage] = useState(0);
  const [openSlot, setOpenSlot] = useState<number | null>(null);
  // Sorteio feito não muda mais: o que já foi buscado fica guardado.
  const [bets, setBets] = useState<Record<number, Zl27DrawBet[] | { error: string }>>({});
  const pages = Math.max(1, Math.ceil(view.draws.length / DRAWS_PAGE));
  const page = Math.min(rawPage, pages - 1);

  const toggle = async (slot: number) => {
    if (openSlot === slot) return setOpenSlot(null);
    setOpenSlot(slot);
    if (Array.isArray(bets[slot])) return;
    setBets(({ [slot]: _old, ...rest }) => rest);
    const r = await drawBetsAction(slot).catch(() => ({ error: "Falha de conexão com o servidor. Tente de novo." }));
    setBets((b) => ({ ...b, [slot]: r.error !== undefined ? { error: r.error } : r.bets }));
  };

  return (
    <section className="zl27-glass rounded-3xl p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">📜 Histórico de sorteios</h2>
        <span className="text-xs text-indigo-200/70">{plural(view.draws.length, "sorteio")} · {view.draws.filter((d) => d.myHits !== null).length} com aposta sua</span>
      </div>
      <p className="mb-3 text-xs text-indigo-200/70">Abra um sorteio para ver os números e os acertos de cada jogador.</p>

      {view.draws.length === 0 && <p className="py-10 text-center text-indigo-200/80">Nenhum sorteio aconteceu ainda.</p>}

      <ul className="space-y-2">
        {view.draws.slice(page * DRAWS_PAGE, (page + 1) * DRAWS_PAGE).map((d) => {
          const mine = new Set(d.myNumbers ?? []);
          const isOpen = openSlot === d.slot;
          return (
            <li key={d.slot} className="rounded-2xl bg-white/5 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-28 text-xs text-indigo-200/80">#{d.slot + 1} · {fmtTime(d.drawAtMs)}</span>
                <div className="flex gap-1">{d.numbers.map((n) => <Ball key={n} n={n} small hit={mine.has(n)} />)}</div>
                <span className="text-sm sm:ml-auto">
                  {d.myHits === null ? <span className="text-indigo-200/60">sem aposta sua</span> : <b className={d.myHits >= 3 ? "text-amber-200" : ""}>você: {plural(d.myHits, "acerto")}</b>}
                </span>
                <span className="ml-auto flex gap-2 sm:ml-0">
                  <button className="zl27-btn-ghost !px-3 !py-1 text-xs" disabled={d.bets === 0} aria-expanded={isOpen} onClick={() => toggle(d.slot)}>
                    👥 {d.bets === 0 ? "Sem apostas" : plural(d.bets, "jogador", "jogadores")} {d.bets > 0 && (isOpen ? "▴" : "▾")}
                  </button>
                  <button className="zl27-btn-ghost !px-3 !py-1 text-xs" onClick={() => onReplay(d)}>▶ Ver</button>
                </span>
              </div>
              {isOpen && <DrawPlayers bets={bets[d.slot]} drawn={d.numbers} view={view} />}
            </li>
          );
        })}
      </ul>
      <Pager page={page} pages={pages} onPage={(p) => { setPage(p); setOpenSlot(null); }} prev="Mais novos" next="Mais antigos" label="Páginas do histórico" />
    </section>
  );
}

function DrawPlayers({ bets, drawn, view }: { bets: Zl27DrawBet[] | { error: string } | undefined; drawn: number[]; view: Zl27View }) {
  const [page, setPage] = useState(0);
  if (!bets) return <p className="animate-pulse py-4 text-center text-sm text-indigo-200/80">Carregando jogadores…</p>;
  if (!Array.isArray(bets)) return <p role="alert" className="py-4 text-center text-sm text-rose-200">{bets.error}</p>;
  const hit = new Set(drawn);
  return (
    <div className="mt-2 border-t border-white/10 pt-2">
      <ul className="divide-y divide-white/5">
        {bets.slice(page * PLAYERS_PAGE, (page + 1) * PLAYERS_PAGE).map((b) => {
          const tier = view.prizes.find((p) => p.hits === b.hits);
          return (
            <li key={b.playerId} className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg px-2 py-2 ${b.me ? "bg-amber-400/10" : ""}`}>
              <span className="w-36 truncate text-sm font-semibold" title={b.name}>{b.name}{b.me && <span className="ml-1 text-xs text-amber-200">(você)</span>}</span>
              <span className="flex flex-wrap gap-1">{b.numbers.map((n) => <Ball key={n} n={n} small hit={hit.has(n)} />)}</span>
              <span className="ml-auto text-right text-xs">
                <b className={`block text-sm ${b.hits >= 3 ? "text-amber-200" : ""}`}>{plural(b.hits, "acerto")}{tier && <span className="font-normal opacity-80"> · {tier.name}</span>}</b>
                {b.scratchWin && <span className="text-emerald-300">🎫 {view.scratch.items[b.scratchWin]?.label ?? "Raspadinha premiada"}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <Pager page={page} pages={Math.ceil(bets.length / PLAYERS_PAGE)} onPage={setPage} prev="Anterior" next="Próxima" label="Páginas de jogadores do sorteio" />
    </div>
  );
}
