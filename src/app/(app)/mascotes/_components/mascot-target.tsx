"use client";

import { PERSONALITY_LABEL, getPokemonName, shortMascotCode } from "@/lib/mascot-data";
import { getHatchedEggLabel } from "@/lib/egg-origin";
import { mascotOriginIcon } from "@/lib/mascot-origin-icons";
import { getMegaStoneForMegaPokemon } from "@/lib/mega-evolution";
import { getMascotImageRendering, getPreferredSpriteUrl, type PlayerSpritePreferences } from "@/lib/sprite-preferences";
import { BUFF_DISPLAY } from "./mascot-card";

/** Mascote que pode receber um item (vem da página ou da busca). */
export interface MascotTarget {
  id: string; name: string; pokemonId: number; level: number; isEquipped: boolean; isFavorite: boolean;
  arenaState?: string;
  restingUntil?: Date | string | null;
  hatchedFromEggType?: string | null; hatchedFromEggOrigin?: string | null;
  proteinDoses?: number;
  activeBuffTypes?: string[];
  diseasedAt?: Date | string | null;
  hiddenAbilityUnlocked?: boolean;
  personality: string;
  isShiny: boolean;
  statForce: number; statAgility: number; statCharisma: number; statInstinct: number; statVitality: number;
}

const STATS = [
  ["💪", "Força", "statForce"], ["💨", "Agilidade", "statAgility"], ["✨", "Carisma", "statCharisma"],
  ["🧠", "Instinto", "statInstinct"], ["❤️", "Vitalidade", "statVitality"],
] as const;

export function MascotCode({ id }: { id: string }) {
  return <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FFCB05]" title="Código único do mascote">#{shortMascotCode(id)}</span>;
}

export function MascotSprite({ mascot, spritePreferences, className }: { mascot: MascotTarget; spritePreferences?: PlayerSpritePreferences | null; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={getPreferredSpriteUrl(mascot.pokemonId, spritePreferences, { shiny: mascot.isShiny })} alt="" loading="lazy" className={`shrink-0 object-contain ${className}`} style={{ imageRendering: getMascotImageRendering(mascot.pokemonId) }} />;
}

function conditions(m: MascotTarget): string[] {
  const resting = m.restingUntil ? new Date(m.restingUntil).getTime() > Date.now() : false;
  return [
    m.diseasedAt && "🤢 Doente",
    m.arenaState === "INJURED" && "🩹 Ferido",
    m.arenaState === "ARENA" && "⚔️ Na Arena Z",
    resting && "💤 Em repouso",
  ].filter((c): c is string => Boolean(c));
}

function attachedItems(m: MascotTarget) {
  const counts = new Map<string, number>();
  for (const type of m.activeBuffTypes ?? []) counts.set(type, (counts.get(type) ?? 0) + 1);
  const items = [...counts].map(([type, quantity]) => ({ key: type, emoji: BUFF_DISPLAY[type]?.emoji ?? "✨", label: BUFF_DISPLAY[type]?.label ?? type.replaceAll("_", " "), quantity }));
  const stone = getMegaStoneForMegaPokemon(m.pokemonId);
  if (stone) items.push({ key: "MEGA_STONE", emoji: "💎", label: stone.stoneName, quantity: 1 });
  return items;
}

export function MascotTargetDetails({ mascot, spritePreferences }: { mascot: MascotTarget; spritePreferences?: PlayerSpritePreferences | null }) {
  const species = getPokemonName(mascot.pokemonId);
  const origin = getHatchedEggLabel(mascot.hatchedFromEggType, mascot.hatchedFromEggOrigin);
  const originIcon = mascotOriginIcon(mascot.hatchedFromEggType, mascot.hatchedFromEggOrigin);
  const items = attachedItems(mascot);
  const box = "rounded-xl border border-border bg-slate-900/60 p-3";
  const label = "text-[10px] font-bold uppercase tracking-wider text-slate-500";
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-4 rounded-2xl border border-[#FFCB05]/30 bg-gradient-to-r from-[#FFCB05]/10 to-transparent p-3">
        <MascotSprite mascot={mascot} spritePreferences={spritePreferences} className="h-24 w-24" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex flex-wrap items-center gap-2"><b className="text-lg leading-tight text-white">{mascot.name}</b><MascotCode id={mascot.id} /></p>
          <p className="text-xs text-slate-400">
            {mascot.name !== species && `${species} · `}<b className="text-slate-200">Nível {mascot.level}</b>{mascot.isShiny && " · ✨ Shiny"}{mascot.isEquipped ? " · ★ Companheiro" : mascot.isFavorite ? " · ☆ Favorito" : ""}
          </p>
          {conditions(mascot).map((c) => <span key={c} className="mr-1 inline-block rounded-full border border-red-400/30 bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold text-red-200">{c}</span>)}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className={box}><p className={label}>Personalidade</p><p className="mt-1 text-sm font-semibold text-slate-100">{PERSONALITY_LABEL[mascot.personality] ?? mascot.personality}</p></div>
        <div className={box}>
          <p className={label}>Origem</p>
          <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {originIcon && <img src={originIcon.url} alt="" className="h-5 w-5 shrink-0 object-contain" />}
            {origin ?? "Sem registro"}
          </p>
        </div>
      </div>
      <div className={box}>
        <p className={label}>Status</p>
        <dl className="mt-2 grid grid-cols-5 gap-1 text-center">
          {STATS.map(([emoji, name, key]) => <div key={key}><dt className="truncate text-[10px] text-slate-400"><span aria-hidden>{emoji}</span><span className="sr-only sm:not-sr-only"> {name}</span></dt><dd className="text-sm font-black tabular-nums text-white">{mascot[key]}</dd></div>)}
        </dl>
      </div>
      <div className={box}>
        <p className={label}>Itens anexados</p>
        {items.length ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {items.map((i) => <li key={i.key} className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-200">{i.emoji} {i.label}{i.quantity > 1 && <b className="text-[#FFCB05]"> ×{i.quantity}</b>}</li>)}
          </ul>
        ) : <p className="mt-1 text-xs text-slate-500">Nenhum</p>}
      </div>
    </div>
  );
}
