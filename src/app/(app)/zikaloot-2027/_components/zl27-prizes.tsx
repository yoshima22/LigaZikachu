"use client";

import type { RewardDisplay } from "@/lib/zikaloot-2027-config";
import { ItemArt } from "./zl27-scratch";

/** Grade de prêmios: imagem original, quantidade em destaque e nome embaixo. */
export function PrizeTiles({ rewards, size = "md", dark }: { rewards: RewardDisplay[]; size?: "sm" | "md" | "lg"; dark?: boolean }) {
  if (!rewards.length) return <p className="text-sm text-white/50">—</p>;
  const art = size === "lg" ? 48 : size === "md" ? 40 : 30;
  const w = size === "lg" ? "w-[96px]" : size === "md" ? "w-[84px]" : "w-[70px]";
  return (
    <ul className="flex flex-wrap gap-2">
      {rewards.map((r, i) => (
        <li
          key={i}
          title={r.label}
          className={`${w} relative flex flex-col items-center rounded-xl px-1.5 pb-1.5 pt-2 text-center ${dark ? "bg-amber-950/15 ring-1 ring-amber-950/20" : "bg-white/[.07] ring-1 ring-white/10"}`}
        >
          {r.qty && (
            <span className={`absolute -right-1.5 -top-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-black shadow ${dark ? "bg-amber-950 text-amber-200" : "bg-amber-400 text-amber-950"}`}>
              {r.qty}
            </span>
          )}
          <span className="flex items-center justify-center" style={{ height: art }}><ItemArt image={r.image} icon={r.icon} size={art} /></span>
          <span className={`mt-1 line-clamp-2 text-[10.5px] font-semibold leading-tight ${dark ? "text-amber-950" : "text-indigo-50"}`}>{r.name}</span>
        </li>
      ))}
    </ul>
  );
}
