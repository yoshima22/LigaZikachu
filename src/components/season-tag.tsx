/** Tag T1/T2 de mascotes e ovos. */
export function SeasonTag({ season, className = "" }: { season?: number | null; className?: string }) {
  return (
    <span
      className={`rounded-md border border-sky-400/40 bg-slate-950/90 px-1 py-px font-mono text-[9px] font-bold leading-none text-sky-300 select-none ${className}`}
      title={`Temporada ${season ?? 1}`}
    >
      T{season ?? 1}
    </span>
  );
}
