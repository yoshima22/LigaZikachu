"use client";

import type { ReactNode } from "react";
import { AbilityStateChip } from "@/components/ability-lineup";
import { TypeBadges } from "@/components/mascot/type-badges";
import { describeAbilityAt, getAbilityInfo } from "@/lib/abilities";
import { STATUS_INFO, type StatusKind } from "@/lib/abilities/status";
import { getCombatRoleLabel } from "@/lib/combat-roles";
import { PERSONALITY_DESCRIPTION, PERSONALITY_LABEL } from "@/lib/mascot-data";
import { hpOf, leagueUnit, type Mascot, type Save } from "@/lib/world-map/game";

const STATS = [["force", "FOR", "Força"], ["agility", "AGI", "Agilidade"], ["charisma", "CAR", "Carisma"], ["instinct", "INS", "Instinto"], ["vitality", "VIT", "Vitalidade"]] as const;

export function Sprite({ mascot, className = "h-14 w-14" }: { mascot: { sprite: string }; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={mascot.sprite} alt="" loading="lazy" className={`shrink-0 object-contain [image-rendering:pixelated] ${className}`} />;
}

export function StatusChip({ status, fainted }: { status?: StatusKind; fainted: boolean }) {
  if (fainted) return <span className="rounded border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 text-[11px] font-bold text-rose-200">Desmaiado</span>;
  return status ? <span className="rounded border border-fuchsia-400/40 bg-fuchsia-500/15 px-1.5 py-0.5 text-[11px] font-bold text-fuchsia-200">{STATUS_INFO[status].emoji} {STATUS_INFO[status].label}</span> : null;
}

/** Ficha do mascote no modo: vida que persiste, estado alterado, atributos, tipos, personalidade e habilidade. */
export function MascotCard({ mascot, save, active = false, children }: { mascot: Mascot; save: Save; active?: boolean; children?: ReactNode }) {
  const max = leagueUnit(mascot).hp, share = hpOf(save, mascot.id), fainted = share <= 0, ability = getAbilityInfo(mascot.ability);
  return (
    <article className={`rounded-2xl border p-3 text-xs text-slate-300 ${active ? "border-emerald-300 bg-emerald-950/40" : fainted ? "border-rose-400/40 bg-rose-950/30" : "border-slate-700 bg-slate-950/60"}`}>
      <div className="flex items-start gap-3">
        <Sprite mascot={mascot} className={`h-16 w-16 ${fainted ? "opacity-40 grayscale" : ""}`} />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex items-baseline justify-between gap-2"><strong className="truncate text-sm text-white">{mascot.name}</strong><span className="shrink-0">Nv. {mascot.level}</span></p>
          <p className="flex flex-wrap items-center gap-1"><TypeBadges types={mascot.types} />{mascot.season && <span title={`Temporada ${mascot.season}`} className="rounded border border-slate-600 px-1 py-0.5 text-[11px] font-bold text-slate-300">T{mascot.season}</span>}<StatusChip status={save.status[mascot.id]} fainted={fainted} /></p>
          <p title={mascot.personality ? PERSONALITY_DESCRIPTION[mascot.personality] : undefined}>{mascot.personality ? PERSONALITY_LABEL[mascot.personality] ?? mascot.personality : "Sem personalidade"}, {getCombatRoleLabel(save.roles[mascot.id] ?? mascot.role)}</p>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"><span className={`block h-full transition-[width] ${share > 0.5 ? "bg-emerald-400" : share > 0.2 ? "bg-amber-400" : "bg-rose-500"}`} style={{ width: `${share * 100}%` }} /></span>
        <span className="tabular-nums">{Math.ceil(share * max)}/{max} HP</span>
      </div>
      <dl className="mt-2 grid grid-cols-5 gap-1 text-center">{STATS.map(([key, short, name]) => <div key={key} title={name} className="rounded-lg bg-white/5 py-1"><dt className="text-[10px] text-slate-400">{short}</dt><dd className="font-bold tabular-nums text-white">{mascot[key]}</dd></div>)}</dl>
      {ability && <details className="mt-2"><summary className="cursor-pointer list-none"><AbilityStateChip slug={mascot.ability} /></summary><p className="mt-1 text-slate-400">{describeAbilityAt(ability, mascot)}</p></details>}
      {mascot.sample && <p className="mt-1 text-center text-[11px] text-slate-400">Mascote de exemplo</p>}
      {children && <div className="mt-2 flex flex-wrap gap-1.5">{children}</div>}
    </article>
  );
}
