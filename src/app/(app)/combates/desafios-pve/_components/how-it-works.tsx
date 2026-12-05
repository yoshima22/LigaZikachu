"use client";

import { PVE_CONFIG } from "@/lib/pve-challenge/config";
import { MODES, ModeIcon, Panel } from "./pve-ui";

const pct = (n: number) => Math.round(n * 100);

/** Explicação visual do fluxo: 4 passos animados + o que torna cada modo diferente. */
export function HowItWorks() {
  const steps = [
    { icon: "🧩", title: "1. Monte a equipe", text: "Escolha de 1 a 6 mascotes e a postura de cada um. Só 1 participação por dia." },
    { icon: "⚔️", title: "2. Lute em sequência", text: "Sem descanso entre as lutas. Cada vitória coloca moedas no banco de recompensas." },
    { icon: "📈", title: "3. A pressão sobe", text: `Seus atributos caem ${pct(PVE_CONFIG.debuffStepPct)}% a cada ${PVE_CONFIG.debuffEveryBattles} vitórias e o inimigo ganha +1 nível a cada ${PVE_CONFIG.enemyLevelEveryBattles}.` },
    { icon: "🎁", title: "4. Saque na hora certa", text: `Desistir custa ${pct(PVE_CONFIG.quitFeePct)}% do banco. Perder custa ${pct(PVE_CONFIG.defeatLossPct)}% e manda a equipe ao SUS.` },
  ];
  return (
    <Panel className="overflow-hidden">
      <h3 className="mb-3 text-sm font-black uppercase tracking-widest text-slate-300">Como funciona</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <div key={s.title} className="pve-anim relative rounded-2xl border border-white/10 bg-black/30 p-3" style={{ animation: `pveFadeUp .45s ease-out ${i * 110}ms both` }}>
            <p className="text-3xl" style={{ animation: `pveFloat ${2.6 + i * 0.3}s ease-in-out infinite` }}>{s.icon}</p>
            <p className="mt-1 text-sm font-black text-white">{s.title}</p>
            <p className="mt-0.5 text-[12px] leading-snug text-slate-400">{s.text}</p>
            {i < steps.length - 1 && <span aria-hidden className="absolute -right-2.5 top-1/2 z-10 hidden -translate-y-1/2 text-lg text-amber-300 lg:block" style={{ animation: "pveSlideIn 1.2s ease-in-out infinite alternate" }}>▸</span>}
          </div>
        ))}
      </div>

      {/* Barra de pressão: mostra a curva em vez de explicá-la em texto */}
      <div className="mt-4 rounded-2xl border border-white/10 bg-black/30 p-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">Curva da pressão ao longo das batalhas</p>
        <div className="flex h-16 items-end gap-[3px]">
          {Array.from({ length: 20 }, (_, i) => {
            const n = (i + 1) * 3;
            const d = Math.min(PVE_CONFIG.debuffCapPct, Math.floor(n / PVE_CONFIG.debuffEveryBattles) * PVE_CONFIG.debuffStepPct);
            const h = 12 + (d / PVE_CONFIG.debuffCapPct) * 88;
            return <div key={i} title={`${n} vitórias → −${pct(d)}% de atributos`} className="flex-1 origin-bottom rounded-t bg-gradient-to-t from-emerald-400 via-amber-400 to-rose-500" style={{ height: `${h}%`, animation: `pveGrow .6s ease-out ${i * 35}ms both` }} />;
          })}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-slate-500"><span>3 vitórias</span><span>debuff máx. −{pct(PVE_CONFIG.debuffCapPct)}%</span><span>60 vitórias</span></div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-orange-400/30 bg-orange-500/10 p-3">
          <p className="flex items-center gap-2 text-sm font-black text-orange-200"><ModeIcon theme={MODES.RESISTENCIA} px={32} /> Resistência</p>
          <p className="mt-1 text-[12px] text-slate-300">Só você contra bots que crescem. Vence quem monta a equipe mais equilibrada e sabe a hora de sacar.</p>
        </div>
        <div className="rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/10 p-3">
          <p className="flex items-center gap-2 text-sm font-black text-fuchsia-200"><ModeIcon theme={MODES.DOPPELGANGER} px={32} /> Clones</p>
          <div className="mt-1 flex items-center gap-2 text-[12px] text-slate-300">
            <span className="rounded-lg bg-black/30 px-2 py-1">Equipe de outro jogador na Liga Semanal</span>
            <span className="text-fuchsia-300" style={{ animation: "pveSlideIn 1s ease-in-out infinite alternate" }}>➜</span>
            <span className="rounded-lg bg-fuchsia-500/20 px-2 py-1" style={{ animation: "pveGlow 2.4s infinite", ["--glow" as string]: MODES.DOPPELGANGER.glow }}>Clone</span>
          </div>
          <p className="mt-1.5 text-[12px] text-slate-300">A cada {PVE_CONFIG.doppelEvery} batalhas você enfrenta uma cópia fiel (espécies, níveis, habilidades, posturas) e ganha +{PVE_CONFIG.doppelCoinBonus} moedas se vencer.</p>
        </div>
      </div>
    </Panel>
  );
}
