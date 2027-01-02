"use client";

/* eslint-disable @next/next/no-img-element, @typescript-eslint/no-explicit-any */
// Visual da aba "Liga atual": topo de estádio, pódio da última semana e classificação.
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Crown, HeartPulse, Shield, Sparkles, Swords } from "lucide-react";
import { TrainerBadge } from "@/components/trainer/trainer-badge";
import { getPokemonName, getStaticSpriteUrl } from "@/lib/mascot-data";
import { weeklyPrizeForRank } from "@/lib/weekly-league-prizes";
import { tierZone, WEEKLY_TIERS, weeklyTier } from "@/lib/weekly-league-tiers";
import { Pager } from "../../desafios-pve/_components/pve-ui";
import { BATTLE_TIMES_BRT } from "../constants";

const WEEK_DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex"];
const BRT_OFFSET = 3 * 3600_000; // BRT = UTC-3, sem horário de verão

/** Próximo combate (seg. a sex.) a partir de `now`, em ms. */
function nextBattle(now: number): { at: number; slot: number } {
  const brt = new Date(now - BRT_OFFSET);
  for (let day = 0; ; day++) {
    const midnight = Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate() + day);
    const weekday = new Date(midnight).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    for (const [index, time] of BATTLE_TIMES_BRT.entries()) {
      const [h, m] = time.split(":").map(Number);
      const at = midnight + BRT_OFFSET + (h * 60 + m) * 60_000;
      if (at > now) return { at, slot: index + 1 };
    }
  }
}

function useNow() {
  const [now, setNow] = useState<number | null>(null); // nulo no servidor: evita diferença de hidratação
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function Countdown({ now }: { now: number | null }) {
  const next = now === null ? null : nextBattle(now);
  const left = next && now !== null ? Math.floor((next.at - now) / 1000) : 0;
  const days = Math.floor(left / 86400);
  const clock = [Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60].map((n) => String(n).padStart(2, "0")).join(":");
  return (
    <div>
      <p className="text-xs font-semibold text-slate-300">{next ? `Próximo combate: rodada ${next.slot}, às ${BATTLE_TIMES_BRT[next.slot - 1]}` : "Próximo combate"}</p>
      <p className="mt-1 text-3xl font-black tabular-nums tracking-tight text-white sm:text-4xl">{next ? <>{days > 0 && <span className="mr-2 text-[#FFCB05]">{days}d</span>}{clock}</> : "--:--:--"}</p>
    </div>
  );
}

const STATUS: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: "Em andamento", className: "bg-emerald-400 text-emerald-950" },
  REGISTRATION: { label: "Inscrições abertas", className: "bg-[#FFCB05] text-[#1A1A2E]" },
  FINISHED: { label: "Encerrada", className: "bg-slate-300 text-slate-900" },
};

const shortDate = (value: string) => new Date(value).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

function Stat({ label, value, accent = false }: { label: string; value: ReactNode; accent?: boolean }) {
  return (
    <div className="bg-[#0d1530]/85 px-4 py-3">
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className={`mt-0.5 text-lg font-black tabular-nums ${accent ? "text-[#FFCB05]" : "text-white"}`}>{value}</dd>
    </div>
  );
}

