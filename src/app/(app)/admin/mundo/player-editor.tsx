"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ITEMS, KEYS, MATERIALS, REGIONS, REGION_IDS } from "@/lib/world-map/content";
import { badgesIn, staminaAt, type Save } from "@/lib/world-map/game";
import { MAPS, isRevealed, nameOf } from "@/lib/world-map/map";
import type { VariantId } from "@/lib/world-map/play";
import type { Patch } from "@/lib/world-map/store";
import { editGameAction } from "./actions";
import { Amounts, Checks } from "./fields";
import { INPUT, MAIN, PLAIN } from "./styles";

const BOX = "space-y-3 rounded-2xl border border-slate-700 bg-slate-950/60 p-4";
type Draft = Required<Pick<Save, "at" | "coins" | "badges" | "keys" | "bag" | "chest" | "mats">>;
const KEYS_OF = ["at", "coins", "badges", "keys", "bag", "chest", "mats"] as const;
const order = (value: unknown) => JSON.stringify(value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)) : value);

export function PlayerEditor({ playerId, variant, save, now }: { playerId: string; variant: VariantId; save: Save; now: number }) {
  const start: Draft = { at: save.at, coins: save.coins, badges: save.badges, keys: save.keys, bag: save.bag, chest: save.chest, mats: save.mats };
  const [draft, setDraft] = useState(start), [fill, setFill] = useState(false), [saving, save_] = useTransition(), router = useRouter();
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((old) => ({ ...old, [key]: value }));
  const changed = KEYS_OF.filter((key) => order(draft[key]) !== order(start[key])), dirty = changed.length > 0 || fill;
  const submit = () => save_(async () => {
    const take = (from: Draft) => Object.fromEntries(changed.map((key) => [key, from[key]])) as Patch;
    const result = await editGameAction(playerId, variant, take(start), { ...take(draft), ...(fill && { stamina: true }) });
    if (!result.ok) { toast.error(result.error); return; }
    toast.success("Jogador atualizado. Ele vê a mudança ao voltar à aba do jogo ou na próxima jogada.");
    setFill(false);
    router.refresh();
  });
  return (
    <div className="space-y-4">
      <section className={BOX}>
        <h3 className="font-bold text-white">Lugar, moedas e stamina</h3>
        <label className="block text-xs text-slate-400">Está em
          <select value={draft.at} onChange={(event) => set("at", event.target.value)} className={`${INPUT} mt-1 block w-full`}>{REGION_IDS.map((region) => <optgroup key={region} label={REGIONS[region].name}>{[...MAPS[region].nodes].sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true })).map((node) => <option key={node.id} value={node.id}>{node.name}{isRevealed(node.id, badgesIn({ ...save, badges: draft.badges }, region)) ? "" : " (ainda na névoa)"}</option>)}</optgroup>)}</select>
        </label>
        {save.trip && <p className="text-xs text-amber-200">Está viajando, saiu de {nameOf(save.at)}. Mudar de lugar cancela a viagem.</p>}
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-xs text-slate-400">Moedas<input type="number" min={0} max={1000000} value={draft.coins} onChange={(event) => set("coins", Math.max(0, Math.floor(Number(event.target.value) || 0)))} className={`${INPUT} mt-1 block w-36`} /></label>
          <label className="flex min-h-10 items-center gap-2 text-sm text-slate-200"><input type="checkbox" checked={fill} onChange={(event) => setFill(event.target.checked)} className="h-4 w-4 accent-[#FFCB05]" /> Encher a stamina (agora {Math.floor(staminaAt(save, now))})</label>
        </div>
      </section>
      <section className={BOX}><h3 className="font-bold text-white">Insígnias</h3>{REGION_IDS.map((region) => <div key={region}><h4 className="text-xs font-semibold text-slate-400">{REGIONS[region].name}</h4><Checks names={Object.fromEntries(REGIONS[region].gyms.map((gym) => [gym.id, gym.name]))} value={draft.badges} onChange={(value) => set("badges", value)} /></div>)}</section>
      <section className={BOX}><h3 className="font-bold text-white">Itens-chave</h3><Checks names={KEYS} value={draft.keys} onChange={(value) => set("keys", value as Draft["keys"])} /></section>
      <section className={BOX}><h3 className="font-bold text-white">Mochila</h3><Amounts label="Mochila" names={ITEMS} value={draft.bag} onChange={(value) => set("bag", value)} /></section>
      <section className={BOX}><h3 className="font-bold text-white">Baú</h3><Amounts label="Baú" names={ITEMS} value={draft.chest} onChange={(value) => set("chest", value)} /></section>
      <section className={BOX}><h3 className="font-bold text-white">Materiais</h3><Amounts label="Materiais" names={MATERIALS} value={draft.mats} onChange={(value) => set("mats", value)} /></section>
      <div className="sticky bottom-3 flex gap-2 rounded-2xl border border-slate-700 bg-slate-950/95 p-3"><button type="button" disabled={!dirty || saving} onClick={submit} className={MAIN}>{saving ? "Salvando…" : "Salvar mudanças"}</button><button type="button" disabled={!dirty || saving} onClick={() => { setDraft(start); setFill(false); }} className={PLAIN}>Desfazer</button></div>
    </div>
  );
}
