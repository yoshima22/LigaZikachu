"use client";

import { useState, useTransition } from "react";
import { Check, EyeOff, Lock, LockOpen } from "lucide-react";
import { toast } from "sonner";
import { accessOf, canLock, pieceKey, type Access, type Rules } from "@/lib/trainer-creator/access";
import { GROUPS, styleLabel, TABS } from "@/lib/trainer-creator/labels";
import { colorsOf, DEFAULT_TRAINER, hasGroups, inGroup, stylesIn, type Group, type Slot } from "@/lib/trainer-creator/trainer";
import { setAccessAction, setOwnedAction } from "../actions";
import { TrainerCanvas } from "@/components/trainer/trainer-canvas";

const BUTTON = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 focus-visible:outline-2 focus-visible:outline-[#FFCB05] disabled:opacity-40";
const ACTIVE = "!border-[#FFCB05] !bg-[#FFCB05]/15 !text-[#FFCB05]";
const ACCESS: Record<Access, { label: string; action: string; icon: typeof Lock; className: string }> = {
  free: { label: "Grátis", action: "Deixar grátis", icon: LockOpen, className: "text-emerald-300" },
  locked: { label: "Com cadeado", action: "Bloquear com cadeado", icon: Lock, className: "text-amber-300" },
  hidden: { label: "Escondida", action: "Bloquear e esconder", icon: EyeOff, className: "text-rose-300" },
};
const ACCESSES = Object.keys(ACCESS) as Access[];

export function PieceControl({ rules: initialRules, player, owned: initialOwned }: { rules: Rules; player: { id: string; displayName: string } | null; owned: string[] }) {
  const [rules, setRules] = useState(initialRules);
  const [owned, setOwned] = useState(() => new Set(initialOwned));
  const [slot, setSlot] = useState<Slot>("hair");
  const [group, setGroup] = useState<Group | null>(null);
  const [filter, setFilter] = useState<Access | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [pending, start] = useTransition();

  const lockable = stylesIn(slot, group).filter((style) => canLock(slot, style));
  const shown = lockable.filter((style) => !filter || accessOf(rules, slot, style) === filter);
  const reset = () => setSelected(new Set());
  const toggle = (key: string) => setSelected((old) => { const next = new Set(old); if (!next.delete(key)) next.add(key); return next; });

  const run = (job: () => Promise<{ ok: true } | { ok: false; error: string }>, message: string) => start(async () => {
    try {
      const result = await job();
      if (!result.ok) { toast.error(result.error); return; }
      reset();
      toast.success(message);
    } catch {
      toast.error("Sem conexão. Nada foi alterado.");
    }
  });
  const applyAccess = (access: Access) => run(async () => {
    const result = await setAccessAction([...selected], access);
    if (result.ok) setRules(result.rules);
    return result;
  }, "Peças atualizadas.");
  const applyOwned = (owns: boolean) => run(async () => {
    const result = await setOwnedAction(player!.id, [...selected], owns);
    if (result.ok) setOwned(new Set(result.owned));
    return result;
  }, owns ? "Peças entregues ao jogador." : "Peças retiradas do jogador.");

  return (
    <section aria-label="Peças" className="space-y-4 rounded-2xl border border-slate-700 bg-slate-950/60 p-4">
      <div className="flex flex-wrap gap-1.5">
        {TABS.filter((tab) => tab.slot !== "base").map((tab) => (
          <button key={tab.slot} type="button" aria-pressed={slot === tab.slot} onClick={() => { setSlot(tab.slot); reset(); }} className={`${BUTTON} ${slot === tab.slot ? ACTIVE : ""}`}>{tab.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {hasGroups(slot) && (
          <div role="group" aria-label="Grupo de peças" className="flex flex-wrap gap-1.5">
            {GROUPS.map((entry) => <button key={entry.label} type="button" aria-pressed={group === entry.group} onClick={() => { setGroup(entry.group); reset(); }} className={`${BUTTON} ${group === entry.group ? ACTIVE : ""}`}>{entry.label}</button>)}
          </div>
        )}
        <div role="group" aria-label="Situação" className="flex flex-wrap gap-1.5">
          {([null, ...ACCESSES] as const).map((access) => (
            <button key={access ?? "all"} type="button" aria-pressed={filter === access} onClick={() => { setFilter(access); reset(); }} className={`${BUTTON} ${filter === access ? ACTIVE : ""}`}>
              {access ? ACCESS[access].label : "Qualquer situação"} ({access ? lockable.filter((style) => accessOf(rules, slot, style) === access).length : lockable.length})
            </button>
          ))}
        </div>
      </div>

      <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 p-3">
        <span aria-live="polite" className="mr-auto text-xs text-slate-300">{selected.size ? `${selected.size} selecionada(s)` : "Clique nas peças para selecionar"}</span>
        <button type="button" disabled={!shown.length} onClick={() => (selected.size ? reset() : setSelected(new Set(shown.map((style) => pieceKey(slot, style)))))} className={BUTTON}>{selected.size ? "Limpar seleção" : `Selecionar as ${shown.length}`}</button>
        {player ? (
          <>
            <button type="button" disabled={pending || !selected.size} onClick={() => applyOwned(true)} className={`${BUTTON} text-emerald-300`}><Check size={14} /> Dar ao jogador</button>
            <button type="button" disabled={pending || !selected.size} onClick={() => applyOwned(false)} className={`${BUTTON} text-rose-300`}>Retirar do jogador</button>
          </>
        ) : ACCESSES.map((access) => {
          const { action, icon: Icon, className } = ACCESS[access];
          return <button key={access} type="button" disabled={pending || !selected.size} onClick={() => applyAccess(access)} className={`${BUTTON} ${className}`}><Icon size={14} /> {action}</button>;
        })}
      </div>

      {!shown.length && <p className="py-8 text-center text-sm text-slate-400">Nenhuma peça nesta situação.</p>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
        {shown.map((style) => {
          const key = pieceKey(slot, style), { label, icon: Icon, className } = ACCESS[accessOf(rules, slot, style)];
          const body = { style: slot !== "hair" && hasGroups(slot) && !inGroup(slot, style, "m") ? "f" : "m", color: "light" };
          return (
            <button key={key} type="button" aria-pressed={selected.has(key)} onClick={() => toggle(key)} className={`${BUTTON} flex-col text-center ${selected.has(key) ? ACTIVE : ""}`}>
              <TrainerCanvas trainer={{ ...DEFAULT_TRAINER, base: body, [slot]: { style, color: colorsOf(slot, style)[0] } }} direction={slot === "bag" ? 3 : 0} face={slot === "eyes" || slot === "face"} className="h-24 w-24 rounded-md bg-slate-300" />
              {styleLabel(slot, style)}
              <span className={`inline-flex items-center gap-1 text-[11px] ${className}`}><Icon size={12} /> {label}</span>
              {player && (owned.has(key) || accessOf(rules, slot, style) !== "free") && <span className={`text-[11px] ${owned.has(key) ? "text-emerald-300" : "text-slate-500"}`}>{owned.has(key) ? "Adquirida" : "Não adquirida"}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