export function LeagueHero({ league, participants, playerId, division, actions }: { league: any; participants: any[]; playerId: string; division: ReactNode; actions: ReactNode }) {
  const now = useNow();
  const me = participants.find((p) => p.playerId === playerId);
  const tier = weeklyTier(me?.tier);
  const weekday = now === null ? 0 : new Date(now - BRT_OFFSET).getUTCDay();
  const status = STATUS[league?.status];
  const mod = league?.modifierJson;
  return (
    <header className="relative isolate overflow-hidden rounded-3xl border border-[#3b5ba5]/50 bg-[#0d1530]">
      {/* Campo do estádio: refletores e Poké Bola gigante ao fundo */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_60%_90%_at_85%_0%,#2f5bd1aa,transparent),radial-gradient(ellipse_50%_80%_at_0%_100%,#c0262f55,transparent)]" />
      <svg aria-hidden viewBox="0 0 400 400" className="absolute -right-24 -top-28 -z-10 h-[30rem] w-[30rem] text-white/[0.09] motion-safe:animate-[spin_90s_linear_infinite]" fill="none" stroke="currentColor" strokeWidth="14">
        <circle cx="200" cy="200" r="180" /><path d="M20 200h120m120 0h120" /><circle cx="200" cy="200" r="60" /><circle cx="200" cy="200" r="28" />
      </svg>

      <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-[1fr_auto] md:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {status && <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${status.className}`}>{status.label}</span>}
            {division}
          </div>
          <h1 className="mt-4 text-3xl font-black leading-none tracking-tight text-white sm:text-5xl">Liga Semanal</h1>
          {tier && <p className="mt-3 flex items-center gap-2 text-sm font-bold" style={{ color: tier.color }}><img src={getStaticSpriteUrl(tier.pokemonId)} alt="" className="-my-2 h-10 w-10 object-contain" style={{ imageRendering: "pixelated" }} />Você está na {tier.name}</p>}
          <p className="mt-3 text-sm text-slate-300">{league ? `${participants.length} treinadores · ${shortDate(league.weekStart)} a ${shortDate(league.weekEnd)}` : "A próxima liga começa na segunda-feira."}</p>
        </div>
        <div className="md:text-right">
          <Countdown now={now} />
          <ol className="mt-3 flex gap-1.5 md:justify-end" aria-label="Dias da liga">
            {WEEK_DAYS.map((day, i) => {
              const today = weekday === i + 1;
              const past = weekday === 0 || weekday === 6 || weekday > i + 1;
              return <li key={day} aria-current={today ? "date" : undefined} className={`w-11 rounded-md py-1 text-center text-xs font-bold ${today ? "bg-[#FFCB05] text-[#1A1A2E]" : now !== null && past ? "bg-white/15 text-slate-200" : "bg-black/25 text-slate-400"}`}>{day}</li>;
            })}
          </ol>
        </div>
      </div>

      {me && (
        <dl className="grid grid-cols-2 gap-px border-t border-white/10 bg-white/10 sm:grid-cols-4">
          <Stat label="Sua posição" value={`${me.rank}º${tier ? ` de ${participants.filter((p) => p.tier === me.tier).length}` : ""}`} accent />
          <Stat label="Pontos" value={me.points} />
          <Stat label="Vitórias e derrotas" value={`${me.wins}V ${me.losses + (me.woLosses ?? 0)}D`} />
          <Stat label="Prêmio nesta posição" value={`${weeklyPrizeForRank(me.rank, me.tier).coins.toLocaleString("pt-BR")} ZC`} accent />
        </dl>
      )}

      <div className="flex flex-col gap-3 border-t border-white/10 bg-black/25 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-7">
        {mod?.name ? (
          <p className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-300"><Sparkles size={16} className="mt-0.5 shrink-0 text-violet-300" /><span><strong className="text-violet-200">Hoje: {mod.name}.</strong> {mod.description} {mod.example && <strong className="mt-0.5 block text-slate-100">{mod.example}</strong>}</span></p>
        ) : <span />}
        <div className="flex shrink-0 gap-2">{actions}</div>
      </div>
    </header>
  );
}

// ── Pódio da última semana ─────────────────────────────────────────────────

const STEP = {
  1: { order: "order-2", height: "h-24 sm:h-28", block: "from-[#FFCB05] to-[#b98900] text-[#1A1A2E]", ring: "border-[#FFCB05]", avatar: "h-20 w-20 sm:h-24 sm:w-24" },
  2: { order: "order-1", height: "h-16 sm:h-20", block: "from-slate-200 to-slate-500 text-slate-900", ring: "border-slate-300", avatar: "h-14 w-14 sm:h-16 sm:w-16" },
  3: { order: "order-3", height: "h-12 sm:h-14", block: "from-[#d98d4f] to-[#7d431a] text-white", ring: "border-[#d98d4f]", avatar: "h-14 w-14 sm:h-16 sm:w-16" },
} as const;

export function LastPodium({ champion }: { champion: any }) {
  const places = [{ ...champion, position: 1 }, ...champion.runnersUp] as any[];
  const stars = [
    { icon: Swords, label: "Atacante", color: "text-red-300", mascot: champion.topAttacker, value: (m: any) => `${m.damageDealt.toLocaleString("pt-BR")} de dano` },
    { icon: Shield, label: "Defensor", color: "text-emerald-300", mascot: champion.topDefender, value: (m: any) => `${m.damageTaken.toLocaleString("pt-BR")} absorvido` },
    { icon: HeartPulse, label: "Suporte", color: "text-sky-300", mascot: champion.topSupport, value: (m: any) => `${m.heals} curas` },
  ].filter((s) => s.mascot);
  return (
    <section className="overflow-hidden rounded-3xl border border-[#FFCB05]/25 bg-[#11131f] bg-[radial-gradient(ellipse_60%_70%_at_50%_0%,#FFCB0533,transparent)]">
      <h2 className="px-5 pt-5 text-base font-black text-white sm:px-6">Pódio da última semana{weeklyTier(champion.tier) && <span style={{ color: weeklyTier(champion.tier)!.color }}> na {weeklyTier(champion.tier)!.name}</span>}</h2>
      <ol className="mx-auto flex max-w-lg items-end justify-center gap-2 px-4 pt-6 sm:gap-3">
        {places.map((p) => {
          const step = STEP[p.position as 1 | 2 | 3];
          return (
            <li key={p.playerId} value={p.position} className={`flex min-w-0 flex-1 flex-col items-center ${step.order}`}>
              {p.position === 1 && <Crown size={26} className="mb-1 text-[#FFCB05]" fill="currentColor" aria-hidden />}
              {p.avatarUrl
                ? <img src={p.avatarUrl} alt="" className={`rounded-full border-4 object-cover ${step.ring} ${step.avatar}`} />
                : <span className={`grid place-items-center overflow-hidden rounded-full border-4 bg-slate-800 ${step.ring} ${step.avatar}`}><TrainerBadge playerId={p.playerId} className="h-12 w-12" /></span>}
              <p className={`mt-2 line-clamp-2 break-words text-center text-xs font-bold leading-tight sm:text-sm ${p.position === 1 ? "text-[#FFCB05]" : "text-slate-100"}`}>{p.playerName}</p>
              <p className="mb-2 mt-0.5 text-center text-xs tabular-nums text-slate-400">{p.points} pts · {p.wins}V {p.losses}D</p>
              <div className={`flex w-full items-start justify-center rounded-t-xl bg-gradient-to-b pt-2 text-2xl font-black ${step.height} ${step.block}`}>{p.position}</div>
            </li>
          );
        })}
      </ol>
      {champion.otherChampions?.length > 0 && (
        <ul className="grid gap-px border-t border-white/10 bg-white/10 sm:grid-cols-2">
          {champion.otherChampions.map((c: any) => {
            const tier = weeklyTier(c.tier)!;
            return (
              <li key={c.playerId} className="flex items-center gap-3 bg-[#11131f] px-4 py-3">
                <img src={getStaticSpriteUrl(tier.pokemonId)} alt="" className="h-12 w-12 shrink-0 object-contain" style={{ imageRendering: "pixelated" }} />
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-bold" style={{ color: tier.color }}><Crown size={13} aria-hidden />Campeão da {tier.name}</p>
                  <p className="break-words text-sm font-bold text-slate-100">{c.playerName}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {stars.length > 0 && (
        <div className="grid gap-px border-t border-white/10 bg-white/10 sm:grid-cols-3">
          {stars.map(({ icon: Icon, label, color, mascot, value }) => (
            <div key={label} className="flex items-center gap-3 bg-[#11131f] px-4 py-3">
              <img src={getStaticSpriteUrl(mascot.pokemonId)} alt="" className="h-14 w-14 shrink-0 object-contain" style={{ imageRendering: "pixelated" }} />
              <div className="min-w-0">
                <p className={`flex items-center gap-1.5 text-xs font-bold ${color}`}><Icon size={13} aria-hidden />{label} do campeão</p>
                <p className="truncate text-sm font-bold text-slate-100">{getPokemonName(mascot.pokemonId) || mascot.name}</p>
                <p className="text-xs text-slate-400">{value(mascot)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ── Classificação ──────────────────────────────────────────────────────────

function TeamBalls({ count }: { count: number }) {
  return (
    <span className="inline-flex gap-0.5 sm:gap-1" role="img" aria-label={`${count} de 3 times registrados hoje`} title={`${count} de 3 times registrados hoje`}>
      {[0, 1, 2].map((i) => (
        <svg key={i} viewBox="0 0 20 20" className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${i < count ? "" : "opacity-25 grayscale"}`} aria-hidden>
          <circle cx="10" cy="10" r="9" fill="#f8fafc" /><path d="M1 10a9 9 0 0 1 18 0Z" fill="#ee2b37" />
          <path d="M1 10h18" stroke="#0f172a" strokeWidth="2" /><circle cx="10" cy="10" r="3" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
        </svg>
      ))}
    </span>
  );
}

