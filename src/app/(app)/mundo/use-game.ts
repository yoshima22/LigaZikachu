"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { injureLostMascot } from "./actions";
import { act, newSave, readSave, shiftSave, tripStatus, type Action, type Mascot, type Outcome, type Save } from "@/lib/world-map/game";
import { nameOf } from "@/lib/world-map/map";

/** Os dois jeitos de jogar. A diferença é quem pode entrar no time. */
export const VARIANTS = {
  padrao: { name: "Padrão", text: "Você captura no caminho os seus mascotes da Temporada 2.", storage: "mapa-kanto-v1", allows: (mascot: Mascot) => mascot.season === 2 },
  estendido: { name: "Estendido", text: "Você captura no caminho os seus mascotes de qualquer temporada.", storage: "mapa-kanto-estendido-v1", allows: () => true },
} satisfies Record<string, { name: string; text: string; storage: string; allows: (mascot: Mascot) => boolean }>;
export type VariantId = keyof typeof VARIANTS;

/** Estado do modo guardado só neste navegador, com um relógio que pode ser acelerado para teste. */
export function useGame(mascots: Mascot[], storage: string) {
  const [save, setSave] = useState<Save | null>(null); // null até ler o navegador
  const [now, setNow] = useState(0);
  const [speed, setSpeed] = useState(1);
  const offset = useRef(0);
  const current = useRef<Save | null>(null);
  current.current = save;

  useEffect(() => {
    let stored: { save?: unknown; offset?: unknown } = {};
    try { stored = JSON.parse(localStorage.getItem(storage) ?? "{}") ?? {}; } catch { /* progresso ilegível: começa de novo */ }
    offset.current = Number.isFinite(stored.offset) ? Number(stored.offset) : 0;
    const time = Date.now() + offset.current;
    setNow(time);
    setSave(readSave(stored.save, time));
  }, [storage]);

  const store = useCallback(() => {
    if (!current.current) return;
    try { localStorage.setItem(storage, JSON.stringify({ save: current.current, offset: offset.current })); } catch { /* sem espaço ou bloqueado: segue só na memória */ }
  }, [storage]);
  useEffect(store, [save, store]);
  useEffect(() => {
    let last = Date.now();
    const clock = window.setInterval(() => { const time = Date.now(); offset.current += (time - last) * (speed - 1); last = time; setNow(time + offset.current); }, 100);
    const backup = window.setInterval(store, 3000); // o relógio acelerado também precisa sobreviver ao recarregar
    window.addEventListener("pagehide", store);
    return () => { window.clearInterval(clock); window.clearInterval(backup); window.removeEventListener("pagehide", store); };
  }, [speed, store]);

  /** Aplica a ação. Devolve o resultado, ou null (com aviso) se não for permitida. */
  const dispatch = useCallback((action: Action, quiet = false): Outcome | null => {
    if (!current.current) return null;
    try {
      const outcome = act(current.current, action, { now: Date.now() + offset.current, mascots });
      current.current = outcome.save;
      setSave(outcome.save);
      if (outcome.note && !quiet) toast.success(outcome.note);
      if (outcome.defeated && !outcome.defeated.sample) {
        const { id, name } = outcome.defeated, failed = () => toast.error(`Não deu para marcar ${name} como ferido na conta.`);
        injureLostMascot(id).then((done) => { if (!done) failed(); }, failed);
      }
      return outcome;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não deu certo.");
      return null;
    }
  }, [mascots]);

  useEffect(() => {
    if (!save?.trip || !tripStatus(save.trip, now).arrived) return;
    const outcome = dispatch({ type: "settle" });
    if (outcome) toast.success(`Você chegou: ${nameOf(outcome.save.at)}.`);
  }, [save, now, dispatch]);

  const replace = useCallback((next: Save) => { current.current = next; setSave(next); }, []);
  return {
    save, mascots, now, speed, setSpeed, dispatch, replace,
    realTime: () => { const by = -offset.current; offset.current = 0; setSpeed(1); if (current.current) replace(shiftSave(current.current, by)); },
    restart: () => replace(newSave(Date.now() + offset.current)),
  };
}
export type Game = Omit<ReturnType<typeof useGame>, "save"> & { save: Save };
