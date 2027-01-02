"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";

type TickerEvent = {
  id: string;
  type: string;
  message: string;
  href: string | null;
  priority: number;
  createdAt: string;
};

export function LeagueTicker({ initialEvents }: { initialEvents: TickerEvent[] }) {
  const [events, setEvents] = useState(initialEvents);
  const [outdated, setOutdated] = useState(false);
  const current = events[0] ?? null;

  useEffect(() => {
    if (!current) return;
    void fetch("/api/league-ticker", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId: current.id }),
    }).catch(() => null);
    const timer = window.setTimeout(() => {
      setEvents((queued) => queued.filter((event) => event.id !== current.id));
    }, 14_000);
    return () => window.clearTimeout(timer);
  }, [current]);

  useEffect(() => {
    let lastCheck = Date.now();
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      lastCheck = Date.now();
      const response = await fetch("/api/league-ticker", { cache: "no-store" }).catch(() => null);
      if (!response?.ok) return;
      const payload = await response.json().catch(() => null) as { events?: TickerEvent[]; version?: string } | null;
      // O site foi publicado de novo depois que esta página abriu.
      if (payload?.version) setOutdated(payload.version !== process.env.NEXT_PUBLIC_APP_VERSION);
      if (!payload?.events) return;
      setEvents((queued) => {
        const known = new Set(queued.map((event) => event.id));
        // Fila de no máximo 5: o que está na tela + os mais novos, sem acumular.
        return [...queued, ...payload.events!.filter((event) => !known.has(event.id))].slice(0, 5);
      });
    };
    const timer = window.setInterval(refresh, 60_000);
    // Ao voltar para uma aba parada há mais de um minuto, confere na hora.
    const onReturn = () => { if (Date.now() - lastCheck > 60_000) void refresh(); };
    document.addEventListener("visibilitychange", onReturn);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onReturn); };
  }, []);

  if (outdated) return (
    <div role="alert" className="border-t border-[#FFCB05]/50 bg-[#2a2205]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-3 py-2 sm:px-6">
        <p className="text-xs text-amber-50 sm:text-sm"><strong className="text-[#FFCB05]">O site foi atualizado.</strong> Atualize a página antes de continuar, para não ter problemas com prêmios e batalhas.</p>
        <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-[#FFCB05] px-4 text-sm font-black text-slate-950 hover:bg-[#ffd83d]"><RefreshCw size={15} aria-hidden="true" />Atualizar</button>
      </div>
    </div>
  );
  if (!current) return null;
  const text = (
    <span key={current.id} className="professor-ticker-text inline-block whitespace-nowrap font-semibold text-amber-50">
      <span className="mr-2 text-[#FFCB05]">Professor Enguiça informa:</span>
      {current.message}
    </span>
  );

  return (
    <div className="border-t border-cyan-400/20 bg-gradient-to-r from-[#0b1220] via-[#10253a] to-[#0b1220]">
      <div className="mx-auto flex h-12 max-w-7xl items-center overflow-hidden px-3 sm:px-6">
        <div className="relative z-10 mr-3 h-11 w-11 shrink-0 overflow-hidden rounded-full border-2 border-[#FFCB05]/70 bg-slate-800 shadow-[0_0_16px_rgba(255,203,5,0.25)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/professor-enguica-notification.webp" alt="Professor Enguiça" className="h-full w-full object-cover" />
        </div>
        <div className="relative min-w-0 flex-1 overflow-hidden text-xs sm:text-sm">
          <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-[#10253a] to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-[#10253a] to-transparent" />
          {current.href ? <Link href={current.href}>{text}</Link> : text}
        </div>
        <span className="ml-2 shrink-0 rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-cyan-200">
          ao vivo
        </span>
      </div>
      <style jsx global>{`
        .professor-ticker-text {
          padding-left: 100%;
          animation: professor-ticker-scroll 13s linear both;
        }
        @keyframes professor-ticker-scroll {
          from { transform: translateX(0); }
          to { transform: translateX(-100%); }
        }
        @media (prefers-reduced-motion: reduce) {
          .professor-ticker-text {
            padding-left: 0;
            animation: none;
            white-space: normal;
          }
        }
      `}</style>
    </div>
  );
}