const MEDAL = ["bg-[#FFCB05] text-[#1A1A2E]", "bg-slate-300 text-slate-900", "bg-[#d98d4f] text-[#2b1404]"];

type NextPlayer = { playerId: string; tier: string | null; playerName: string };
const NEXT_TIER_PAGE = 8;

function NextTierCard({ tier, players, playerId }: { tier: (typeof WEEKLY_TIERS)[number]; players: NextPlayer[]; playerId: string }) {
  // Abre na página em que o próprio jogador está.
  const [page, setPage] = useState(() => Math.max(0, Math.floor(players.findIndex((p) => p.playerId === playerId) / NEXT_TIER_PAGE)));
  return (
    <div className="rounded-2xl border p-3" style={{ borderColor: `${tier.color}66`, background: `${tier.color}12` }}>
      <h3 className="flex items-center gap-2 text-sm font-black" style={{ color: tier.color }}><img src={getStaticSpriteUrl(tier.pokemonId)} alt="" className="h-11 w-11 object-contain" style={{ imageRendering: "pixelated" }} />{tier.name}</h3>
      <ul className="mt-2 space-y-1.5">
        {players.slice(page * NEXT_TIER_PAGE, (page + 1) * NEXT_TIER_PAGE).map((p) => (
          <li key={p.playerId} className={`flex min-w-0 items-center gap-2 text-sm font-semibold ${p.playerId === playerId ? "text-[#FFCB05]" : "text-slate-200"}`}>
            <TrainerBadge playerId={p.playerId} className="h-7 w-7" /><span className="min-w-0 break-words leading-tight">{p.playerName}{p.playerId === playerId && <span className="ml-1.5 text-xs text-slate-300">você</span>}</span>
          </li>
        ))}
      </ul>
      <Pager page={page} pages={Math.ceil(players.length / NEXT_TIER_PAGE)} onPage={setPage} className="mt-3" />
    </div>
  );
}

