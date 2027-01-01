"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Brain, Coins, Crown, Ear, Eye, Flag, Footprints, FlaskConical, Lightbulb, Megaphone, Minus, Plus, Shield, Signpost, SprayCan, StickyNote, Ticket, Tornado, Volume2, Wind, type LucideIcon } from "lucide-react";
import { BATTLE_TIMES_BRT, LEAGUE_ITEMS, type LeagueItemDef } from "../constants";
import { buyLeagueItemAction, selectBattleItemsAction } from "../actions";
import type { PlayerDayGame } from "@/components/league/player-day-games";

const ICONS: Record<string, LucideIcon> = {
  CAPTAIN_BAND: Crown, FORMATION_WHISTLE: Megaphone, BENCH_SHIELD: Shield, CHEER_FLAG: Flag,
  ENGUICA_STRATEGY: Brain, ANALYSIS_LANTERN: Lightbulb, ROUND_BOOTS: Footprints, LOCKER_TONIC: FlaskConical,
  CONFUSION_SPRAY: SprayCan, WRONG_SIGN: Signpost, ANNOYING_WHISTLE: Ear, FIELD_SAND: Tornado,
  EVIL_EYE: Eye, CROWD_NOISE: Volume2, EMBARRASSING_TAPE: StickyNote, PROVOCATION_TICKET: Ticket,
};
const FILTERS = [["ALL", "Todos"], ["OWNED", "Meus itens"], ["POSITIVE", "Ajudam meu time"], ["NEGATIVE", "Atrapalham o rival"]] as const;
const zc = (n: number) => `${n.toLocaleString("pt-BR")} ZC`;
const itemOf = (type: string) => LEAGUE_ITEMS.find((i) => i.type === type);

