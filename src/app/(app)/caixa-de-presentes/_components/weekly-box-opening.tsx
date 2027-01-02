"use client";

import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Clover, Zap } from "lucide-react";
import type { JohtoBoxTier } from "@/lib/johto-reward-boxes";
import type { WeeklyBoxView } from "@/lib/weekly-box-popup";
import { JohtoRewardOpening } from "@/app/(app)/torneios/[slug]/admin/_components/johto-reward-opening";
import { claimGift } from "../actions";

export const weeklyBoxLook = (rank: number): { tier: JohtoBoxTier; color: string } =>
  rank === 1 ? { tier: "special", color: "#ffd273" }
  : rank === 2 ? { tier: "rare", color: "#cbd5e1" }
  : rank === 3 ? { tier: "rare", color: "#e0a06a" }
  : { tier: "common", color: "#7caaff" };

export const weeklyBoxAccent = (rank: number) => ({ "--johto-accent": weeklyBoxLook(rank).color }) as CSSProperties;

const ICONS: Record<string, typeof Clover> = { luck: Clover, exp: Zap };

/** Abertura animada da caixa: o resgate acontece no servidor ao tocar em abrir. */
export function WeeklyBoxOpening({ box, onClose }: { box: WeeklyBoxView; onClose: () => void }) {
  const router = useRouter();
  return (
    <JohtoRewardOpening
      key={box.id}
      title={box.title}
      message={box.message}
      {...weeklyBoxLook(box.rank)}
      texts={{ eyebrow: "LIGA ZIKACHU · LIGA SEMANAL", sealed: "Toque para descobrir os prêmios da sua semana.", summaryTitle: "Tudo o que você ganhou" }}
      loadRewards={async () => {
        const result = await claimGift({ giftId: box.id });
        if (result.error) throw new Error(result.error);
        return (result.rewards ?? []).map((reward) => {
          const Icon = ICONS[reward.id];
          return Icon ? { ...reward, icon: <Icon size={44} strokeWidth={1.5} aria-hidden="true" /> } : reward;
        });
      }}
      onClose={() => { onClose(); router.refresh(); }}
    />
  );
}
