"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { SeasonTag } from "@/components/season-tag";
import { currentSeason, seasonModeApplies } from "@/lib/season-mode";
import { DEFAULT_TRAINER, type Trainer } from "@/lib/trainer-creator/trainer";
import { TrainerCanvas } from "./trainer-canvas";

// Todos os selos que montam juntos viram um pedido só; o resultado vale até recarregar a página.
type Badge = { trainer: Trainer | null; since: string | null };
const EMPTY: Badge = { trainer: null, since: null };
const known = new Map<string, Promise<Badge>>();
let waiting = new Map<string, (badge: Badge) => void>();

/** Início da liga ou evento em volta: dentro dele, quem já estava no modo temporada atual ganha a tag da temporada. */
const SeasonStart = createContext<string | null>(null);
export function SeasonTagStart({ value, children }: { value: string | null; children: ReactNode }) {
  return <SeasonStart.Provider value={value}>{children}</SeasonStart.Provider>;
}

function flush() {
  const batch = waiting;
  waiting = new Map();
  const ids = [...batch.keys()];
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    fetch(`/api/players/trainers?ids=${part.map(encodeURIComponent).join(",")}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then(({ trainers, seasonMode }: { trainers: Record<string, Trainer>; seasonMode: Record<string, string> }) => part.forEach((id) => batch.get(id)?.({ trainer: trainers[id] ?? null, since: seasonMode[id] ?? null })))
      .catch(() => part.forEach((id) => { known.delete(id); batch.get(id)?.(EMPTY); }));
  }
}

function getTrainer(id: string) {
  let trainer = known.get(id);
  if (!trainer) {
    trainer = new Promise((resolve) => {
      if (!waiting.size) setTimeout(flush, 20);
      waiting.set(id, resolve);
    });
    known.set(id, trainer);
  }
  return trainer;
}

/** Personagem do jogador ao lado do nick; quem não montou o seu aparece só com o corpo base. */
export function TrainerBadge({ playerId, className = "h-8 w-8" }: { playerId?: string | null; className?: string }) {
  const [found, setFound] = useState<(Badge & { id: string }) | null>(null);
  const start = useContext(SeasonStart);
  useEffect(() => {
    if (!playerId) return;
    let alive = true;
    void getTrainer(playerId).then((badge) => { if (alive) setFound({ id: playerId, ...badge }); });
    return () => { alive = false; };
  }, [playerId]);
  if (!playerId) return null; // bots e vagas vazias
  const box = `-my-1 inline-block shrink-0 align-middle ${className}`;
  if (found?.id !== playerId) return <span aria-hidden className={box} />; // guarda o lugar enquanto carrega
  return (
    <>
      <TrainerCanvas trainer={found.trainer ?? DEFAULT_TRAINER} className={box} />
      {start && seasonModeApplies(found.since, start) && <SeasonTag season={currentSeason()} className="align-middle" />}
    </>
  );
}
