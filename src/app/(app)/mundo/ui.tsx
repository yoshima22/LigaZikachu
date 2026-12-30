import { MapPin } from "lucide-react";
import { nameOf } from "@/lib/world-map/map";

export const BUTTON = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-50";
export const MAIN_BUTTON = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-emerald-300 px-4 text-sm font-bold text-slate-950 hover:bg-emerald-200 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-300";
export const CARD = "rounded-xl border border-slate-700 bg-slate-950/60 p-4";
export const FIELD = "min-h-10 rounded-lg border border-slate-700 bg-slate-900 px-2 text-slate-100";

export function duration(minutes: number) {
  const seconds = Math.max(0, Math.ceil(minutes * 60)), hours = Math.floor(seconds / 3600);
  if (hours) return `${hours}h ${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}min`;
  return `${Math.floor(seconds / 60)}min${seconds % 60 ? ` ${String(seconds % 60).padStart(2, "0")}s` : ""}`;
}
export const plural = (amount: number, one: string, many: string) => `${amount} ${amount === 1 ? one : many}`;

/** Nome de um local que leva a câmera do mapa até ele. */
export function PlaceLink({ id, label, onLocate }: { id: string; label?: string; onLocate: (id: string) => void }) {
  return <button type="button" onClick={() => onLocate(id)} title={`Mostrar ${nameOf(id)} no mapa`} className="inline font-semibold text-cyan-200 underline underline-offset-2 hover:text-cyan-100"><MapPin size={12} className="mr-0.5 inline" aria-hidden />{label ?? nameOf(id)}</button>;
}

const CLOCK = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
export const clock = (time: number) => CLOCK.format(Math.round(time / 60_000) * 60_000);
/** Hora do dia em Brasília, para a luz do cenário. */
export const hourAt = (now: number) => new Date(now - 3 * 3_600_000).getUTCHours();
/** "a, b ou c". */
export const either = (list: string[]) => new Intl.ListFormat("pt-BR", { type: "disjunction" }).format(list);
