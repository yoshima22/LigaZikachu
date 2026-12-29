"use client";

import { useMemo, useState, useTransition } from "react";
import { Ban, ChevronLeft, ChevronRight, Download, Lock, RotateCw, Save, Shuffle, Undo2 } from "lucide-react";
import { toast } from "sonner";
import {
  colorsOf, DEFAULT_TRAINER, hasGroups, inGroup, isRequired, layersFor, randomTrainer, stylesIn, swatch,
  type Group, type Slot, type Trainer, type View,
} from "@/lib/trainer-creator/trainer";
import { canSee, canUse, type Rules } from "@/lib/trainer-creator/access";
import { GROUPS, styleLabel, TABS } from "@/lib/trainer-creator/labels";
import { saveTrainerAction } from "../actions";
import { downloadTrainer, TrainerCanvas, type Direction } from "@/components/trainer/trainer-canvas";

const VIEWS: { view: View; label: string }[] = [
  { view: "w", label: "Andando" },
  { view: "r", label: "Correndo" }, { view: "k", label: "Bicicleta" },
];
const COLOR: Record<string, string> = {
  black: "Preto", blue: "Azul", "light-blue": "Azul-claro", navy: "Azul-marinho", aqua: "Água", cyan: "Ciano", teal: "Verde-azulado", brown: "Marrom", beige: "Bege",
  blonde: "Loiro", platinum: "Platinado", honey: "Mel", chestnut: "Castanho-avermelhado", auburn: "Acaju", ginger: "Ruivo", green: "Verde", lime: "Verde-limão",
  pink: "Rosa", magenta: "Magenta", purple: "Roxo", lilac: "Lilás", violet: "Violeta", red: "Vermelho", wine: "Vinho", orange: "Laranja", yellow: "Amarelo",
  white: "Branco", grey: "Cinza", gold: "Dourado", silver: "Prateado", unico: "Original", dark: "Escuro", light: "Claro",
};
const SKIN: Record<string, string> = {
  porcelain: "Porcelana", pale: "Muito clara", light: "Clara", golden: "Dourada", medium: "Média", tan: "Bronzeada", brown: "Morena", dark: "Escura",
  deep: "Muito escura", ebony: "Ébano", green: "Verde", blue: "Azul", purple: "Roxa", grey: "Cinza",
};
// Cores originais do pacote que não estão na nossa paleta.
const CSS: Record<string, string> = {
  aqua: "#309098", cyan: "#45b3bd", gold: "#e3b43c", silver: "#c3c9d4", dark: "#33364a", light: "#e6e8f0", blonde: "#ecc566", ginger: "#d97a2b",
  unico: "conic-gradient(#e05850, #f8d850, #60b870, #6888e8, #9468cc, #e05850)",
};

const colorLabel = (slot: Slot, color: string) => (slot === "base" ? SKIN : COLOR)[color] ?? color;
const colorCss = (slot: Slot, color: string) => swatch(slot, color) ?? CSS[color] ?? "#94a3b8";
const PAGE_SIZE = 12;
// Nestas abas a cor faz parte do item: ao trocar de modelo, cada um começa na sua cor original.
const OWN_COLOR: Slot[] = ["face", "hat", "bag"];

