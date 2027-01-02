"use client";

import { useMemo, useState } from "react";

/**
 * Filtro por temporada para listas de mascotes. Devolve a lista filtrada e o seletor,
 * que some quando todos são da mesma temporada (nada para separar).
 */
export function useSeasonFilter<T extends { season?: number | null }>(mascots: T[], { onChange, className = "" }: { onChange?: () => void; className?: string } = {}) {
  const [value, setValue] = useState(0);
  const seasons = useMemo(() => [...new Set(mascots.map((m) => m.season ?? 1))].sort((a, b) => b - a), [mascots]);
  const active = seasons.includes(value) ? value : 0;
  const filtered = useMemo(() => (active ? mascots.filter((m) => (m.season ?? 1) === active) : mascots), [mascots, active]);
  const select = seasons.length < 2 ? null : (
    <select aria-label="Filtrar por temporada" value={active} onChange={(event) => { setValue(Number(event.target.value)); onChange?.(); }} className={className}>
      <option value={0}>Temporada: todas</option>
      {seasons.map((season) => <option key={season} value={season}>Temporada {season}</option>)}
    </select>
  );
  return [filtered, select] as const;
}
