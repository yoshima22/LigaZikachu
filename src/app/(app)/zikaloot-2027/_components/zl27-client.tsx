"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { claimTicketAction, placeBetAction } from "../actions";
import type { ObjectiveKey, RewardDisplay } from "@/lib/zikaloot-2027-config";
import { PrizeTiles } from "./zl27-prizes";
import { Zl27Ranking, type Zl27RankRow } from "./zl27-ranking";
import { ScratchCard, type ScratchItems } from "./zl27-scratch";
import { Zl27Manual } from "./zl27-manual";
import { Zl27Debug } from "./zl27-debug";

export type Zl27View = {
  phase: "BEFORE" | "TEST" | "LIVE" | "ENDED";
  nowMs: number;
  startMs: number;
  endMs: number;
  openSlot: number | null;
  nextDrawMs: number | null;
  tickets: number;
  usedTickets: number;
  welcomeTickets: number;
  eventDays: number;
  pickCount: number;
  drawCount: number;
  minNumber: number;
  maxNumber: number;
  ticket: { name: string; plural: string; icon: string };
  eventName: string;
  currentBet: { id: string; numbers: number[]; scratch: string[]; scratchWin: string | null } | null;
  objectives: { key: ObjectiveKey; label: string; icon: string; status: "CLAIMED" | "READY" | "PENDING" }[];
  draws: { slot: number; numbers: number[]; jackpot: boolean; drawAtMs: number; myNumbers: number[] | null; myHits: number | null }[];
  prizes: { hits: number; name: string; rewards: RewardDisplay[]; odds: number }[];
  consolationPrize: { name: string; rewards: RewardDisplay[] };
  scratch: { winChancePct: number; items: ScratchItems; pool: { id: string; chancePct: number }[] };
  jackpotWinners: string[];
  consolation: { winner: string | null; eligibleCount: number } | null;
  isAdmin: boolean;
  ranking: Zl27RankRow[];
};

const SEEN_KEY = "zl27-seen-slot";
const BALL_DELAY = 0.9; // s entre bolas
const HIST_PAGE = 8;

const fmtTime = (ms: number) => new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const pad = (n: number) => String(n).padStart(2, "0");