const BUTTON = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 focus-visible:outline-2 focus-visible:outline-[#FFCB05]";
const ACTIVE = "!border-[#FFCB05] !bg-[#FFCB05]/15 !text-[#FFCB05]";

export function TrainerCreator({ initial, rules, owned: ownedKeys }: { initial: Trainer | null; rules: Rules; owned: string[] }) {
  const [trainer, setTrainer] = useState<Trainer>(initial ?? DEFAULT_TRAINER);
  const [saved, setSaved] = useState(initial);
  const [saving, startSaving] = useTransition();
  const [slot, setSlot] = useState<Slot>("base");
  const [view, setView] = useState<View>("w");
  const [direction, setDirection] = useState<Direction>(0);
  const [page, setPage] = useState(0);
  const [group, setGroup] = useState<Group | null>(null);
  const owned = useMemo(() => new Set(ownedKeys), [ownedKeys]);
  const visible = (target: Slot, from: Group | null) => stylesIn(target, from).filter((style) => canSee(rules, owned, target, style));
  const dirty = JSON.stringify(trainer) !== JSON.stringify(saved);

  const current = trainer[slot];
  const styles = visible(slot, group);
  const options = isRequired(slot) ? styles : [null, ...styles];
  const pages = Math.ceil(options.length / PAGE_SIZE);
  const colors = current ? colorsOf(slot, current.style) : [];
  const substituted = useMemo(() => layersFor(trainer, view).substituted, [trainer, view]);

  function colorFor(style: string) {
    const available = colorsOf(slot, style);
    if (current && (current.style === style || !OWN_COLOR.includes(slot)) && available.includes(current.color)) return current.color;
    return available[0];
  }
  function openSlot(next: Slot) {
    setSlot(next);
    // Abre na página da peça que está em uso.
    // Começa no grupo do corpo escolhido, a não ser que a peça em uso seja do outro.
    const own: Group = trainer.base?.style === "f" ? "f" : "m";
    const nextGroup = !trainer[next] || inGroup(next, trainer[next].style, own) ? own : own === "f" ? "m" : "f";
    setGroup(nextGroup);
    const list = visible(next, nextGroup);
    const index = trainer[next] ? list.indexOf(trainer[next].style) + (isRequired(next) ? 0 : 1) : 0;
    setPage(Math.max(0, Math.floor(index / PAGE_SIZE)));
    // A bolsa aparece melhor de costas; nas outras abas o personagem volta a olhar para a frente.
    setDirection(next === "bag" ? 3 : 0);
  }
  const save = () => startSaving(async () => {
    try {
      const result = await saveTrainerAction(trainer);
      if (!result.ok) { toast.error(result.error); return; }
      setSaved(result.trainer);
      toast.success("Personagem salvo na sua conta.");
    } catch {
      toast.error("Sem conexão. O personagem não foi salvo.");
    }
  });

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
      <section aria-label="Prévia" className="space-y-3 self-start rounded-2xl border border-slate-700 bg-slate-950/60 p-4 lg:sticky lg:top-20">
        <div className="relative flex h-72 items-end justify-center overflow-hidden rounded-xl bg-gradient-to-b from-sky-200 via-orange-50 to-emerald-100">
          <span aria-hidden className="absolute -inset-x-16 -bottom-24 h-44 rounded-[50%] border-t-4 border-white/50 bg-emerald-300/80" />
          <span aria-hidden className="absolute bottom-7 h-4 w-32 rounded-[50%] bg-emerald-900/20" />
          <TrainerCanvas trainer={trainer} view={view} direction={direction} animated label="Prévia do personagem" className="relative mb-7 h-64 w-64" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {VIEWS.map((entry) => (
            <button key={entry.view} type="button" aria-pressed={view === entry.view} onClick={() => setView(entry.view)} className={`${BUTTON} flex-1 px-2 ${view === entry.view ? ACTIVE : ""}`}>{entry.label}</button>
          ))}
        </div>
        <button type="button" onClick={() => setDirection(([1, 3, 0, 2] as const)[direction])} className={`${BUTTON} w-full`}><RotateCw size={14} /> Girar</button>
        {substituted && <p className="text-xs text-amber-300">Uma das peças não tem arte nesta pose; mostramos a mais parecida.</p>}
        <button type="button" disabled={saving || !dirty} onClick={save} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#FFCB05] px-3 py-2.5 text-sm font-bold text-[#1A1A2E] hover:bg-[#FFD700] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:bg-slate-800 disabled:text-slate-400">
          <Save size={15} /> {saving ? "Salvando..." : dirty ? "Salvar personagem" : "Salvo na conta"}
        </button>
        <div className="grid grid-cols-2 gap-1.5 border-t border-slate-800 pt-3">
          <button type="button" onClick={() => setTrainer(randomTrainer(Math.random, (target, style) => canUse(rules, owned, target, style)))} className={BUTTON}><Shuffle size={14} /> Aleatório</button>
          <button type="button" onClick={() => setTrainer(DEFAULT_TRAINER)} className={BUTTON}><Undo2 size={14} /> Recomeçar</button>
          <button type="button" onClick={() => void downloadTrainer(trainer)} className={`${BUTTON} col-span-2`}><Download size={14} /> Baixar imagem</button>
        </div>
      </section>

      <section aria-label="Peças" className="space-y-4 rounded-2xl border border-slate-700 bg-slate-950/60 p-4">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((tab) => (
            <button key={tab.slot} type="button" aria-pressed={slot === tab.slot} onClick={() => openSlot(tab.slot)} className={`${BUTTON} ${slot === tab.slot ? ACTIVE : ""}`}>{tab.label}</button>
          ))}
        </div>

        {current && (
          <div>
            <h2 className="mb-2 text-xs font-semibold text-slate-400">{slot === "base" ? "Tom de pele" : slot === "eyes" ? "Cor dos olhos" : "Cor"}: <span className="text-slate-100">{colorLabel(slot, current.color)}</span></h2>
            <div className="flex min-h-9 flex-wrap gap-2">
              {colors.map((color) => {
                const label = colorLabel(slot, color);
                return <button key={color} type="button" title={label} aria-label={label} aria-pressed={current.color === color} onClick={() => setTrainer({ ...trainer, [slot]: { ...current, color } })} style={{ background: colorCss(slot, color) }} className={`h-9 w-9 rounded-full border-2 border-slate-950 ring-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white ${current.color === color ? "ring-[#FFCB05]" : "ring-slate-700 hover:ring-slate-400"}`} />;
              })}
            </div>
          </div>
        )}

        {hasGroups(slot) && (
          <div role="group" aria-label="Grupo de peças" className="flex flex-wrap gap-1.5">
            {GROUPS.map((entry) => (
              <button key={entry.label} type="button" aria-pressed={group === entry.group} onClick={() => { setGroup(entry.group); setPage(0); }} className={`${BUTTON} ${group === entry.group ? ACTIVE : ""}`}>{entry.label}</button>
            ))}
          </div>
        )}
        {pages > 1 && (
          <nav aria-label="Páginas de peças" className="flex items-center justify-between gap-3">
            <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className={`${BUTTON} disabled:opacity-40`}><ChevronLeft size={14} /> Anterior</button>
            <span aria-live="polite" className="text-xs text-slate-300">Página {page + 1} de {pages}</span>
            <button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className={`${BUTTON} disabled:opacity-40`}>Próxima <ChevronRight size={14} /></button>
          </nav>
        )}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(146px,1fr))] gap-2">
          {options.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((style) => {
            if (!style) {
              return (
                <button key="none" type="button" aria-pressed={!current} onClick={() => setTrainer({ ...trainer, [slot]: null })} className={`${BUTTON} flex-col ${!current ? ACTIVE : ""}`}>
                  <span className="flex h-32 w-32 items-center justify-center text-slate-500"><Ban size={28} /></span>Nenhum
                </button>
              );
            }
            const pick = { style, color: colorFor(style) };
            // Tira da miniatura o que cobriria a peça que está sendo escolhida.
            const hidden = slot === "base" ? { ...DEFAULT_TRAINER, eyes: trainer.eyes } : slot === "eyes" ? { hair: null, face: null, hat: null } : slot === "hair" ? { hat: null } : slot === "bottom" ? { top: null } : null;
            const locked = !canUse(rules, owned, slot, style);
            return (
              <button key={style} type="button" aria-pressed={current?.style === style} aria-disabled={locked} onClick={() => (locked ? toast.info("Você ainda não adquiriu esta peça.") : setTrainer({ ...trainer, [slot]: pick }))} className={`${BUTTON} relative flex-col text-center ${current?.style === style ? ACTIVE : ""} ${locked ? "cursor-not-allowed" : ""}`}>
                <TrainerCanvas trainer={{ ...trainer, ...hidden, [slot]: pick }} direction={slot === "bag" ? 3 : 0} face={slot === "eyes" || slot === "face"} className={`h-32 w-32 rounded-md bg-slate-300 ${locked ? "opacity-45 grayscale" : ""}`} />
                {styleLabel(slot, style)}
                {locked && <span className="absolute left-1/2 top-[72px] flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-slate-950/90 px-2.5 py-1 text-[11px] text-amber-200"><Lock size={12} /> Não adquirido</span>}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
