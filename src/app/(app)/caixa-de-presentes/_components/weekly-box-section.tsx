"use client";

import { useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Clover, Gift, Sparkles, Trophy, Zap } from "lucide-react";
import type { JohtoBoxTier } from "@/lib/johto-reward-boxes";
import { JohtoRewardOpening } from "@/app/(app)/torneios/[slug]/admin/_components/johto-reward-opening";
import styles from "@/app/(app)/torneios/[slug]/admin/_components/johto-rewards.module.css";
import { claimGift } from "../actions";

export type WeeklyBoxView = { id: string; title: string; message: string; rank: number };

const look = (rank: number): { tier: JohtoBoxTier; color: string } =>
  rank === 1 ? { tier: "special", color: "#ffd273" }
  : rank === 2 ? { tier: "rare", color: "#cbd5e1" }
  : rank === 3 ? { tier: "rare", color: "#e0a06a" }
  : { tier: "common", color: "#7caaff" };

const ICONS: Record<string, typeof Clover> = { luck: Clover, exp: Zap };

export function WeeklyBoxSection({ gifts }: { gifts: WeeklyBoxView[] }) {
  const router = useRouter();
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
        <div key={box.id} className={styles.receivedBox} style={{ "--johto-accent": look(box.rank).color } as CSSProperties}>
          <Gift size={24} />
          <span>{box.title}</span>
          <button type="button" onClick={() => setOpening(box)}><Sparkles size={14} className="mr-1 inline" />Abrir</button>
        </div>
      ))}
      {opening && (
        <JohtoRewardOpening
          key={opening.id}
          title={opening.title}
          message={opening.message}
          {...look(opening.rank)}
          texts={{ eyebrow: "LIGA ZIKACHU · LIGA SEMANAL", sealed: "Toque para descobrir os prêmios da sua semana.", summaryTitle: "Tudo o que você ganhou" }}
          loadRewards={async () => {
            const result = await claimGift({ giftId: opening.id });
            if (result.error) throw new Error(result.error);
            return (result.rewards ?? []).map((reward) => {
              const Icon = ICONS[reward.id];
              return Icon ? { ...reward, icon: <Icon size={44} strokeWidth={1.5} aria-hidden="true" /> } : reward;
            });
          }}
          onClose={() => { setOpening(null); router.refresh(); }}
        />
      )}
    </section>
  );
}
