"use client";

import { useState } from "react";
import { Gift, Sparkles, Trophy } from "lucide-react";
import type { WeeklyBoxView } from "@/lib/weekly-box-popup";
import styles from "@/app/(app)/torneios/[slug]/admin/_components/johto-rewards.module.css";
import { weeklyBoxAccent, WeeklyBoxOpening } from "./weekly-box-opening";

export function WeeklyBoxSection({ gifts }: { gifts: WeeklyBoxView[] }) {
  const [opening, setOpening] = useState<WeeklyBoxView | null>(null);
  // O resgate já atualiza a página: a seção continua montada até a janela fechar.
  if (!gifts.length && !opening) return null;

  return (
    <section className={styles.scenario}>
      <div className={styles.scenarioHeader}>
        <div>
          <h3><Trophy size={18} /> Liga Semanal</h3>
          <p>Abra sua caixa para descobrir o que você ganhou na semana.</p>
        </div>
      </div>
      {gifts.map((box) => (
        <div key={box.id} className={styles.receivedBox} style={weeklyBoxAccent(box.rank)}>
          <Gift size={24} />
          <span>{box.title}</span>
          <button type="button" onClick={() => setOpening(box)}><Sparkles size={14} className="mr-1 inline" />Abrir</button>
        </div>
      ))}
      {opening && <WeeklyBoxOpening box={opening} onClose={() => setOpening(null)} />}
    </section>
  );
}
