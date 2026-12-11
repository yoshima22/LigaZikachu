"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Loader2, Users } from "lucide-react";

export function PlayerAlbumPicker({ players, selectedId }: { players: { id: string; displayName: string }[]; selectedId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <label className="flex w-full items-center gap-2 rounded-xl border border-border bg-slate-900/80 px-3 py-2 text-xs text-slate-400 sm:max-w-xs">
      {pending ? <Loader2 size={14} className="shrink-0 animate-spin text-cyan-300" /> : <Users size={14} className="shrink-0 text-cyan-300" />}
      <span className="sr-only">Ver album de outro jogador</span>
      <select
        value={selectedId}
        disabled={pending}
        onChange={(e) => {
          const id = e.target.value;
          startTransition(() => router.push(id ? `/album?ver=${encodeURIComponent(id)}` : "/album"));
        }}
        className="min-w-0 flex-1 bg-transparent py-0.5 text-sm text-slate-100 outline-none"
      >
        <option value="">Ver album de outro jogador…</option>
        {players.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
      </select>
    </label>
  );
}
