"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { loadAction, playAction, replaceAction } from "./actions";
import { newSave, shiftSave, tripStatus, type Mascot, type Save } from "@/lib/world-map/game";
import { nameOf } from "@/lib/world-map/map";
import { VARIANTS, type Move, type Played, type VariantId } from "@/lib/world-map/play";

/** O progresso que ficou guardado só neste navegador, de antes de existir o servidor. */
function oldProgress(variant: VariantId): { save: unknown; offset: number } | null {
  try { const { save, offset } = JSON.parse(localStorage.getItem(VARIANTS[variant].storage) ?? "{}") ?? {}; return save ? { save, offset: Number.isFinite(offset) ? offset : 0 } : null; } catch { return null; }
}
const LOST = "Sem resposta do servidor. Confira a conexão e tente de novo.";

/** Estado do modo. Quem decide é o servidor; aqui ficam a cópia para a tela e o relógio, que o admin pode acelerar para teste. */
export function useGame(mascots: Mascot[], variant: VariantId) {
  const [save, setSave] = useState<Save | null>(null); // null até o servidor responder
  const [problem, setProblem] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [waiting, setWaiting] = useState(0);
  const offset = useRef(0), skew = useRef(0); // relógio de teste; diferença entre o relógio daqui e o do servidor
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const clock = useCallback(() => Date.now() + skew.current + offset.current, []);

  /** Um pedido por vez, na ordem dos cliques. */
  const send = useCallback(<T extends { save: Save | null; now: number; offset: number }>(ask: () => Promise<(T & { ok: true }) | { ok: false; error: string }>): Promise<T | null> => {
    const run = queue.current.then(async () => {
      setWaiting((count) => count + 1);
      try {
        const result = await ask();
        if (!result.ok) { toast.error(result.error); return null; }
        if (result.save) setSave(result.save);
        return result;
      } catch { toast.error(LOST); return null; } finally { setWaiting((count) => count - 1); }
    });
    queue.current = run;
    return run;
  }, []);

  useEffect(() => {
    let gone = false;
    (async () => {
      let result = await loadAction(variant);
      const old = result.ok && !result.save ? oldProgress(variant) : null;
      if (old) result = await replaceAction(variant, old.save, old.offset, true);
      // O relógio acelerado só vale enquanto a tela está aberta: ao entrar, tudo volta para a hora real, com os mesmos tempos restantes.
      if (result.ok && result.save && result.offset) result = await replaceAction(variant, shiftSave(result.save, -result.offset), 0);
      if (gone) return;
      if (!result.ok) return setProblem(result.error);
      offset.current = result.offset;
      skew.current = result.now - result.offset - Date.now();
      setNow(result.now);
      setSave(result.save ?? newSave(result.now));
      if (old) toast.success("O progresso deste navegador foi levado para a sua conta.");
    })().catch(() => { if (!gone) setProblem(LOST); });
    return () => { gone = true; };
  }, [variant]);

  useEffect(() => {
    let last = Date.now();
    const timer = window.setInterval(() => { const time = Date.now(); offset.current += (time - last) * (speed - 1); last = time; setNow(clock()); }, 100);
    return () => window.clearInterval(timer);
  }, [speed, clock]);

  // De volta à aba: pega o que mudou em outro aparelho ou pelo painel do admin.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") void send(() => loadAction(variant)); };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [send, variant]);

  /** Pede a jogada. Devolve o resultado, ou null (com aviso) se não foi permitida. */
  const dispatch = useCallback(async (move: Move, quiet = false): Promise<Played | null> => {
    const result = await send(() => playAction(variant, move, offset.current));
    if (result?.note && !quiet) toast.success(result.note);
    return result;
  }, [send, variant]);

  const landing = useRef(0); // não repete o pedido de chegada antes da resposta
  useEffect(() => {
    if (!save?.trip || !tripStatus(save.trip, now).arrived || landing.current > Date.now()) return;
    landing.current = Date.now() + 30_000;
    dispatch({ type: "settle" }).then((result) => { landing.current = Date.now() + (result ? 500 : 5000); if (result && !result.save.trip) toast.success(`Você chegou: ${nameOf(result.save.at)}.`); });
  }, [save, now, dispatch]);

  /** Teste: grava o progresso como está. */
  const replace = useCallback((next: Save) => { void send(() => replaceAction(variant, next, offset.current)); }, [send, variant]);
  return {
    save, problem, busy: waiting > 0, mascots, now, speed, setSpeed, dispatch, replace,
    realTime: () => { const by = -offset.current; offset.current = 0; setSpeed(1); if (save) replace(shiftSave(save, by)); },
    restart: () => replace(newSave(clock())),
  };
}
export type Game = Omit<ReturnType<typeof useGame>, "save"> & { save: Save };
