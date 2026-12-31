"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ITEMS, KEYS } from "@/lib/world-map/content";
import { FIELDS, TABS, cleanValue, type Field, type Overrides, type Tab, type Value } from "@/lib/world-map/edit";
import { editContentAction } from "./actions";
import { Amounts, Checks } from "./fields";
import { INPUT, MAIN, PLAIN } from "./styles";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const SHOWN = 60;

function Editor({ field, value, onChange }: { field: Field; value: Value; onChange: (value: Value) => void }) {
  switch (field.kind) {
    case "text": return String(field.original).length > 60 ? <textarea id={field.key} rows={3} maxLength={field.max} value={String(value)} onChange={(event) => onChange(event.target.value)} className={`${INPUT} w-full`} /> : <input id={field.key} maxLength={field.max} value={String(value)} onChange={(event) => onChange(event.target.value)} className={`${INPUT} w-full`} />;
    case "number": return <input id={field.key} type="number" step="any" min={field.min} max={field.max} value={Number.isNaN(value) ? "" : Number(value)} onChange={(event) => onChange(event.target.valueAsNumber)} className={`${INPUT} w-36`} />;
    case "percent": return <span className="flex items-center gap-2 text-sm text-slate-300"><input id={field.key} type="number" step="any" min={field.min * 100} max={field.max * 100} value={Number.isNaN(value) ? "" : Math.round(Number(value) * 10000) / 100} onChange={(event) => onChange(event.target.valueAsNumber / 100)} className={`${INPUT} w-28`} /> %</span>;
    case "items": case "keys": return <Checks names={field.kind === "items" ? ITEMS : KEYS} value={value as string[]} onChange={onChange} />;
    case "weights": return <Amounts label={field.label} names={ITEMS} value={value as Record<string, number>} max={field.max} onChange={onChange} />;
  }
}

/** Todos os textos, preços e chances do modo. Só o que muda é salvo; o resto segue o original. */
export function ContentEditor({ saved }: { saved: Overrides }) {
  const [tab, setTab] = useState<Tab>("lugares"), [group, setGroup] = useState(""), [search, setSearch] = useState(""), [onlyChanged, setOnly] = useState(false);
  const [draft, setDraft] = useState<Overrides>({}), [saving, start] = useTransition(), router = useRouter();
  const groups = useMemo(() => [...new Set(FIELDS.filter((field) => field.tab === tab).map((field) => field.group))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })), [tab]);
  const valueOf = (field: Field) => draft[field.key] ?? saved[field.key] ?? field.original;
  const words = plain(search.trim()), inTab = FIELDS.filter((field) => field.tab === tab);
  const found = onlyChanged ? FIELDS.filter((field) => field.key in saved || field.key in draft) : words ? inTab.filter((field) => { const text = plain(`${field.group} ${field.label} ${field.kind === "text" ? valueOf(field) : ""}`); return words.split(/\s+/).every((word) => text.includes(word)); }) : inTab.filter((field) => field.group === (groups.includes(group) ? group : groups[0]));
  const pending = Object.keys(draft), bad = FIELDS.find((field) => field.key in draft && cleanValue(field, draft[field.key]) === null);
  const change = (field: Field, value: Value) => setDraft((old) => { const next = { ...old }; if (same(value, saved[field.key] ?? field.original)) delete next[field.key]; else next[field.key] = value; return next; });
  const submit = () => start(async () => {
    const result = await editContentAction(Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, same(value, FIELDS.find((field) => field.key === key)?.original) ? null : value])));
    if (!result.ok) { toast.error(result.error); return; }
    toast.success("Salvo. Quem estiver jogando vê os textos novos ao recarregar a página.");
    setDraft({});
    router.refresh();
  });
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="O que editar" className="flex flex-wrap gap-1.5">{(Object.keys(TABS) as Tab[]).map((id) => <button key={id} type="button" role="tab" aria-selected={!onlyChanged && tab === id} onClick={() => { setTab(id); setOnly(false); setSearch(""); }} className={`${PLAIN} ${!onlyChanged && tab === id ? "!border-[#FFCB05] !text-[#FFCB05]" : ""}`}>{TABS[id]}</button>)}
        <button type="button" role="tab" aria-selected={onlyChanged} onClick={() => setOnly(true)} className={`${PLAIN} ${onlyChanged ? "!border-[#FFCB05] !text-[#FFCB05]" : ""}`}>Já alterados ({Object.keys(saved).length})</button></div>
      {!onlyChanged && <div className="flex flex-wrap gap-3">
        <label className="min-w-56 flex-1 text-xs text-slate-400">Escolha<select value={groups.includes(group) ? group : groups[0]} onChange={(event) => { setGroup(event.target.value); setSearch(""); }} className={`${INPUT} mt-1 block w-full`}>{groups.map((name) => <option key={name}>{name}</option>)}</select></label>
        <label className="min-w-56 flex-1 text-xs text-slate-400">Ou procure por nome ou texto<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ex.: Lenhador, Poção, Rota 1" className={`${INPUT} mt-1 block w-full`} /></label>
      </div>}
      {!found.length && <p className="text-sm text-slate-400">{onlyChanged ? "Nada foi alterado ainda." : "Nada encontrado."}</p>}
      <ul className="space-y-3">{found.slice(0, SHOWN).map((field) => { const value = valueOf(field), changed = !same(value, field.original); return (
        <li key={field.key} className={`rounded-2xl border bg-slate-950/60 p-4 ${field.key in draft ? "border-[#FFCB05]/60" : "border-slate-700"}`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><label htmlFor={field.key} className="text-sm font-semibold text-slate-100">{(words || onlyChanged) && <span className="font-normal text-slate-400">{field.group}: </span>}{field.label}</label>{changed && <button type="button" onClick={() => change(field, field.original)} className="text-xs text-cyan-200 underline">Voltar ao original</button>}</div>
          <Editor field={field} value={value} onChange={(next) => change(field, next)} />
          {changed && field.kind === "text" && <p className="mt-2 text-xs text-slate-500">Original: {String(field.original)}</p>}
        </li>); })}</ul>
      {found.length > SHOWN && <p className="text-xs text-slate-400">Mostrando {SHOWN} de {found.length}. Refine a busca para ver o resto.</p>}
      {pending.length > 0 && <div className="sticky bottom-3 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-700 bg-slate-950/95 p-3"><button type="button" disabled={saving || Boolean(bad)} onClick={submit} className={MAIN}>{saving ? "Salvando…" : `Salvar ${pending.length} ${pending.length === 1 ? "mudança" : "mudanças"}`}</button><button type="button" disabled={saving} onClick={() => setDraft({})} className={PLAIN}>Desfazer</button>{bad && <span role="alert" className="text-xs text-amber-200">Confira “{bad.label}”: {bad.kind === "text" ? `escreva até ${bad.max} letras` : bad.kind === "percent" ? `use de ${bad.min * 100} a ${bad.max * 100}%` : `use de ${bad.min} a ${bad.max}`}.</span>}</div>}
    </div>
  );
}
