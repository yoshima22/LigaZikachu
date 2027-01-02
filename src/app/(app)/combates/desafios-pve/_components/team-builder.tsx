"use client";

import { useSeasonFilter } from "@/components/season-filter";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import { LabStarsBadge } from "@/components/mascot/lab-stars-badge";
import { MascotInfoTrigger } from "@/components/mascot/mascot-info";
import { TypeBadges } from "@/components/mascot/type-badges";
import { CombatRoleHelpButton } from "@/components/combat-role-help";
import { TeamCombatAnalysisButton } from "@/components/team-combat-analysis";
import { defaultCombatRoleFor, getCombatRoleLabel, normalizeCombatRole, selectableCombatRoleOptions, type CombatRole } from "@/lib/combat-roles";
import { AbilityAllocator, type AllocMascot } from "@/components/ability-lineup";
import { sortByAbilityOrder } from "@/lib/abilities";
import { TYPE_LABELS_PT } from "@/lib/mascot-data";
import type { PveMascotCard } from "@/lib/pve-challenge/service";
import { ModeIcon, EGG_COLOR, eggLabel, Pager, Pill, StatMini, type ModeTheme } from "./pve-ui";

const PAGE_SIZE = 6;
const MAX = 6;
type Sort = "level_desc" | "level_asc" | "stats_desc" | "name_asc";
const SORTS: { v: Sort; l: string }[] = [
  { v: "level_desc", l: "Nível ↓" },
  { v: "level_asc", l: "Nível ↑" },
  { v: "stats_desc", l: "Atributos ↓" },
  { v: "name_asc", l: "Nome A→Z" },
];

const total = (m: PveMascotCard) => m.stats.force + m.stats.agility + m.stats.vitality + m.stats.instinct + m.stats.charisma;
const statsOf = (m: PveMascotCard) => ({ statForce: m.stats.force, statAgility: m.stats.agility, statVitality: m.stats.vitality, statInstinct: m.stats.instinct, statCharisma: m.stats.charisma });
const defaultRole = (m: PveMascotCard): CombatRole => defaultCombatRoleFor({ preferredCombatRole: m.preferredRole, ...statsOf(m) }, m.unlockedStances);

