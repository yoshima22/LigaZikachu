"use client";

import { useCallback, useEffect, useState } from "react";
import { finishWelcomeBackAction, startWelcomeBackAction } from "./welcome-back-actions";
import { WelcomeBackModal } from "./welcome-back-modal";

// Renderizado pelo layout só para quem tem direito e ainda não viu. Recarregar antes do fim mostra de novo (o passe é o mesmo).
export function WelcomeBackGate() {
  const [data, setData] = useState<Awaited<ReturnType<typeof startWelcomeBackAction>>>(null);
  useEffect(() => {
    let cancelled = false;
    startWelcomeBackAction().then((r) => { if (!cancelled) setData(r); }).catch(() => { /* tenta de novo no próximo acesso */ });
    return () => { cancelled = true; };
  }, []);
  const close = useCallback(() => { void finishWelcomeBackAction().catch(() => { /* aparece de novo no próximo acesso */ }); setData(null); }, []);
  return data ? <WelcomeBackModal schedule={data.schedule} passId={data.passId} onClose={close} /> : null;
}
