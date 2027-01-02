"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { WeeklyBoxView } from "@/lib/weekly-box-popup";
import { WeeklyBoxOpening } from "../caixa-de-presentes/_components/weekly-box-opening";

// Caixa da Liga Semanal ainda fechada: abre sozinha em qualquer página. Se o jogador
// fechar sem abrir, ela volta na próxima visita e continua na Caixa de presentes.
export function WeeklyBoxGate({ box }: { box: WeeklyBoxView | null }) {
  const pathname = usePathname();
  // Guardada em estado: o resgate atualiza a página e zera `box` com a janela ainda aberta.
  const [open, setOpen] = useState<WeeklyBoxView | null>(null);
  const skip = pathname.startsWith("/caixa-de-presentes"); // lá a caixa já aparece na página
  useEffect(() => {
    if (!box || skip) return;
    try { if (sessionStorage.getItem(`weekly-box-${box.id}`)) return; } catch { /* sem armazenamento: mostra */ }
    // Espera a janela da divisão abrir primeiro, para a caixa ficar por cima dela.
    const timer = setTimeout(() => setOpen((current) => current ?? box), 700);
    return () => clearTimeout(timer);
  }, [box, skip]);

  if (!open) return null;
  const close = () => {
    try { sessionStorage.setItem(`weekly-box-${open.id}`, "1"); } catch { /* ignore */ }
    setOpen(null);
  };
  return <div data-weekly-box><WeeklyBoxOpening box={open} onClose={close} /></div>;
}