export function TeamBuilder({
  mascots, maxMegas, theme, debug, busy, onStart, onBack,
}: {
  mascots: PveMascotCard[];
  maxMegas: number;
  theme: ModeTheme;
  debug: boolean;
  busy: boolean;
  onStart: (ids: string[], roles: Record<string, string>, abilities: { picks: Record<string, string>; order: string[] }) => void;
  onBack: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [roles, setRoles] = useState<Record<string, CombatRole>>({});
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("level_desc");
  const [onlyReady, setOnlyReady] = useState(true);
  const [type, setType] = useState<string | null>(null);
  const [egg, setEgg] = useState<string>("");
  const [page, setPage] = useState(0);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [order, setOrder] = useState<string[] | null>(null);

  const byId = useMemo(() => new Map(mascots.map((m) => [m.id, m])), [mascots]);
  const types = useMemo(() => [...new Set(mascots.flatMap((m) => m.types))].sort(), [mascots]);
  const eggs = useMemo(() => [...new Set(mascots.map((m) => m.eggType).filter((e): e is string => !!e))], [mascots]);

  const [seasonMascots, seasonSelect] = useSeasonFilter(mascots, { onChange: () => setPage(0), className: "rounded-lg border border-slate-700 bg-black/40 px-2 py-2 text-xs text-slate-200" });
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = seasonMascots.filter((m) =>
      (debug || !onlyReady || !m.block) &&
      (!q || m.name.toLowerCase().includes(q) || m.species.toLowerCase().includes(q)) &&
      (!type || m.types.includes(type)) &&
      (!egg || m.eggType === egg),
    );
    list.sort((a, b) => sort === "level_asc" ? a.level - b.level : sort === "stats_desc" ? total(b) - total(a) : sort === "name_asc" ? a.name.localeCompare(b.name) : b.level - a.level);
    return list;
  }, [seasonMascots, search, sort, onlyReady, type, egg, debug]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const slice = filtered.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
  const team = picked.map((id) => byId.get(id)).filter((m): m is PveMascotCard => !!m);

  const megaCount = team.filter((m) => m.mega).length;
  const megaFull = !debug && megaCount >= maxMegas;
  const toggle = (m: PveMascotCard) => {
    if (m.block && !debug) return;
    setPicked((p) => (p.includes(m.id) ? p.filter((x) => x !== m.id) : p.length < MAX && !(m.mega && megaFull) ? [...p, m.id] : p));
  };
  const move = (i: number, d: -1 | 1) => setPicked((p) => { const n = [...p]; const j = i + d; if (j < 0 || j >= n.length) return p; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const allocMascots: AllocMascot[] = sortByAbilityOrder(team, order).map((m) => ({
    id: m.id, name: m.name, pokemonId: m.pokemonId, isShiny: m.shiny, slot: picked.indexOf(m.id) + 1, stats: m.stats, options: m.abilityOptions, preferred: m.abilitySlug,
    ability: picks[m.id] && m.abilityOptions.includes(picks[m.id]) ? picks[m.id] : m.abilitySlug,
  }));
  const finalOrder = [...(order ?? []).filter((id) => picked.includes(id)), ...picked.filter((id) => !(order ?? []).includes(id))];
  const roleOf = (m: PveMascotCard) => roles[m.id] ?? defaultRole(m);
  const reset = (fn: () => void) => { fn(); setPage(0); };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      {/* Coluna da coleção */}
      <div className="space-y-3">
        <div className={`flex flex-wrap items-center gap-2 rounded-2xl border ${theme.border} bg-slate-950/70 p-3`}>
          <button onClick={onBack} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800">← Modos</button>
          <div className="relative min-w-[160px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-slate-500" />
            <input value={search} onChange={(e) => reset(() => setSearch(e.target.value))} placeholder="Buscar mascote…" className="w-full rounded-lg border border-slate-700 bg-black/40 py-2 pl-8 pr-2 text-xs text-white outline-none focus:border-amber-400/60" />
          </div>
          <select value={sort} onChange={(e) => reset(() => setSort(e.target.value as Sort))} className="rounded-lg border border-slate-700 bg-black/40 px-2 py-2 text-xs text-slate-200">
            {SORTS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
          </select>
          {seasonSelect}
          <select value={egg} onChange={(e) => reset(() => setEgg(e.target.value))} className="rounded-lg border border-slate-700 bg-black/40 px-2 py-2 text-xs text-slate-200">
            <option value="">Todos os ovos</option>
            {eggs.map((e) => <option key={e} value={e}>{eggLabel(e)}</option>)}
          </select>
          {!debug && (
            <label className="flex items-center gap-1.5 text-xs text-slate-300">
              <input type="checkbox" checked={onlyReady} onChange={(e) => reset(() => setOnlyReady(e.target.checked))} /> Só disponíveis
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          <button onClick={() => reset(() => setType(null))} className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${!type ? "border-amber-400 bg-amber-400 text-black" : "border-slate-700 text-slate-400 hover:bg-slate-800"}`}>Todos os tipos</button>
          {types.map((t) => (
            <button key={t} onClick={() => reset(() => setType(type === t ? null : t))} className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${type === t ? "border-amber-400 bg-amber-400 text-black" : "border-slate-700 text-slate-400 hover:bg-slate-800"}`}>{TYPE_LABELS_PT[t] ?? t}</button>
          ))}
        </div>

        <p className="text-[11px] text-slate-500">{filtered.length} mascote{filtered.length === 1 ? "" : "s"} · página {cur + 1} de {pages}</p>
        <div key={`${cur}-${sort}-${type}-${egg}-${search}`} className="grid gap-3 sm:grid-cols-2">
          {slice.map((m, i) => {
            const on = picked.includes(m.id);
            const megaBlocked = m.mega && megaFull && !on;
            const locked = (!!m.block && !debug) || megaBlocked;
            return (
              <div
                key={m.id}
                role="button"
                tabIndex={locked ? -1 : 0}
                aria-pressed={on}
                aria-disabled={locked}
                onClick={() => toggle(m)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(m); } }}
                className={`pve-anim relative cursor-pointer rounded-2xl border p-3 text-left transition hover:-translate-y-0.5 ${on ? `${theme.border} bg-white/10 ring-2 ${theme.ring}` : "border-white/10 bg-slate-950/70 hover:border-white/25"} ${locked ? "cursor-not-allowed opacity-50 grayscale" : ""}`}
                style={{ animation: `pveFadeUp .4s ease-out ${i * 30}ms both` }}
              >
                {on && <span className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-black ${theme.solid}`}>#{picked.indexOf(m.id) + 1}</span>}
                <div className="flex items-start gap-2.5">
                  <MascotInfoTrigger pokemonId={m.pokemonId} displayName={m.name} level={m.level} types={m.types} spriteUrl={m.sprite} className="shrink-0">
                    <div className="grid h-16 w-16 place-items-center rounded-xl bg-gradient-to-b from-white/10 to-transparent">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={m.sprite} alt={m.name} loading="lazy" decoding="async" className="h-14 w-14 object-contain" style={{ imageRendering: "pixelated" }} />
                    </div>
                  </MascotInfoTrigger>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex items-center gap-1 truncate text-sm font-black text-white">
                      <span className="truncate">{m.name}</span>
                      {m.shiny && <span title="Shiny" className="text-amber-300">✦</span>}
                      <LabStarsBadge origin={m.eggType} stars={m.labStars} />
                    </p>
                    <p className="text-[10px] text-slate-400">Nv. {m.level}{m.name !== m.species ? ` · ${m.species}` : ""}</p>
                    <div className="flex flex-wrap gap-1"><TypeBadges types={m.types} /></div>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {m.eggType && <Pill className={EGG_COLOR[m.eggType] ?? EGG_COLOR.COMMON}>🥚 {eggLabel(m.eggType)}</Pill>}
                  <Pill className="border-slate-600/60 bg-slate-800/60 text-slate-200">🎭 {m.personalityLabel}</Pill>
                  <Pill className="border-slate-600/60 bg-slate-800/60 text-slate-200">⚔️ {getCombatRoleLabel(defaultRole(m))}</Pill>
                  {m.ability && <Pill className="border-violet-400/40 bg-violet-400/10 text-violet-200">✨ {m.ability}</Pill>}
                  {m.mega && <Pill className="border-fuchsia-400/40 bg-fuchsia-400/10 text-fuchsia-200">⚡ Mega</Pill>}
                  {m.block && <Pill className="border-red-400/40 bg-red-400/10 text-red-200">⛔ {m.block}</Pill>}
                  {megaBlocked && !m.block && <Pill className="border-red-400/40 bg-red-400/10 text-red-200">⛔ Limite de {maxMegas} megas</Pill>}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5">
                  <StatMini label="FOR" value={m.stats.force} max={150} />
                  <StatMini label="AGI" value={m.stats.agility} max={150} />
                  <StatMini label="VIT" value={m.stats.vitality} max={150} />
                  <StatMini label="INS" value={m.stats.instinct} max={150} />
                  <StatMini label="CAR" value={m.stats.charisma} max={150} />
                  <span className="text-right text-[9px] font-bold text-slate-400">Total {total(m)}</span>
                </div>
              </div>
            );
          })}
        </div>
        {filtered.length === 0 && <p className="rounded-2xl border border-dashed border-slate-700 p-8 text-center text-sm text-slate-500">Nenhum mascote com esses filtros.</p>}
        <Pager page={cur} pages={pages} onPage={setPage} className="pt-2" />
      </div>

      {/* Coluna da equipe */}
      <aside className="lg:self-start">
        <div className={`space-y-3 rounded-2xl border ${theme.border} bg-gradient-to-b ${theme.grad} p-3`}>
          <div className="flex items-center justify-between">
            <p className={`flex items-center gap-2 text-xs font-black uppercase tracking-widest ${theme.text}`}><ModeIcon theme={theme} px={28} /> Sua equipe</p>
            <span className="text-xs font-bold text-slate-300">{team.length}/{MAX} · ⚡ {megaCount}/{maxMegas} megas</span>
          </div>
          <div className="space-y-2">
            {team.map((m, i) => {
              const role = roleOf(m);
              return (
                <div key={m.id} className="pve-anim rounded-xl border border-white/10 bg-black/40 p-2" style={{ animation: "pveSlideIn .3s ease-out both" }}>
                  <div className="flex items-center gap-2">
                    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-black ${theme.solid}`}>{i + 1}</span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.sprite} alt="" className="h-9 w-9 shrink-0 object-contain" style={{ imageRendering: "pixelated" }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-white">{m.name}</p>
                      <p className="text-[10px] text-slate-400">Nv. {m.level}</p>
                    </div>
                    <button aria-label="Subir" onClick={() => move(i, -1)} disabled={i === 0} className="rounded p-1 text-slate-400 hover:bg-white/10 disabled:opacity-20"><ArrowUp size={13} /></button>
                    <button aria-label="Descer" onClick={() => move(i, 1)} disabled={i === team.length - 1} className="rounded p-1 text-slate-400 hover:bg-white/10 disabled:opacity-20"><ArrowDown size={13} /></button>
                    <button aria-label="Remover" onClick={() => setPicked((p) => p.filter((x) => x !== m.id))} className="rounded p-1 text-slate-500 hover:bg-red-500/20 hover:text-red-300"><X size={13} /></button>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1">
                    <select value={role} onChange={(e) => setRoles((r) => ({ ...r, [m.id]: normalizeCombatRole(e.target.value) }))} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200">
                      {selectableCombatRoleOptions(m.unlockedStances).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <CombatRoleHelpButton role={role} stats={statsOf(m)} teamStats={team.map(statsOf)} mode="ARENA" />
                  </div>
                </div>
              );
            })}
            {Array.from({ length: Math.max(0, MAX - team.length) }).map((_, i) => (
              <div key={i} className="h-12 rounded-xl border border-dashed border-white/15 bg-black/20" />
            ))}
          </div>
          {team.length > 0 && (
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Ordem = slot · prioridade das habilidades abaixo</span>
              <TeamCombatAnalysisButton mascots={team.map((m) => ({ id: m.id, pokemonId: m.pokemonId, name: m.name, level: m.level, ...statsOf(m) }))} roles={Object.fromEntries(team.map((m) => [m.id, roleOf(m)]))} mode="ARENA" />
            </div>
          )}
          <button
            disabled={busy || team.length === 0}
            onClick={() => onStart(picked, Object.fromEntries(team.map((m) => [m.id, roleOf(m)])), { picks: Object.fromEntries(Object.entries(picks).filter(([id]) => picked.includes(id))), order: finalOrder })}
            className={`w-full rounded-xl px-4 py-3 text-sm font-black transition disabled:opacity-40 ${theme.solid}`}
          >
            {busy ? "Iniciando…" : `Iniciar ${theme.title}`}
          </button>
          <p className="text-center text-[10px] text-slate-500">A equipe fica travada até o fim do desafio.</p>
        </div>
      </aside>

      {team.length > 0 && (
        <section className="rounded-2xl border border-fuchsia-500/30 bg-fuchsia-500/5 p-4 lg:col-span-2">
          <p className="mb-3 text-xs font-black uppercase tracking-widest text-fuchsia-200">✨ Habilidades da equipe <span className="font-normal normal-case tracking-normal text-fuchsia-300/70">· escolha a habilidade de cada mascote e a ordem de prioridade</span></p>
          <AbilityAllocator mascots={allocMascots} onReorder={setOrder} onChangeAbility={(id, slug) => setPicks((p) => ({ ...p, [id]: slug }))} />
        </section>
      )}
    </div>
  );
}
