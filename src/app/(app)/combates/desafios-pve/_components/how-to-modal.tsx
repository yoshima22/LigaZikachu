"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { HelpCircle, X } from "lucide-react";
import { EXP_ITEMS, PVE_CONFIG } from "@/lib/pve-challenge/config";
import { MODES, ModeIcon } from "./pve-ui";

const pct = (n: number) => Math.round(n * 100);

/** Botão "Como funciona?" + janela com o passo a passo completo. */
export function HowToButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className={`inline-flex items-center gap-1.5 rounded-xl border border-amber-300/50 bg-amber-300/10 px-3 py-2 text-xs font-black text-amber-200 transition hover:bg-amber-300/20 ${className}`}>
        <HelpCircle size={15} /> Como funciona?
      </button>
      {open && typeof document !== "undefined" && createPortal(<HowToModal onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-black text-black">{n}</span>
      <div><p className="text-sm font-black text-white">{title}</p><div className="text-[13px] leading-snug text-slate-300">{children}</div></div>
    </li>
  );
}

function HowToModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/15 bg-[#0b1020] p-4 shadow-2xl sm:rounded-3xl sm:p-6" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Como funciona">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-xl font-black text-white">Como funcionam os Desafios PvE</h2>
          <button onClick={onClose} aria-label="Fechar" className="rounded-lg border border-slate-600 p-1.5 text-slate-300 hover:bg-slate-800"><X size={16} /></button>
        </div>
        <ol className="space-y-4">
          <Step n={1} title="Escolha o modo e monte a equipe">
            Selecione de 1 a 6 mascotes e a postura de cada um. Eles ficam <b>travados</b> até o fim do desafio: não dá para trocar nem repor.
          </Step>
          <Step n={2} title="Lute em sequência">
            Clique em <b>Lutar</b> quantas vezes quiser, sem descanso entre as lutas (até {PVE_CONFIG.maxBattles}). O replay toca como na Arena e o resultado só aparece depois dele.
          </Step>
          <Step n={3} title="A pressão aumenta">
            A cada {PVE_CONFIG.debuffEveryBattles} vitórias seus atributos caem {pct(PVE_CONFIG.debuffStepPct)}% (até −{pct(PVE_CONFIG.debuffCapPct)}%) e o inimigo ganha +1 nível a cada {PVE_CONFIG.enemyLevelEveryBattles} vitórias. Os dois números aparecem sempre no painel "Próxima batalha".
          </Step>
          <Step n={4} title="O banco de moedas cresce">
            Cada vitória põe moedas no <b>banco</b>, mas elas só viram suas ao encerrar. Quanto mais longe, mais cada vitória rende.
          </Step>
          <Step n={5} title="Saque ou arrisque">
            <b>Desistir</b> custa {pct(PVE_CONFIG.quitFeePct)}% do banco. <b>Perder</b> custa {pct(PVE_CONFIG.defeatLossPct)}% e manda a equipe ao SUS (você paga para recuperar, como na Arena Z). Completar as {PVE_CONFIG.maxBattles} batalhas não tem taxa.
          </Step>
          <Step n={6} title="Só ao encerrar a tentativa é gasta">
            Um desafio em andamento <b>não consome</b> a participação do dia. Ela é gasta quando o desafio termina, no dia em que terminar. As participações não acumulam de um dia para o outro.
          </Step>
          <Step n={7} title="Distribua o EXP e use a loja">
            Ao encerrar você recebe moedas, que podem ser <b>guardadas</b>. Na Loja PvE cada Item de EXP pode ser comprado <b>1 vez por dia</b> (usado na hora, em qualquer mascote) e as caixas Johto podem ser compradas com o saldo acumulado. Limite de {PVE_CONFIG.dailyCoinCap} moedas ganhas por dia. A equipe aceita no máximo 2 megas.
          </Step>
        </ol>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-orange-400/30 bg-orange-500/10 p-3">
            <p className="flex items-center gap-2 text-sm font-black text-orange-200"><ModeIcon theme={MODES.RESISTENCIA} px={32} /> Resistência</p>
            <p className="mt-1 text-[13px] text-slate-300">Só os passos acima: bots que crescem a cada vitória. Ganha quem monta a equipe mais equilibrada e sabe a hora de sacar.</p>
          </div>
          <div className="rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/10 p-3">
            <p className="flex items-center gap-2 text-sm font-black text-fuchsia-200"><ModeIcon theme={MODES.DOPPELGANGER} px={32} /> Clones</p>
            <ul className="mt-1 space-y-1 text-[13px] text-slate-300">
              <li>• A cada {PVE_CONFIG.doppelEvery} batalhas você enfrenta o <b>clone</b> de uma equipe real da Liga Semanal (qualquer semana).</li>
              <li>• Antes da luta você vê a <b>prévia</b> do clone e pode desistir se achar forte demais.</li>
              <li>• Vencer um clone paga +{PVE_CONFIG.doppelCoinBonus} moedas e soma +{pct(PVE_CONFIG.cloneMultStep)}% nas moedas das vitórias seguintes (até +{pct(PVE_CONFIG.cloneMultCap)}%).</li>
              <li>• A cada {PVE_CONFIG.eliteEvery} batalhas vem o <b>clone de elite</b>: equipe mais forte e +{PVE_CONFIG.eliteBonus} moedas extras.</li>
            </ul>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-white/10 bg-black/30 p-3 text-[13px] text-slate-300">
          <p className="mb-1 font-black text-white">Itens de EXP</p>
          {EXP_ITEMS.map((i) => <p key={i.tier}>• {i.name}: {pct(i.pct)}% do EXP que falta para o próximo nível · {i.cost} 🪙</p>)}
        </div>
        <button onClick={onClose} className="mt-5 w-full rounded-xl bg-amber-400 py-3 text-sm font-black text-black hover:bg-amber-300">Entendi</button>
      </div>
    </div>
  );
}
