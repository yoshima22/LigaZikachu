"use client";

import { useState } from "react";
import { iconUrl } from "@/lib/world-map/content";
import { INPUT } from "./styles";

type Names = Record<string, { name: string } | string>;
const nameIn = (names: Names, id: string) => { const item = names[id]; return typeof item === "string" ? item : item?.name ?? id; };

/** Quantidade de cada item. O que chega a zero sai da lista. */
export function Amounts({ label, names, value, max = 999, onChange }: { label: string; names: Names; value: Partial<Record<string, number>>; max?: number; onChange: (value: Record<string, number>) => void }) {
  const [adding, setAdding] = useState(""), left = Object.keys(names).filter((id) => !(id in value));
  const put = (id: string, amount: number) => { const next = Object.fromEntries(Object.entries(value).filter(([key, n]) => key !== id && n)) as Record<string, number>; if (amount > 0) next[id] = Math.min(max, Math.floor(amount)); onChange(Object.fromEntries(Object.keys(names).flatMap((key) => (key in next ? [[key, next[key]]] : [])))); };
  return (
    <div className="space-y-2">
      <ul className="grid gap-1.5 sm:grid-cols-2">{Object.entries(value).map(([id, amount]) => (
        <li key={id} className="flex items-center gap-2 rounded-lg border border-slate-800 px-2 py-1 text-sm text-slate-200">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {typeof names[id] !== "string" && <img src={iconUrl(id)} alt="" className="h-6 w-6 [image-rendering:pixelated]" />}
          <span className="min-w-0 flex-1 truncate">{nameIn(names, id)}</span>
          <input type="number" min={1} max={max} value={amount} aria-label={`${label}: ${nameIn(names, id)}`} onChange={(event) => { if (Number(event.target.value) > 0) put(id, Number(event.target.value)); }} className={`${INPUT} w-20 !py-1`} />
          <button type="button" aria-label={`Tirar ${nameIn(names, id)}`} className="px-1.5 text-lg leading-none text-slate-400 hover:text-white" onClick={() => put(id, 0)}>×</button>
        </li>
      ))}</ul>
      <select aria-label={`${label}: adicionar`} value={adding} onChange={(event) => { if (event.target.value) put(event.target.value, 1); setAdding(""); }} className={INPUT}>
        <option value="">Adicionar…</option>{left.map((id) => <option key={id} value={id}>{nameIn(names, id)}</option>)}
      </select>
    </div>
  );
}
/** Marca o que está na lista. */
export function Checks({ names, value, onChange }: { names: Names; value: string[]; onChange: (value: string[]) => void }) {
  return <div className="grid gap-x-3 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">{Object.keys(names).map((id) => (
    <label key={id} className="flex min-h-8 items-center gap-2 text-sm text-slate-200"><input type="checkbox" checked={value.includes(id)} onChange={(event) => onChange(event.target.checked ? [...value, id] : value.filter((item) => item !== id))} className="h-4 w-4 accent-[#FFCB05]" /> {nameIn(names, id)}</label>
  ))}</div>;
}
