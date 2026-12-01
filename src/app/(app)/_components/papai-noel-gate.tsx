"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { claimSantaGiftAction, getSantaStatusAction } from "./papai-noel-actions";
import { SantaFlyer, SantaReveal, SantaStaticButton, type SantaRevealData } from "./papai-noel-visual";

const KEY = "santa-next-at"; // cache local do "próximo presente": evita ir ao servidor a cada página
const REPEAT_MS = 45_000; // entre passagens enquanto o presente não for pego
const MAX_TIMER = 2_000_000_000;
const RECHECK_MS = 3 * 60_000; // passagens extras do admin podem surgir a qualquer hora: reconfere no máximo a cada 3 min (e ao voltar à aba)

function readNext(): number {
  try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; }
}
function writeNext(ms: number) {
  try { localStorage.setItem(KEY, String(ms)); } catch { /* sem storage: só consulta o servidor de novo */ }
}

/** Papai Noel que cruza a tela quando há presente. O servidor decide tudo; aqui só animação e feedback. */
export function PapaiNoelGate() {
  const [flying, setFlying] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [late, setLate] = useState(false);
  const lateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [reveal, setReveal] = useState<SantaRevealData | null>(null);
  const available = useRef(false);
  const expireTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const schedule = useCallback((fn: () => void, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(fn, Math.min(Math.max(ms, 1000), MAX_TIMER));
  }, []);

  const check = useCallback(async () => {
    const st = await getSantaStatusAction().catch(() => null);
    if (!st) return schedule(check, 10 * 60_000);
    if (expireTimer.current) clearTimeout(expireTimer.current);
    if (st.available) {
      available.current = true;
      writeNext(0);
      setFlying(true);
      // Passou da janela (15 min + 10 atrasado) ele vai embora: some e reconfere para pegar o próximo horário.
      if (lateTimer.current) clearTimeout(lateTimer.current);
      const toLate = st.lateAt ? new Date(st.lateAt).getTime() - Date.now() : 0;
      setLate(toLate <= 0);
      if (toLate > 0) lateTimer.current = setTimeout(() => setLate(true), Math.min(toLate, MAX_TIMER));
      const left = st.expiresAt ? new Date(st.expiresAt).getTime() - Date.now() : 0;
      expireTimer.current = setTimeout(() => { available.current = false; setFlying(false); void check(); }, Math.min(Math.max(left, 1000), MAX_TIMER));
    } else {
      available.current = false;
      if (st.nextAt) {
        const at = new Date(st.nextAt).getTime();
        writeNext(Math.min(at, Date.now() + RECHECK_MS));
        schedule(check, Math.min(at - Date.now() + 1500, RECHECK_MS));
      } else schedule(check, 30 * 60_000); // evento desligado/fora da janela: reconfere devagar
    }
  }, [schedule]);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const next = readNext();
    if (next > Date.now()) schedule(check, Math.min(next - Date.now() + 1500, RECHECK_MS));
    else void check();
    // Voltar à aba (ou o admin criar uma passagem) reconfere na hora, sem esperar o timer.
    let last = Date.now();
    const recheck = () => { if (!available.current && Date.now() - last > 20_000) { last = Date.now(); void check(); } };
    const onVis = () => { if (document.visibilityState === "visible") recheck(); };
    const onForce = () => { last = Date.now(); void check(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("santa-recheck", onForce);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("santa-recheck", onForce); if (timer.current) clearTimeout(timer.current); if (expireTimer.current) clearTimeout(expireTimer.current); if (lateTimer.current) clearTimeout(lateTimer.current); };
  }, [check, schedule]);

  const afterPass = () => {
    setFlying(false);
    if (!available.current) return;
    // Cada passagem revalida no servidor: se o presente já foi pego em outro dispositivo/aba, o trenó não volta.
    const again = () => (document.visibilityState === "visible" ? void check() : schedule(again, 5000));
    schedule(again, REPEAT_MS);
  };

  const grab = async () => {
    if (busy) return;
    setBusy(true);
    const res = await claimSantaGiftAction().catch(() => null);
    setBusy(false);
    available.current = false;
    if (expireTimer.current) clearTimeout(expireTimer.current);
    if (lateTimer.current) clearTimeout(lateTimer.current);
    setFlying(false);
    const nextAt = res ? (res.ok ? res.nextAt : res.nextAt) : undefined;
    if (nextAt) {
      const at = new Date(nextAt).getTime();
      writeNext(Math.min(at, Date.now() + RECHECK_MS));
      schedule(check, Math.min(at - Date.now() + 1500, RECHECK_MS));
    }
    if (res?.ok) setReveal({ label: res.label, emoji: res.emoji, rarity: res.rarity, missed: res.missed, bonus: res.bonus, nextAt: res.nextAt });
    else toast.error(res && !res.ok ? res.error : "Não foi possível pegar o presente.");
  };

  const revealEl = reveal ? <SantaReveal data={reveal} onClose={() => setReveal(null)} /> : null;
  if (!flying) return revealEl;
  return (
    <>
      {reduced ? <SantaStaticButton onGrab={grab} busy={busy} /> : <SantaFlyer onGrab={grab} busy={busy} onEnd={afterPass} late={late} />}
      {revealEl}
    </>
  );
}
