"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  debugConsolationAction, debugDrawAction, debugGrantTicketsAction, debugResetAction, debugScratchAction,
} from "../actions";
import { ScratchCard, type ScratchItems } from "./zl27-scratch";

export function Zl27Debug({ testMode, items, onTestAnimation }: { testMode: boolean; items: ScratchItems; onTestAnimation: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [log, setLog] = useState<string[]>([]);
  const [qty, setQty] = useState(5);
  const [hits, setHits] = useState(3);
  const [manual, setManual] = useState("");
  const [scratch, setScratch] = useState<{ cells: string[]; win: string | null; key: string } | null>(null);

  const say = (line: string) => setLog((l) => [`${new Date().toLocaleTimeString("pt-BR")} · ${line}`, ...l].slice(0, 20));
  const act = <T,>(fn: () => Promise<{ error: string } | ({ error?: undefined } & T)>, ok: (r: T) => string) =>
    start(async () => {
      const r = await fn().catch((e: unknown) => ({ error: `falha no servidor (${e instanceof Error ? e.message : "erro"})` }));
      if (r.error !== undefined) say(`❌ ${r.error}`);
      else { say(`✅ ${ok(r)}`); router.refresh(); }
    });
  const testScratch = (forceWin?: boolean) =>
    start(async () => {
      const r = await debugScratchAction(forceWin).catch(() => ({ error: "falha no servidor" }) as const);
      if (r.error !== undefined) say(`❌ ${r.error}`);
      else setScratch({ cells: r.scratch, win: r.scratchWin, key: crypto.randomUUID() });
    });

  return (
    <section className="rounded-3xl border-2 border-dashed border-cyan-300/50 bg-cyan-950/40 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-cyan-100">🧪 Painel de testes (admin)</h2>
        <Link href="/zikaloot-2027/admin" className="zl27-btn !py-1.5 text-sm">⚙️ Configurar prêmios e raspadinha</Link>
      </div>
      <p className="mb-4 text-xs text-cyan-100/80">
        {testMode
          ? "Modo teste ativo: só admins apostam e os sorteios são feitos por aqui. Tudo o que for criado agora é apagado automaticamente quando o evento começar (26/12 00:00). Os prêmios entregues no teste vão de verdade para a sua Caixa de Presentes."
          : "Evento ao vivo: sorteios e consolação forçados ficam bloqueados. Restam ferramentas seguras."}
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        <Tool title="Ganhar bilhetes">
          <input type="number" min={1} max={50} value={qty} onChange={(e) => setQty(Number(e.target.value))} className="zl27-input w-20" />
          <button className="zl27-btn-ghost" disabled={pending} onClick={() => act(() => debugGrantTicketsAction(qty), () => `+${qty} bilhetes para você`)}>Receber</button>
        </Tool>

        <Tool title="Sortear agora (aleatório)" disabled={!testMode}>
          <button className="zl27-btn-ghost" disabled={pending || !testMode} onClick={() => act(() => debugDrawAction({}), (r: { slot: number; numbers: number[]; jackpot: boolean }) => `Sorteio #${r.slot + 1}: ${r.numbers.join(", ")}${r.jackpot ? " · JACKPOT" : ""}`)}>Sortear</button>
        </Tool>

        <Tool title="Forçar acertos na minha aposta" disabled={!testMode}>
          <select value={hits} onChange={(e) => setHits(Number(e.target.value))} className="zl27-input">
            {[0, 1, 2, 3, 4, 5, 6].map((k) => <option key={k} value={k}>{k} acerto{k === 1 ? "" : "s"}</option>)}
          </select>
          <button className="zl27-btn-ghost" disabled={pending || !testMode} onClick={() => act(() => debugDrawAction({ forceHits: hits }), (r: { slot: number; numbers: number[] }) => `Sorteio #${r.slot + 1} com ${hits} acerto(s): ${r.numbers.join(", ")}`)}>Sortear</button>
        </Tool>

        <Tool title="Sortear números escolhidos" disabled={!testMode}>
          <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="ex.: 1 7 13 22 40 60" className="zl27-input flex-1" />
          <button
            className="zl27-btn-ghost"
            disabled={pending || !testMode}
            onClick={() => act(() => debugDrawAction({ numbers: manual.split(/[\s,;]+/).filter(Boolean).map(Number) }), (r: { slot: number; numbers: number[] }) => `Sorteio #${r.slot + 1}: ${r.numbers.join(", ")}`)}
          >
            Sortear
          </button>
        </Tool>

        <Tool title="Raspadinha de teste (não grava)">
          <button className="zl27-btn-ghost" disabled={pending} onClick={() => testScratch()}>Normal</button>
          <button className="zl27-btn-ghost" disabled={pending} onClick={() => testScratch(true)}>Forçar vitória</button>
        </Tool>

        <Tool title="Consolação">
          <button className="zl27-btn-ghost" disabled={pending} onClick={() => act(() => debugConsolationAction(true), (r: { eligibleCount: number; names: string[] }) => `Prévia: ${r.eligibleCount} elegíveis${r.names.length ? ` (${r.names.slice(0, 10).join(", ")}${r.names.length > 10 ? "…" : ""})` : ""}`)}>Prévia</button>
          <button className="zl27-btn-ghost" disabled={pending || !testMode} onClick={() => confirm("Executar a consolação de teste? Entrega o prêmio de verdade a um elegível.") && act(() => debugConsolationAction(false), (r: { eligibleCount: number; winner: string | null }) => `Consolação: ${r.winner ?? "ninguém"} (${r.eligibleCount} elegíveis)`)}>Executar</button>
        </Tool>

        <Tool title="Animação do sorteio">
          <button className="zl27-btn-ghost" onClick={onTestAnimation}>▶ Tocar com números aleatórios</button>
        </Tool>

        <Tool title="Zerar dados de teste" disabled={!testMode}>
          <button className="zl27-btn-ghost !border-rose-400/60 text-rose-200" disabled={pending || !testMode} onClick={() => confirm("Apagar todos os sorteios, apostas e bilhetes de teste?") && act(() => debugResetAction(), () => "Dados de teste apagados")}>Zerar tudo</button>
        </Tool>
      </div>

      {scratch && (
        <div className="mx-auto mt-4 max-w-sm">
          <ScratchCard key={scratch.key} cells={scratch.cells} winId={scratch.win} items={items} storageKey={`zl27-debug-${scratch.key}`} title="Raspadinha de teste" />
        </div>
      )}

      {log.length > 0 && (
        <pre className="mt-4 max-h-48 overflow-auto rounded-xl bg-black/40 p-3 text-xs text-cyan-50">{log.join("\n")}</pre>
      )}
    </section>
  );
}

function Tool({ title, disabled, children }: { title: string; disabled?: boolean; children: React.ReactNode }) {
  return (
    <div className={`rounded-2xl bg-white/5 p-3 ${disabled ? "opacity-50" : ""}`}>
      <p className="mb-2 text-sm font-semibold text-cyan-50">{title}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
