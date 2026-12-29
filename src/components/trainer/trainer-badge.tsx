"use client";

import { useEffect, useState } from "react";
import { DEFAULT_TRAINER, type Trainer } from "@/lib/trainer-creator/trainer";
import { TrainerCanvas } from "./trainer-canvas";

// Todos os selos que montam juntos viram um pedido só; o resultado vale até recarregar a página.
const known = new Map<string, Promise<Trainer | null>>();
let waiting = new Map<string, (trainer: Trainer | null) => void>();

function flush() {
  const batch = waiting;
  waiting = new Map();
  const ids = [...batch.keys()];
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    fetch(`/api/players/trainers?ids=${part.map(encodeURIComponent).join(",")}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then(({ trainers }: { trainers: Record<string, Trainer> }) => part.forEach((id) => batch.get(id)?.(trainers[id] ?? null)))
      .catch(() => part.forEach((id) => { known.delete(id); batch.get(id)?.(null); }));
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
  const [found, setFound] = useState<{ id: string; trainer: Trainer | null } | null>(null);
  useEffect(() => {
    if (!playerId) return;
    let alive = true;
    void getTrainer(playerId).then((trainer) => { if (alive) setFound({ id: playerId, trainer }); });
    return () => { alive = false; };
  }, [playerId]);
  if (!playerId) return null; // bots e vagas vazias
  const box = `-my-1 inline-block shrink-0 align-middle ${className}`;
  if (found?.id !== playerId) return <span aria-hidden className={box} />; // guarda o lugar enquanto carrega
  return <TrainerCanvas trainer={found.trainer ?? DEFAULT_TRAINER} className={box} />;
}
