"use client";

import { useEffect, useState } from "react";
import { EvolutionAnimation } from "@/components/mascot/evolution-animation";
import { EVOLUTION_REVERSE_MAP, getPokemonName, getStaticSpriteUrl } from "@/lib/mascot-data";
import { getMascotImageRendering } from "@/lib/sprite-preferences";
import { getMegaStoneForMegaPokemon } from "@/lib/mega-evolution";
import type { SeenEvolution } from "@/lib/evolution-seen";
import { claimEvolutionsAction } from "../actions";

type Evolution = SeenEvolution & { mega: boolean; stoneName?: string };

// `from` está na linha evolutiva que leva a `to`? (exclui desevoluções, ex.: Pena Arco-Íris)
function isForwardEvolution(from: number, to: number) {
  const seen = new Set<number>();
  const stack = [to];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const evo of EVOLUTION_REVERSE_MAP.get(cur) ?? []) {
      if (evo.from === from) return true;
      if (!seen.has(evo.from)) { seen.add(evo.from); stack.push(evo.from); }
    }
  }
  return false;
}

function toEvolution(e: SeenEvolution): Evolution[] {
  const stone = getMegaStoneForMegaPokemon(e.to);
  if (stone && stone.compatiblePokemonId === e.from) return [{ ...e, mega: true, stoneName: stone.stoneName }];
  return isForwardEvolution(e.from, e.to) ? [{ ...e, mega: false }] : [];
}

/**
 * Mostra quem evoluiu/mega evoluiu desde a última visita. O servidor entrega cada evolução uma única vez
 * por conta, então ela não se repete em outros aparelhos. Várias de uma vez viram uma janela só, com lista.
 */
export function EvolutionWatcher({ mascots }: { mascots: { id: string; pokemonId: number }[] }) {
  const [pending, setPending] = useState<Evolution[]>([]);
  const [playing, setPlaying] = useState<Evolution | null>(null);

  // `mascots` muda a cada atualização da página: é o gatilho para conferir de novo. Sem cancelamento de propósito:
  // a entrega é única, então uma resposta que chega depois de outra atualização não pode ser descartada.
  useEffect(() => {
    claimEvolutionsAction()
      .then((list) => { const found = list.flatMap(toEvolution); if (found.length) setPending((p) => [...p, ...found]); })
      .catch(() => { /* sem aviso, nada quebra */ });
  }, [mascots]);

  const single = pending.length === 1 ? pending[0] : null;
  const current = playing ?? single;
  if (current) {
    return (
      <EvolutionAnimation
        key={`${current.id}:${current.to}`}
        fromId={current.from}
        toId={current.to}
        mega={current.mega}
        stoneName={current.stoneName}
        onClose={() => { if (playing) setPlaying(null); else setPending([]); }}
      />
    );
  }
  if (!pending.length) return null;

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="evolution-summary-title">
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-3xl border border-[#FFCB05]/40 bg-gradient-to-b from-[#1e1b4b] to-[#05030f] p-5 text-center shadow-[0_0_70px_rgba(255,203,5,.2)]">
        <p className="text-[10px] font-black uppercase tracking-[0.25em] text-[#FFCB05]">Enquanto você esteve fora</p>
        <h2 id="evolution-summary-title" className="mt-1 text-xl font-black text-white">{pending.length} mascotes evoluíram!</h2>
        <p className="mt-1 text-xs text-slate-400">Toque em um deles para ver a animação.</p>
        <ul className="mt-4 min-h-0 space-y-2 overflow-y-auto pr-1">
          {pending.map((e) => (
            <li key={`${e.id}:${e.to}`}>
              <button type="button" onClick={() => setPlaying(e)} className={`flex w-full items-center gap-2 rounded-2xl border px-3 py-2 text-left hover:bg-white/10 ${e.mega ? "border-fuchsia-400/40 bg-fuchsia-500/10" : "border-white/10 bg-white/5"}`}>
                {[e.from, e.to].map((id, i) => (
                  <span key={id} className="flex items-center gap-2">
                    {i === 1 && <span className="text-[#FFCB05]">→</span>}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={getStaticSpriteUrl(id)} alt="" className="h-12 w-12 object-contain" style={{ imageRendering: getMascotImageRendering(id) }} />
                  </span>
                ))}
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-sm text-white">{e.nickname ?? getPokemonName(e.to)}</b>
                  <span className="block truncate text-[11px] text-slate-400">{getPokemonName(e.from)} → {getPokemonName(e.to)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setPending([])} className="mt-4 w-full rounded-xl bg-[#FFCB05] px-4 py-3 text-sm font-black text-[#1A1A2E] hover:bg-[#FFD700]">Entendi</button>
      </div>
    </div>
  );
}