/** Liga encerrada: onde cada treinador começa na próxima semana. */
export function NextTiers({ players, playerId }: { players: NextPlayer[]; playerId: string }) {
  return (
    <section className="rounded-3xl border border-slate-700/60 bg-[#0e1322] p-5 sm:p-6">
      <h2 className="text-base font-black text-white">Divisões da próxima semana</h2>
      <p className="mt-1 text-xs leading-relaxed text-slate-400">Valem a partir de segunda-feira. Se alguém sair ou entrar até lá, as vagas podem mudar.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {WEEKLY_TIERS.map((tier) => (
          <NextTierCard key={tier.id} tier={tier} players={players.filter((p) => p.tier === tier.id)} playerId={playerId} />
        ))}
      </div>
    </section>
  );
}

const ZONE = {
  up: { edge: "shadow-[inset_4px_0_0_#34d399]", text: "text-emerald-300", label: "Sobe de divisão", icon: ChevronUp },
  down: { edge: "shadow-[inset_4px_0_0_#f87171]", text: "text-red-300", label: "Desce de divisão", icon: ChevronDown },
} as const;

export function Standings({ participants: everyone, playerId, qualifier = false }: { participants: any[]; playerId: string; qualifier?: boolean }) {
  const [full, setFull] = useState(false);
  const tiers = WEEKLY_TIERS.filter((t) => everyone.some((p) => p.tier === t.id));
  const [picked, setPicked] = useState<string | null>(null);
  const current = tiers.find((t) => t.id === (picked ?? everyone.find((p) => p.playerId === playerId)?.tier)) ?? tiers[0];
  const participants = current ? everyone.filter((p) => p.tier === current.id) : everyone;
  const hasLower = Boolean(current) && current !== tiers.at(-1);
  const zoneOf = (rank: number) => tierZone(current?.id, rank, participants.length, hasLower);
  const th = "px-2 py-2 text-center font-semibold";
  const td = "px-2 py-2.5 text-center tabular-nums";
  return (
    <section className="overflow-hidden rounded-3xl border border-slate-700/60 bg-[#0e1322]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
        <h2 className="text-base font-black text-white">Classificação{current && <span style={{ color: current.color }}> da {current.name}</span>}</h2>
        {participants.length > 0 && <button type="button" aria-pressed={full} onClick={() => setFull(!full)} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-[#FFCB05] hover:text-[#FFCB05]">{full ? "Ver resumo" : "Ver estatísticas"}</button>}
      </div>
      {tiers.length > 0 && (
        <div className="grid grid-cols-3 gap-2 px-3 pb-4 sm:px-6" role="group" aria-label="Divisões">
          {tiers.map((t) => {
            const active = t === current;
            return (
              <button key={t.id} type="button" aria-pressed={active} onClick={() => setPicked(t.id)} style={active ? { borderColor: t.color, background: `${t.color}1f` } : undefined}
                className={`flex min-w-0 flex-col items-center gap-1 rounded-2xl border px-1 py-2 text-center sm:flex-row sm:gap-3 sm:px-3 sm:text-left ${active ? "" : "border-slate-700 hover:border-slate-500"}`}>
                <img src={getStaticSpriteUrl(t.pokemonId)} alt="" className="h-12 w-12 shrink-0 object-contain" style={{ imageRendering: "pixelated" }} />
                <span className="min-w-0">
                  <span className="block text-xs font-black leading-tight sm:text-sm" style={{ color: active ? t.color : "#e2e8f0" }}>{t.name}</span>
                  <span className="text-xs text-slate-400">{everyone.filter((p) => p.tier === t.id).length} treinadores</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {qualifier && <p className="mx-5 mb-4 rounded-xl border border-[#FFCB05]/40 bg-[#FFCB05]/10 px-4 py-3 text-sm leading-relaxed text-slate-100 sm:mx-6"><strong className="text-[#FFCB05]">Semana classificatória.</strong> Esta tabela define as divisões da próxima semana: os 6 primeiros vão para a Liga Mewtwo, os 6 seguintes para a Liga Dragonite, e os demais começam na Liga Pikachu.</p>}
      {participants.length === 0 ? <p className="px-6 pb-6 text-sm text-slate-400">Nenhum participante ainda.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-700/60 bg-black/20 text-xs text-slate-400">
              <tr>
                <th className="w-10 py-2 pl-3 font-semibold sm:pl-6"><span className="sr-only">Posição</span></th>
                <th className="px-2 py-2 font-semibold">Treinador</th>
                <th className={th}>Pontos</th>
                {full ? <>
                  <th className={th}>Vitórias</th><th className={th}>Derrotas</th><th className={th}>Empates</th><th className={th}>W/O</th><th className={th}>Folgas</th>
                  <th className={th} title="Saldo de mascotes sobreviventes">Sobrev.</th><th className={th}>Dano causado</th><th className={th}>Dano recebido</th>
                </> : <>
                  <th className={`${th} hidden sm:table-cell`}>V / E / D</th><th className={`${th} hidden md:table-cell`}>Prêmio</th>
                </>}
                <th className="px-2 py-2 pr-3 text-right font-semibold sm:pr-6"><span className="hidden sm:inline">Times </span><span className="capitalize sm:normal-case">hoje</span></th>
              </tr>
            </thead>
            <tbody>
              {participants.map((p, i) => {
                const mine = p.playerId === playerId;
                const prize = weeklyPrizeForRank(i + 1, p.tier);
                const zone = zoneOf(i + 1);
                const ZoneIcon = zone && ZONE[zone].icon;
                return (
                  <tr key={p.id} aria-current={mine ? "true" : undefined} className={`border-b border-slate-800/70 last:border-0 ${mine ? "bg-[#FFCB05]/10" : "hover:bg-white/[0.03]"}`}>
                    <td className={`py-2.5 pl-3 sm:pl-6 ${zone ? ZONE[zone].edge : ""}`}><span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-black tabular-nums ${MEDAL[i] ?? "bg-slate-800 text-slate-300"}`}>{i + 1}</span></td>
                    <td className={`px-2 py-2.5 ${full ? "whitespace-nowrap" : ""}`}>
                      <span className="flex min-w-0 items-center gap-2"><TrainerBadge playerId={p.playerId} className="h-7 w-7 sm:h-9 sm:w-9" /><span className={`min-w-0 break-words text-[13px] font-bold leading-tight sm:text-sm ${mine ? "text-[#FFCB05]" : "text-slate-100"}`}>{p.playerName}{mine && <span className="ml-1.5 text-xs font-semibold text-slate-300">você</span>}{zone && ZoneIcon && <span className={`flex items-center gap-0.5 text-xs font-semibold ${ZONE[zone].text}`}><ZoneIcon size={13} aria-hidden />{ZONE[zone].label}</span>}</span></span>
                    </td>
                    <td className={`${td} text-lg font-black text-white`}>{p.points}</td>
                    {full ? <>
                      <td className={`${td} text-emerald-300`}>{p.wins}</td><td className={`${td} text-red-300`}>{p.losses}</td><td className={`${td} text-slate-300`}>{p.draws}</td><td className={`${td} text-orange-300`}>{p.woLosses || "–"}</td><td className={`${td} text-slate-300`}>{p.byes || "–"}</td>
                      <td className={`${td} text-sky-300`}>{p.survivorsScore}</td><td className={`${td} text-slate-200`}>{p.damageDealt.toLocaleString("pt-BR")}</td><td className={`${td} text-slate-400`}>{(p.damageTaken ?? 0).toLocaleString("pt-BR")}</td>
                    </> : <>
                      <td className={`${td} hidden sm:table-cell`}><span className="text-emerald-300">{p.wins}</span> <span className="text-slate-500">/</span> <span className="text-slate-300">{p.draws}</span> <span className="text-slate-500">/</span> <span className="text-red-300">{p.losses + (p.woLosses ?? 0)}</span></td>
                      <td className={`${td} hidden whitespace-nowrap text-xs text-slate-300 md:table-cell`}>{prize.coins.toLocaleString("pt-BR")} ZC{prize.items > 0 && <span className="text-[#FFCB05]"> + {prize.items} {prize.items === 1 ? "item" : "itens"}</span>}</td>
                    </>}
                    <td className="px-2 py-2.5 pr-3 text-right sm:pr-6"><TeamBalls count={Math.min(3, p.teamsToday ?? 0)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-slate-700/60 px-5 py-3 text-xs leading-relaxed text-slate-400 sm:px-6">Desempate: vitórias, dano causado, sobreviventes e menor dano recebido.</p>
    </section>
  );
}