function useCountdown(targetMs: number | null, serverNowMs: number) {
  const [offset] = useState(() => serverNowMs - Date.now());
  const [now, setNow] = useState(serverNowMs);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(id);
  }, [offset]);
  if (targetMs === null) return null;
  const left = Math.max(0, targetMs - now);
  const s = Math.floor(left / 1000);
  return { left, d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

export function Zl27Client({ view }: { view: Zl27View }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const latest = view.draws[0] ?? null;
  type Shown = { slot: number; numbers: number[]; mine: number[] | null; key: number; label: string; sealed: boolean };
  const [show, setShow] = useState<Shown | null>(null);
  const prizeFor = (hits: number | null) => (hits ? view.prizes.find((p) => p.hits === hits) ?? null : null);
  const open = (d: Zl27View["draws"][number], sealed = false): Shown =>
    ({ slot: d.slot, numbers: d.numbers, mine: d.myNumbers, key: Date.now(), label: `Sorteio #${d.slot + 1}`, sealed });
  const reveal = () => {
    if (!show) return;
    localStorage.setItem(SEEN_KEY, String(show.slot));
    setShow({ ...show, sealed: false, key: Date.now() });
  };
  const [tab, setTab] = useState<"sorteio" | "ranking">("sorteio");
  const [histPage, setHistPage] = useState(0);
  const histPages = Math.ceil(view.draws.length / HIST_PAGE);
  useEffect(() => { if (histPage >= histPages) setHistPage(Math.max(0, histPages - 1)); }, [histPage, histPages]);
  const t = view.ticket;
  const playing = view.phase === "LIVE" || view.phase === "TEST";

  const target = view.phase === "BEFORE" ? view.startMs : view.nextDrawMs;
  const cd = useCountdown(target, view.nowMs);

  // Sorteio novo desde a última visita fica "lacrado": o jogador toca para revelar.
  useEffect(() => {
    if (!latest) { setShow(null); return; }
    const seenRaw = localStorage.getItem(SEEN_KEY);
    const fresh = seenRaw === null || latest.slot !== Number(seenRaw);
    setShow({ ...open(latest, fresh), key: fresh ? Date.now() : 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest]);

  // Quando o relógio zera, busca o resultado (a página liquida o sorteio).
  const zero = cd !== null && cd.left === 0;
  useEffect(() => {
    if (!zero) return;
    const id = setTimeout(() => router.refresh(), 4000);
    return () => clearTimeout(id);
  }, [zero, router]);

  const run = (fn: () => Promise<{ error?: string }>, ok: string, onOk?: () => void) =>
    start(async () => {
      // Erro de rede/servidor vira mensagem, nunca derruba a página.
      const r = await fn().catch(() => ({ error: "Falha de conexão com o servidor. Tente de novo." }));
      setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: ok });
      if (!r.error) { onOk?.(); router.refresh(); }
    });

  const toggle = (n: number) =>
    setPicks((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length < view.pickCount ? [...p, n] : p));

  const randomSet = (size: number) => {
    const s = new Set<number>();
    while (s.size < size) s.add(view.minNumber + Math.floor(Math.random() * (view.maxNumber - view.minNumber + 1)));
    return [...s];
  };

  const testAnimation = () =>
    setShow({ numbers: randomSet(view.drawCount).sort((a, b) => a - b), mine: picks.length ? picks : view.currentBet?.numbers ?? null, key: Date.now(), label: "Teste de animação (admin)", slot: -1, sealed: false });

  const progress = Math.min(1, view.usedTickets / view.eventDays);
  const canBet = playing && !view.currentBet && view.tickets > 0;
  const numbers = Array.from({ length: view.maxNumber - view.minNumber + 1 }, (_, i) => view.minNumber + i);

  return (
    <div className="zl27 relative -mx-4 -mt-4 min-h-screen overflow-hidden px-4 pb-16 pt-6 text-white sm:-mx-6 sm:px-6">
      <Styles />
      <Sky />

      <div className="relative z-10 mx-auto max-w-5xl space-y-6">
        {/* Hero */}
        <header className="text-center">
          <p className="zl27-chip mx-auto mb-3 inline-flex items-center gap-2 rounded-full px-4 py-1 text-xs font-bold uppercase tracking-[0.3em]">
            ✦ Edição Especial ✦
          </p>
          <h1 className="zl27-title text-5xl font-black tracking-tight sm:text-7xl">{view.eventName.toUpperCase()}</h1>
          <p className="mt-2 text-lg font-semibold tracking-wide text-amber-100/90 sm:text-xl">🎆 Início da Temporada 2 🎆</p>
          <p className="mt-1 text-sm text-indigo-200/80">
            {fmtTime(view.startMs)} → {fmtTime(view.endMs)} · sorteio a cada 2 horas · {view.drawCount} números de {view.minNumber} a {view.maxNumber}
          </p>
          <a href="#regras" className="mt-2 inline-block text-sm font-semibold text-amber-200 underline-offset-4 hover:underline">📖 Ver regras completas</a>
        </header>

        {view.isAdmin && <Zl27Debug testMode={view.phase === "TEST" || view.phase === "BEFORE"} items={view.scratch.items} onTestAnimation={testAnimation} />}

        {view.phase === "LIVE" && view.usedTickets === 0 && view.tickets > 0 && (
          <div className="zl27-ticket zl27-fade rounded-2xl px-5 py-3 text-center font-bold text-amber-950">
            {t.icon} Bem-vindo(a) à Temporada 2! Você ganhou {view.welcomeTickets} {view.welcomeTickets === 1 ? t.name : t.plural} de presente. Use abaixo!
          </div>
        )}

        <nav className="flex justify-center" aria-label="Abas do evento">
          <div className="zl27-glass inline-flex rounded-full p-1">
            {([["sorteio", "🎇 Sorteio"], ["ranking", "🏅 Ranking"]] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                aria-pressed={tab === k}
                className={`rounded-full px-5 py-2 text-sm font-bold transition ${tab === k ? "bg-amber-400 text-amber-950 shadow" : "text-indigo-100 hover:bg-white/10"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </nav>

        {tab === "ranking" ? (
          <Zl27Ranking rows={view.ranking} tierNames={Object.fromEntries(view.prizes.map((p) => [p.hits, p.name]))} />
        ) : (<>
        {/* Status / countdown */}
        <section className="zl27-glass grid gap-4 rounded-3xl p-5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            {view.phase === "BEFORE" && <p className="text-sm uppercase tracking-widest text-amber-200">O evento começa em</p>}
            {view.phase === "TEST" && (
              <p className="text-sm uppercase tracking-widest text-cyan-200">🧪 Modo teste · próximo: sorteio #{(view.openSlot ?? 0) + 1} (sorteie pelo painel de testes)</p>
            )}
            {view.phase === "LIVE" && <p className="text-sm uppercase tracking-widest text-amber-200">Sorteio #{(view.openSlot ?? 0) + 1} em</p>}
            {view.phase === "ENDED" && (
              <div>
                <p className="text-sm uppercase tracking-widest text-amber-200">Evento encerrado</p>
                {view.jackpotWinners.length > 0 ? (
                  <p className="mt-1 text-2xl font-black">🏆 JACKPOT: {view.jackpotWinners.join(", ")}</p>
                ) : view.consolation ? (
                  <p className="mt-1 text-xl font-bold">
                    Consolação: {view.consolation.winner ?? "nenhum jogador elegível"}
                    <span className="block text-sm font-normal text-indigo-200">{view.consolation.eligibleCount} jogadores concorreram</span>
                  </p>
                ) : (
                  <p className="mt-1 text-lg">Apurando o sorteio de consolação…</p>
                )}
              </div>
            )}
            {cd && (view.phase === "BEFORE" || view.phase === "LIVE") && (
              <div className="mt-2 flex gap-2 font-mono">
                {cd.d > 0 && <TimeBox v={cd.d} l="dias" />}
                <TimeBox v={cd.h} l="h" />
                <TimeBox v={cd.m} l="min" />
                <TimeBox v={cd.s} l="seg" />
              </div>
            )}
            {zero && view.phase === "LIVE" && <p className="mt-2 animate-pulse text-amber-200">Girando o globo…</p>}
          </div>
          <div className="zl27-ticket flex flex-col items-center justify-center rounded-2xl px-6 py-4 text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-amber-900/80">Seus {t.plural}</span>
            <span className="text-5xl font-black text-amber-950">{t.icon} {Math.max(0, view.tickets)}</span>
            <span className="text-[11px] text-amber-900/70">1 por sorteio · inclui raspadinha</span>
          </div>
        </section>

        {/* Palco do sorteio */}
        <section id="zl27-stage" className="zl27-stage relative scroll-mt-4 rounded-3xl p-6 text-center">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-amber-100">{show?.label ?? "Palco do sorteio"}</h2>
            {show && !show.sealed && (
              <button className="zl27-btn-ghost" onClick={() => setShow({ ...show, key: Date.now() })}>↻ Rever animação</button>
            )}
          </div>
          {show?.sealed ? (
            <button onClick={reveal} className="zl27-sealed group mx-auto my-6 flex w-full max-w-md flex-col items-center gap-3 rounded-3xl px-6 py-8">
              <span className="zl27-globe zl27-float relative block h-24 w-24 rounded-full" />
              <span className="text-xl font-black text-amber-100">🎇 O {show.label.toLowerCase()} saiu!</span>
              <span className="zl27-btn pointer-events-none">Toque para revelar os números</span>
              {show.mine && <span className="text-xs text-indigo-200">Você tem uma aposta neste sorteio. Boa sorte!</span>}
            </button>
          ) : show ? (
            <DrawReveal
              key={show.key}
              numbers={show.numbers}
              mine={show.mine}
              animate={show.key !== 0}
              prize={prizeFor(show.mine ? show.numbers.filter((n) => show.mine!.includes(n)).length : null)}
            />
          ) : (
            <p className="py-12 text-indigo-200/80">O primeiro sorteio acontece às {fmtTime(view.startMs + 2 * 3600_000)}. Prepare seus números!</p>
          )}

          {view.phase !== "ENDED" && (
            <div className="zl27-nextbar mt-2 grid gap-3 rounded-2xl p-4 text-left sm:grid-cols-[auto_1fr] sm:items-center">
              <div className="flex items-center gap-3">
                <span className="text-3xl">⏳</span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-amber-200">
                    {view.phase === "BEFORE" ? "1º sorteio" : `Próximo sorteio · #${(view.openSlot ?? 0) + 1}`}
                  </p>
                  {view.phase === "TEST" ? (
                    <p className="text-sm font-semibold text-cyan-200">Modo teste: sorteie pelo painel 🧪</p>
                  ) : (
                    <>
                      <p className="text-sm text-indigo-100">às <b>{fmtTime(view.phase === "BEFORE" ? view.startMs + 2 * 3600_000 : view.nextDrawMs ?? 0)}</b></p>
                      {cd && (zero ? (
                        <p className="animate-pulse font-mono text-2xl font-black text-amber-200">Girando…</p>
                      ) : (
                        <p className="font-mono text-2xl font-black tabular-nums text-white">
                          {cd.d > 0 && `${cd.d}d `}{pad(cd.h)}:{pad(cd.m)}:{pad(cd.s)}
                        </p>
                      ))}
                    </>
                  )}
                </div>
              </div>
              <div className="rounded-xl bg-black/25 px-3 py-2 sm:justify-self-end">
                {view.currentBet ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-emerald-300">✓ Seu {t.name} está neste sorteio:</span>
                    <span className="flex flex-wrap gap-1">{view.currentBet.numbers.map((n) => <Ball key={n} n={n} small />)}</span>
                  </div>
                ) : playing && view.tickets > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-amber-100">Você ainda não apostou neste sorteio.</span>
                    <a href="#zl27-bet" className="zl27-btn !px-3 !py-1 text-xs">Escolher números</a>
                  </div>
                ) : playing ? (
                  <span className="text-xs text-amber-100">Sem {t.plural} para este sorteio: complete os objetivos do dia.</span>
                ) : (
                  <span className="text-xs text-indigo-200">As apostas abrem quando o evento começar.</span>
                )}
              </div>
            </div>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          {/* Aposta */}
          <section id="zl27-bet" className="zl27-glass scroll-mt-4 rounded-3xl p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">{t.icon} Sua aposta {view.openSlot !== null && playing && <span className="text-amber-200">· sorteio #{view.openSlot + 1}</span>}</h2>
              <span className="rounded-full bg-white/10 px-3 py-1 text-sm">{view.currentBet ? "Aposta registrada" : `${picks.length}/${view.pickCount} marcados`}</span>
            </div>

            {view.currentBet ? (
              <div className="space-y-4 py-2">
                <div className="text-center">
                  <p className="mb-3 text-indigo-100">Seus números para este sorteio:</p>
                  <div className="flex flex-wrap justify-center gap-2">{view.currentBet.numbers.map((n) => <Ball key={n} n={n} small />)}</div>
                </div>
                {view.currentBet.scratch.length > 0 && (
                  <div className="mx-auto max-w-sm">
                    <ScratchCard cells={view.currentBet.scratch} winId={view.currentBet.scratchWin} items={view.scratch.items} storageKey={`zl27-scratch-${view.currentBet.id}`} title="Sua raspadinha" />
                  </div>
                )}
                <p className="text-center text-sm text-indigo-200/80">Boa sorte! Depois do sorteio você pode usar outro {t.name}.</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-10 gap-1 sm:gap-1.5">
                  {numbers.map((n) => {
                    const on = picks.includes(n);
                    return (
                      <button
                        key={n}
                        disabled={!playing}
                        onClick={() => toggle(n)}
                        aria-pressed={on}
                        className={`zl27-cell aspect-square rounded-lg text-xs font-bold sm:text-sm ${on ? "zl27-cell-on" : ""}`}
                      >
                        {pad(n)}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button className="zl27-btn-ghost" disabled={!playing} onClick={() => setPicks(randomSet(view.pickCount))}>🎲 Surpresinha</button>
                  <button className="zl27-btn-ghost" disabled={!picks.length} onClick={() => setPicks([])}>Limpar</button>
                  <button
                    className="zl27-btn ml-auto"
                    disabled={!canBet || picks.length !== view.pickCount || pending}
                    onClick={() => run(() => placeBetAction(picks), "Aposta registrada! Agora raspe sua raspadinha 🎫", () => setPicks([]))}
                  >
                    Usar 1 {t.name}
                  </button>
                </div>
                {playing && view.tickets <= 0 && <p className="mt-2 text-sm text-amber-200">Sem {t.plural}: complete os objetivos do dia ao lado.</p>}
              </>
            )}
            {msg && <p className={`mt-3 rounded-xl px-3 py-2 text-sm ${msg.ok ? "bg-emerald-500/20 text-emerald-100" : "bg-rose-500/20 text-rose-100"}`}>{msg.text}</p>}
          </section>

          <div className="space-y-6">
            {/* Objetivos */}
            <section className="zl27-glass rounded-3xl p-5">
              <h2 className="mb-1 text-lg font-bold">✅ Objetivos de hoje</h2>
              <p className="mb-3 text-xs text-indigo-200/80">Cada objetivo vale 1 {t.name}. Renova à meia-noite (Brasília).</p>
              <ul className="space-y-2">
                {view.objectives.map((o) => (
                  <li key={o.key} className="flex items-center gap-3 rounded-2xl bg-white/5 px-3 py-2">
                    <span className="text-xl">{o.icon}</span>
                    <span className="flex-1 text-sm">{o.label}</span>
                    {o.status === "CLAIMED" ? (
                      <span className="text-sm font-semibold text-emerald-300">✓ Resgatado</span>
                    ) : (
                      <button
                        className="zl27-btn !px-3 !py-1 text-xs"
                        disabled={o.status !== "READY" || !playing || pending}
                        onClick={() => run(() => claimTicketAction(o.key), `+1 ${t.name}! ${t.icon}`)}
                      >
                        {o.status === "READY" ? "Resgatar" : "Pendente"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            {/* Consolação */}
            <section className="zl27-glass rounded-3xl p-5">
              <h2 className="text-lg font-bold">🌟 Prêmio de consolação</h2>
              <p className="mt-1 text-xs text-indigo-200/80">
                Se ninguém acertar os {view.drawCount} até o último sorteio, 1 jogador é sorteado entre quem usou pelo menos {view.eventDays} {t.plural} no evento.
                Todos concorrem com a mesma chance: usar mais não aumenta a sua.
              </p>
              <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/10">
                <div className="zl27-bar h-full rounded-full" style={{ width: `${progress * 100}%` }} />
              </div>
              <p className="mt-1 text-sm">
                {view.usedTickets}/{view.eventDays} {t.plural} usados {progress >= 1 && <span className="font-bold text-emerald-300">· Você está concorrendo! ✓</span>}
              </p>
              <p className="mb-2 mt-3 text-xs font-semibold text-amber-100/90">Prêmio:</p>
              <PrizeTiles rewards={view.consolationPrize.rewards} size="sm" />
            </section>
          </div>
        </div>

        {/* Prêmios */}
        <section className="zl27-glass rounded-3xl p-5">
          <h2 className="mb-1 text-lg font-bold">🎁 Prêmios por aposta</h2>
          <p className="mb-4 text-xs text-indigo-200/70">Você recebe o prêmio da faixa que acertar. Tudo chega na Caixa de Presentes logo após o sorteio.</p>
          <div className="space-y-3">
            {view.prizes.filter((p) => p.hits >= 4).map((p) => {
              const jackpot = p.hits === view.drawCount;
              return (
                <div key={p.hits} className={`rounded-2xl p-4 ${jackpot ? "zl27-jackpot" : "bg-white/5 ring-1 ring-white/10"}`}>
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <span className={`font-black ${jackpot ? "text-2xl text-amber-950" : "text-lg text-amber-200"}`}>
                      {p.hits} acertos · {p.name}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${jackpot ? "bg-amber-950/15 text-amber-950" : "bg-white/10 text-indigo-100"}`}>
                      chance de 1 em {p.odds.toLocaleString("pt-BR")}{jackpot && " · encerra o evento"}
                    </span>
                  </div>
                  <PrizeTiles rewards={p.rewards} size={jackpot ? "lg" : "md"} dark={jackpot} />
                </div>
              );
            })}
            <div className="grid gap-3 md:grid-cols-3">
              {view.prizes.filter((p) => p.hits < 4).map((p) => (
                <div key={p.hits} className="rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className="font-black text-amber-200">{p.hits} acerto{p.hits > 1 ? "s" : ""} · {p.name}</span>
                    <span className="text-[11px] text-indigo-200/70">1 em {p.odds.toLocaleString("pt-BR")}</span>
                  </div>
                  <PrizeTiles rewards={p.rewards} size="sm" />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Histórico */}
        {view.draws.length > 0 && (
          <section className="zl27-glass rounded-3xl p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">📜 Últimos sorteios</h2>
              <span className="text-xs text-indigo-200/70">{view.draws.length} sorteio{view.draws.length === 1 ? "" : "s"} · {view.draws.filter((d) => d.myHits !== null).length} com aposta sua</span>
            </div>
            <ul className="space-y-2">
              {view.draws.slice(histPage * HIST_PAGE, (histPage + 1) * HIST_PAGE).map((d) => {
                const mine = new Set(d.myNumbers ?? []);
                return (
                  <li key={d.slot} className="flex flex-wrap items-center gap-2 rounded-2xl bg-white/5 px-3 py-2">
                    <span className="w-28 text-xs text-indigo-200/80">#{d.slot + 1} · {fmtTime(d.drawAtMs)}</span>
                    <div className="flex gap-1">{d.numbers.map((n) => <Ball key={n} n={n} small hit={mine.has(n)} />)}</div>
                    <span className="ml-auto text-sm">
                      {d.myHits === null ? <span className="text-indigo-200/60">sem aposta</span> : <b className={d.myHits >= 3 ? "text-amber-200" : ""}>{d.myHits} acerto{d.myHits === 1 ? "" : "s"}</b>}
                    </span>
                    <button
                      className="zl27-btn-ghost !px-3 !py-1 text-xs"
                      onClick={() => { setShow(open(d)); document.getElementById("zl27-stage")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}
                    >
                      ▶ Ver
                    </button>
                  </li>
                );
              })}
            </ul>
            {histPages > 1 && (
              <nav className="mt-3 flex items-center justify-center gap-2 text-sm" aria-label="Páginas do histórico">
                <button className="zl27-btn-ghost !px-3 !py-1" disabled={histPage === 0} onClick={() => setHistPage(0)} aria-label="Primeira página">«</button>
                <button className="zl27-btn-ghost !px-3 !py-1" disabled={histPage === 0} onClick={() => setHistPage((p) => p - 1)}>‹ Mais novos</button>
                <span className="px-2 tabular-nums text-indigo-100">{histPage + 1} / {histPages}</span>
                <button className="zl27-btn-ghost !px-3 !py-1" disabled={histPage >= histPages - 1} onClick={() => setHistPage((p) => p + 1)}>Mais antigos ›</button>
                <button className="zl27-btn-ghost !px-3 !py-1" disabled={histPage >= histPages - 1} onClick={() => setHistPage(histPages - 1)} aria-label="Última página">»</button>
              </nav>
            )}
          </section>
        )}

        </>)}

        <Zl27Manual view={view} />

        {view.isAdmin && (
          <p className="text-center text-xs text-indigo-300/70"><Link href="/zikaloot-2027/admin" className="underline">Configurar evento</Link></p>
        )}
      </div>
    </div>
  );
}

function TimeBox({ v, l }: { v: number; l: string }) {
  return (
    <div className="zl27-timebox flex min-w-[64px] flex-col items-center rounded-xl px-3 py-2">
      <span className="text-3xl font-black tabular-nums">{pad(v)}</span>
      <span className="text-[10px] uppercase tracking-widest text-amber-200/80">{l}</span>
    </div>
  );
}

function Ball({ n, small, hit }: { n: number; small?: boolean; hit?: boolean }) {
  return (
    <span className={`zl27-ball ${small ? "zl27-ball-sm" : ""} ${hit ? "zl27-ball-hit" : ""}`}>{pad(n)}</span>
  );
}

function DrawReveal({ numbers, mine, animate, prize }: { numbers: number[]; mine: number[] | null; animate: boolean; prize: Zl27View["prizes"][number] | null }) {
  const mineSet = useMemo(() => new Set(mine ?? []), [mine]);
  const hits = numbers.filter((n) => mineSet.has(n)).length;
  const [done, setDone] = useState(!animate);
  useEffect(() => {
    if (!animate) return;
    const id = setTimeout(() => setDone(true), (numbers.length * BALL_DELAY + 0.8) * 1000);
    return () => clearTimeout(id);
  }, [animate, numbers.length]);

  return (
    <div className="py-6">
      <div className="relative mx-auto mb-6 h-24 w-24">
        <div className={`zl27-globe absolute inset-0 rounded-full ${animate && !done ? "zl27-spin" : ""}`} />
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {numbers.map((n, i) => (
          <span key={n} className={animate ? "zl27-drop" : ""} style={{ animationDelay: `${i * BALL_DELAY}s` }}>
            <Ball n={n} hit={done && mineSet.has(n)} />
          </span>
        ))}
      </div>
      {done && (
        <div className="zl27-fade mt-5">
          {mine === null ? (
            <p className="text-indigo-200">Você não apostou neste sorteio.</p>
          ) : hits === 6 ? (
            <p className="zl27-title text-3xl font-black">🏆 JACKPOT! 🏆</p>
          ) : (
            <p className="text-xl font-bold">
              {hits === 0 ? "Nenhum acerto desta vez" : `Você acertou ${hits} número${hits === 1 ? "" : "s"}!`}
            </p>
          )}
          {prize && (
            <div className="zl27-won mx-auto mt-4 max-w-3xl rounded-2xl p-4 text-left">
              <p className="mb-3 text-center font-black text-emerald-200">🎁 Você ganhou a faixa {prize.name}:</p>
              <div className="flex justify-center"><PrizeTiles rewards={prize.rewards} size="md" /></div>
              <p className="mt-3 text-center text-sm text-indigo-100">
                Tudo foi enviado para a sua <Link href="/caixa-de-presentes" className="font-bold text-amber-200 underline underline-offset-2">Caixa de Presentes</Link>. Abra lá para resgatar.
              </p>
            </div>
          )}
          {animate && hits >= 3 && <Confetti />}
        </div>
      )}
    </div>
  );
}

function Confetti() {
  const pieces = useMemo(() => Array.from({ length: 60 }, (_, i) => ({ i, left: Math.random() * 100, delay: Math.random() * 0.8, hue: [45, 330, 200, 140, 280][i % 5] })), []);
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {pieces.map((p) => (
        <span key={p.i} className="zl27-confetti" style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, background: `hsl(${p.hue} 90% 60%)` }} />
      ))}
    </div>
  );
}

function Sky() {
  const stars = useMemo(() => Array.from({ length: 70 }, (_, i) => ({ i, x: (i * 37) % 100, y: (i * 61) % 100, d: (i % 7) * 0.5, s: 1 + (i % 3) })), []);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {stars.map((s) => (
        <span key={s.i} className="zl27-star" style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, animationDelay: `${s.d}s` }} />
      ))}
      {[{ x: 12, y: 10, c: "#fbbf24", d: 0 }, { x: 85, y: 6, c: "#f472b6", d: 1.3 }, { x: 70, y: 22, c: "#60a5fa", d: 2.4 }, { x: 25, y: 28, c: "#a78bfa", d: 3.1 }].map((f) => (
        <span key={f.x} className="zl27-firework" style={{ left: `${f.x}%`, top: `${f.y}%`, color: f.c, animationDelay: `${f.d}s` }} />
      ))}
    </div>
  );
}

function Styles() {
  return (
    <style>{`
      .zl27 { background: radial-gradient(1200px 600px at 50% -10%, #4c1d95 0%, transparent 60%), radial-gradient(800px 500px at 100% 30%, #831843 0%, transparent 55%), linear-gradient(180deg, #0b0a2a 0%, #120a35 50%, #070617 100%); }
      .zl27-title { background: linear-gradient(90deg, #fde68a, #f59e0b, #fff7d6, #f59e0b, #fde68a); background-size: 200% auto; -webkit-background-clip: text; background-clip: text; color: transparent; animation: zl27-shine 4s linear infinite; filter: drop-shadow(0 4px 24px rgba(245,158,11,.45)); }
      .zl27-chip { background: linear-gradient(90deg, rgba(251,191,36,.25), rgba(244,114,182,.25)); border: 1px solid rgba(251,191,36,.5); color: #fde68a; }
      .zl27-glass { background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12); backdrop-filter: blur(10px); box-shadow: 0 10px 40px rgba(0,0,0,.35); }
      .zl27-stage { background: radial-gradient(circle at 50% 0%, rgba(251,191,36,.18), transparent 60%), rgba(15,10,50,.7); border: 2px solid rgba(251,191,36,.45); box-shadow: 0 0 60px rgba(251,191,36,.2), inset 0 0 40px rgba(124,58,237,.25); }
      .zl27-ticket { background: linear-gradient(135deg, #fde68a, #f59e0b); box-shadow: 0 0 30px rgba(245,158,11,.5); position: relative; }
      .zl27-ticket::before, .zl27-ticket::after { content: ""; position: absolute; top: 50%; width: 18px; height: 18px; border-radius: 9999px; background: #120a35; transform: translateY(-50%); }
      .zl27-ticket::before { left: -9px; } .zl27-ticket::after { right: -9px; }
      .zl27-timebox { background: rgba(0,0,0,.35); border: 1px solid rgba(251,191,36,.35); }
      .zl27-btn { background: linear-gradient(135deg, #fbbf24, #f59e0b); color: #451a03; font-weight: 800; border-radius: 9999px; padding: .55rem 1.2rem; box-shadow: 0 4px 20px rgba(245,158,11,.4); transition: transform .15s; }
      .zl27-btn:hover:not(:disabled) { transform: translateY(-1px) scale(1.03); }
      .zl27-btn:disabled { opacity: .4; cursor: not-allowed; box-shadow: none; }
      .zl27-btn-ghost { border: 1px solid rgba(255,255,255,.25); border-radius: 9999px; padding: .4rem 1rem; font-size: .85rem; font-weight: 600; }
      .zl27-btn-ghost:hover:not(:disabled) { background: rgba(255,255,255,.1); }
      .zl27-btn-ghost:disabled { opacity: .4; }
      .zl27-cell { background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.1); transition: all .12s; }
      .zl27-cell:hover:not(:disabled) { background: rgba(251,191,36,.2); }
      .zl27-cell-on { background: linear-gradient(135deg, #fde68a, #f59e0b) !important; color: #451a03; box-shadow: 0 0 12px rgba(251,191,36,.7); transform: scale(1.06); }
      .zl27-ball { display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; border-radius: 9999px; font-weight: 900; font-size: 1.4rem; color: #451a03; background: radial-gradient(circle at 30% 30%, #fffbeb 0%, #fcd34d 35%, #d97706 100%); box-shadow: 0 6px 20px rgba(0,0,0,.4), inset -4px -6px 10px rgba(120,53,15,.35); transition: all .3s; }
      .zl27-ball-sm { width: 30px; height: 30px; font-size: .75rem; }
      .zl27-ball-hit { background: radial-gradient(circle at 30% 30%, #ecfdf5 0%, #34d399 40%, #047857 100%); color: #022c22; box-shadow: 0 0 22px rgba(52,211,153,.9); transform: scale(1.1); }
      .zl27-jackpot { background: linear-gradient(135deg, #fde68a, #f59e0b, #fbbf24); box-shadow: 0 0 40px rgba(245,158,11,.5); }
      .zl27-bar { background: linear-gradient(90deg, #a78bfa, #f472b6, #fbbf24); }
      .zl27-globe { background: radial-gradient(circle at 35% 30%, rgba(255,255,255,.6), rgba(167,139,250,.35) 40%, rgba(76,29,149,.6) 100%); border: 2px solid rgba(251,191,36,.6); box-shadow: 0 0 40px rgba(167,139,250,.6); }
      .zl27-globe::after { content: ""; position: absolute; inset: 18%; border-radius: 9999px; background: conic-gradient(#fbbf24 0 10%, transparent 10% 25%, #f472b6 25% 35%, transparent 35% 50%, #60a5fa 50% 60%, transparent 60% 75%, #34d399 75% 85%, transparent 85%); opacity: .7; }
      .zl27-scratch-card { background: linear-gradient(160deg, rgba(124,58,237,.35), rgba(15,10,50,.8)); border: 2px solid rgba(251,191,36,.5); box-shadow: 0 0 30px rgba(167,139,250,.35); }
      .zl27-scratch-cell { background: radial-gradient(circle at 50% 30%, rgba(255,255,255,.14), rgba(255,255,255,.04)); border: 1px solid rgba(255,255,255,.15); }
      .zl27-scratch-win { border-color: #34d399; box-shadow: 0 0 18px rgba(52,211,153,.8); animation: zl27-pulse 1s ease-in-out infinite; }
      .zl27-input { background: rgba(0,0,0,.35); border: 1px solid rgba(255,255,255,.2); border-radius: .6rem; padding: .35rem .6rem; font-size: .85rem; color: #fff; }
      @keyframes zl27-pulse { 50% { transform: scale(1.05); } }
      .zl27-sealed { background: radial-gradient(circle at 50% 20%, rgba(251,191,36,.25), rgba(76,29,149,.35) 70%); border: 2px dashed rgba(251,191,36,.6); transition: transform .2s; }
      .zl27-sealed:hover { transform: scale(1.02); }
      .zl27-float { animation: zl27-float 2.4s ease-in-out infinite; }
      .zl27-won { background: rgba(16,185,129,.12); border: 1px solid rgba(52,211,153,.45); }
      @keyframes zl27-float { 50% { transform: translateY(-8px) rotate(8deg); } }
      .zl27-nextbar { background: rgba(0,0,0,.28); border: 1px solid rgba(251,191,36,.3); }
      .zl27-spin { animation: zl27-spin .6s linear infinite; }
      .zl27-drop { display: inline-block; opacity: 0; animation: zl27-drop .8s cubic-bezier(.2,1.4,.4,1) forwards; }
      .zl27-fade { animation: zl27-fade .6s ease-out both; }
      .zl27-star { position: absolute; border-radius: 9999px; background: #fff; animation: zl27-twinkle 3s ease-in-out infinite; }
      .zl27-firework { position: absolute; width: 4px; height: 4px; border-radius: 9999px; animation: zl27-boom 4.5s ease-out infinite; }
      .zl27-confetti { position: absolute; top: -12px; width: 8px; height: 14px; border-radius: 2px; animation: zl27-fall 3s ease-in forwards; }
      @keyframes zl27-shine { to { background-position: 200% center; } }
      @keyframes zl27-spin { to { transform: rotate(360deg); } }
      @keyframes zl27-drop { 0% { opacity: 0; transform: translateY(-120px) rotate(-200deg) scale(.4); } 100% { opacity: 1; transform: none; } }
      @keyframes zl27-fade { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
      @keyframes zl27-twinkle { 0%,100% { opacity: .2; } 50% { opacity: 1; } }
      @keyframes zl27-boom {
        0%, 70% { box-shadow: 0 0 currentColor; opacity: 0; }
        72% { opacity: 1; }
        100% { opacity: 0; box-shadow: 0 -40px currentColor, 28px -28px currentColor, 40px 0 currentColor, 28px 28px currentColor, 0 40px currentColor, -28px 28px currentColor, -40px 0 currentColor, -28px -28px currentColor; }
      }
      @keyframes zl27-fall { to { transform: translateY(110vh) rotate(720deg); } }
      @media (prefers-reduced-motion: reduce) { .zl27 *, .zl27 *::before, .zl27 *::after { animation-duration: .01s !important; animation-iteration-count: 1 !important; } }
    `}</style>
  );
}
