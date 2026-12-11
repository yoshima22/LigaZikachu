"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2, Search } from "lucide-react";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function PlayerAlbumPicker({ players, selectedId }: { players: { id: string; displayName: string }[]; selectedId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const q = norm(query.trim());
  const matches = q ? players.filter((p) => norm(p.displayName).includes(q)).slice(0, 6) : [];

  const go = (id: string) => {
    setOpen(false);
    setQuery("");
    startTransition(() => router.push(`/album?ver=${encodeURIComponent(id)}`));
  };

  return (
    <div className="relative w-full sm:max-w-xs">
      <label className="flex items-center gap-2 rounded-xl border border-border bg-slate-900/80 px-3 py-2 text-xs text-slate-400 focus-within:border-cyan-400/60">
        {pending ? <Loader2 size={14} className="shrink-0 animate-spin text-cyan-300" /> : <Search size={14} className="shrink-0 text-cyan-300" />}
        <span className="sr-only">Ver album de outro jogador</span>
        <input
          type="search"
          value={query}
          disabled={pending}
          placeholder={selectedId ? "Ver album de outro jogador…" : "Digite o nome de um jogador…"}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => { if (e.key === "Enter" && matches[0]) { e.preventDefault(); go(matches[0].id); } }}
          className="min-w-0 flex-1 bg-transparent py-0.5 text-sm text-slate-100 outline-none placeholder:text-slate-500"
        />
      </label>
      {open && q && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-border bg-slate-900 shadow-xl">
          {matches.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-slate-500">Nenhum jogador encontrado</li>
          ) : (
            matches.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => go(p.id)}
                  className="block w-full px-3 py-2.5 text-left text-sm text-slate-200 hover:bg-cyan-400/10 active:bg-cyan-400/20"
                >
                  {p.displayName}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