function ItemIcon({ item, size = 20 }: { item: LeagueItemDef; size?: number }) {
  const Icon = ICONS[item.effectCode] ?? Wind;
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-xl ${size > 18 ? "h-11 w-11" : "h-8 w-8"} ${item.effectType === "POSITIVE" ? "bg-emerald-400/15 text-emerald-300" : "bg-rose-400/15 text-rose-300"}`}><Icon size={size} /></span>;
}

export function ItemsTab({ leagueId, balance, inventory, equipped, games, refresh }: {
  leagueId: string | null;
  balance: number;
  inventory: { type: string; quantity: number }[];
  equipped: { battleSlot: number; effectType: string }[];
  games: PlayerDayGame[];
  refresh: () => void;
}) {
  const [pending, start] = useTransition();
  const done = (slot: number) => { const g = games.find((x) => x.slot === slot); return Boolean(g && g.status !== "SCHEDULED"); };
  const [slot, setSlot] = useState(() => [1, 2, 3].find((s) => !done(s)) ?? 1);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("ALL");
  const [confirming, setConfirming] = useState<string | null>(null);

  // A confirmação de compra some sozinha, para um toque atrasado não gastar ZC.
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(null), 4000);
    return () => clearTimeout(t);
  }, [confirming]);

  const owned = (type: string) => inventory.find((i) => i.type === type)?.quantity ?? 0;
  const inSlot = (s: number) => equipped.filter((i) => i.battleSlot === s).map((i) => i.effectType);
  const current = inSlot(slot);
  const canEdit = Boolean(leagueId) && !done(slot);

  const equip = (s: number, types: string[], message: string) => start(async () => {
    const res = await selectBattleItemsAction(leagueId!, s, types);
    if ("error" in res) { toast.error(res.error); return; }
    toast.success(message);
    refresh();
  });
  const buy = (item: LeagueItemDef) => {
    if (confirming !== item.type) { setConfirming(item.type); return; }
    setConfirming(null);
    start(async () => {
      const res = await buyLeagueItemAction(item.type);
      if ("error" in res) { toast.error(res.error); return; }
      toast.success(`${item.name} comprado. Agora é só equipar.`);
      refresh();
    });
  };

  const visible = LEAGUE_ITEMS.filter((i) => filter === "ALL" || (filter === "OWNED" ? owned(i.type) > 0 || current.includes(i.type) : i.effectType === filter));

  return (
    <div className="space-y-5" aria-busy={pending}>
      <section aria-labelledby="equipar" className="rounded-2xl border border-slate-700/60 bg-[#0e1322] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="equipar" className="text-base font-black text-white">Itens dos combates de hoje</h2>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFCB05]/15 px-3 py-1 text-sm font-black text-[#FFCB05]"><Coins size={15} aria-hidden /> {zc(balance)}</span>
        </div>
        <p className="mt-1 text-xs text-slate-400">Escolha um combate e equipe até 2 itens. Cada item só é gasto quando a luta acontece.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {[1, 2, 3].map((s) => {
            const game = games.find((g) => g.slot === s);
            const types = inSlot(s);
            const active = s === slot;
            return (
              <div key={s} className={`rounded-2xl border p-3 transition-colors ${active ? "border-[#FFCB05] bg-[#FFCB05]/[0.07]" : "border-slate-700/70 bg-slate-950/40"}`}>
                <button onClick={() => setSlot(s)} aria-pressed={active} className="flex w-full items-center justify-between gap-2 text-left">
                  <span className="min-w-0">
                    <span className="block text-sm font-black text-white">{BATTLE_TIMES_BRT[s - 1]}</span>
                    <span className="block truncate text-xs text-slate-400">{game?.opponentName ? `contra ${game.opponentName}` : game?.status === "BYE" ? "folga" : "rival a definir"}</span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${done(s) ? "bg-slate-700/60 text-slate-300" : active ? "bg-[#FFCB05] text-[#1A1A2E]" : "bg-white/10 text-slate-200"}`}>{done(s) ? "Encerrado" : active ? "Equipando" : "Escolher"}</span>
                </button>
                <div className="mt-3 space-y-2">
                  {[0, 1].map((i) => {
                    const item = types[i] ? itemOf(types[i]) : undefined;
                    return item ? (
                      <div key={i} className="flex min-h-12 items-center gap-2 rounded-xl bg-white/[0.06] p-2">
                        <ItemIcon item={item} size={16} />
                        <span className="min-w-0 flex-1 text-xs font-bold leading-tight text-slate-100">{item.name}</span>
                        {leagueId && !done(s) && <button disabled={pending} onClick={() => equip(s, types.filter((t) => t !== item.type), `${item.name} voltou para a mochila.`)} aria-label={`Retirar ${item.name}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-white/10 disabled:opacity-40"><Minus size={16} /></button>}
                      </div>
                    ) : (
                      <button key={i} onClick={() => setSlot(s)} disabled={done(s)} className="flex min-h-12 w-full items-center justify-center rounded-xl border border-dashed border-slate-600/70 text-xs text-slate-400 enabled:hover:border-slate-400 enabled:hover:text-slate-200">{done(s) ? "Sem item" : "Espaço livre"}</button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="mochila" className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="mochila" className="text-base font-black text-white">Mochila e loja</h2>
          <div role="group" aria-label="Filtrar itens" className="flex gap-1.5 overflow-x-auto pb-1">
            {FILTERS.map(([id, label]) => <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${filter === id ? "bg-white text-slate-900" : "bg-white/[0.07] text-slate-300 hover:bg-white/15"}`}>{label}</button>)}
          </div>
        </div>
        {visible.length === 0 && <p className="rounded-2xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">Sua mochila está vazia. Veja em “Todos” o que dá para comprar.</p>}
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => {
            const qty = owned(item.type);
            const isOn = current.includes(item.type);
            const missing = item.price - balance;
            return (
              <li key={item.type} className={`flex flex-col rounded-2xl border p-3.5 ${isOn ? "border-[#FFCB05]/70 bg-[#FFCB05]/[0.06]" : "border-slate-700/60 bg-[#0e1322]"}`}>
                <div className="flex items-start gap-3">
                  <ItemIcon item={item} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold leading-tight text-white">{item.name}</p>
                    <p className={`mt-0.5 text-[11px] font-semibold ${item.effectType === "POSITIVE" ? "text-emerald-300" : "text-rose-300"}`}>{item.effectType === "POSITIVE" ? "Ajuda seu time" : "Atrapalha o rival"}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${qty > 0 ? "bg-white/15 text-white" : "text-slate-500"}`} aria-label={`${qty} na mochila`}>×{qty}</span>
                </div>
                <p className="mb-3 mt-2.5 flex-1 text-xs leading-relaxed text-slate-300">{item.effect}.</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => equip(slot, isOn ? current.filter((t) => t !== item.type) : [...current, item.type], isOn ? `${item.name} voltou para a mochila.` : `${item.name} equipado para as ${BATTLE_TIMES_BRT[slot - 1]}.`)}
                    disabled={pending || !canEdit || (!isOn && (qty === 0 || current.length >= 2))}
                    className={`inline-flex min-h-10 items-center justify-center gap-1 rounded-xl px-2 text-xs font-bold disabled:bg-white/[0.04] disabled:text-slate-500 ${isOn ? "bg-white/15 text-white hover:bg-white/25" : "bg-[#FFCB05] text-[#1A1A2E] hover:bg-[#ffd83d]"}`}
                  >
                    {isOn ? <><Minus size={14} aria-hidden /> Retirar</> : qty > 0 && current.length >= 2 ? "Combate cheio" : <><Plus size={14} aria-hidden /> Equipar</>}
                  </button>
                  <button onClick={() => buy(item)} disabled={pending || missing > 0} className={`min-h-10 rounded-xl border px-2 text-xs font-bold disabled:border-transparent disabled:text-slate-500 ${confirming === item.type ? "border-emerald-400 bg-emerald-400/20 text-emerald-200" : "border-[#FFCB05]/40 text-[#FFCB05] hover:bg-[#FFCB05]/10"}`}>
                    {missing > 0 ? `Faltam ${zc(missing)}` : confirming === item.type ? "Confirmar compra" : `Comprar ${zc(item.price)}`}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
