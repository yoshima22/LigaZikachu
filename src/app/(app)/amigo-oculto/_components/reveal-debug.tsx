"use client";

// Debug do admin: percorre a revelação inteira com dados de exemplo. Nada é gravado nem entregue, e não usa pares reais.
import { useState } from "react";
import type { CardData } from "@/lib/amigo-oculto/cards";
import type { ResolvedPackage } from "@/lib/amigo-oculto/catalog-db";
import type { SantaGiftTotal } from "@/lib/papai-noel-prizes";
import { EnvelopeReveal } from "./card-view";
import { PackagePicker, ReceivedGift } from "./package-ui";
import { Gallery, RevealShortcuts } from "./player-client";
import { Mural, RevealCeremony, SantaDoubleBanner, SantaGifts, type MuralItem, type Person } from "./reveal";

const CARD: CardData = { greeting: "g1", lines: ["l1", "l2"], closing: "c1", background: "noite", sticker: "🎄" };
const GIVER = { id: "debug-giver", name: "Amigo de Teste", avatarUrl: null };

const PEOPLE: Person[] = [GIVER, { id: "debug-me", name: "Jogador Teste", avatarUrl: null }, { id: "debug-3", name: "Jogador Exemplo", avatarUrl: null }];
const go = (id: string) => document.getElementById(`debug-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

export function RevealDebug({ packages, santaGifts, bonds, goal, levels, onClose }: { levels: number[]; packages: ResolvedPackage[]; santaGifts: SantaGiftTotal[]; bonds: number; goal: number; onClose: () => void }) {
  const [doubled, setDoubled] = useState(bonds < goal);
  const [step, setStep] = useState<"ceremony" | "card">("ceremony");
  const [run, setRun] = useState(0);
  const [kits] = useState(() => packages.filter((p) => p.tier === 3).sort(() => Math.random() - 0.5).slice(0, 3));
  const mimo = packages.flatMap((p) => p.items).find((i) => i.name === "Proteína Zika");
  if (kits.length === 0) return null;
  const won = kits[run % kits.length];
  const replay = (d: boolean) => { setDoubled(d); setRun((r) => r + 1); setStep("ceremony"); };
  const mine = { fromId: GIVER.id, toId: "debug-me", from: GIVER.name, to: "Jogador Teste", card: CARD, packageKey: won.key, options: kits.map((k) => k.key), packageName: won.name };
  // Ciclo de exemplo: cada pessoa presenteia a próxima.
  const items: MuralItem[] = PEOPLE.map((p, i) => {
    const to = PEOPLE[(i + 1) % PEOPLE.length], k = kits[(run + i) % kits.length];
    return { ...mine, fromId: p.id, from: p.name, toId: to.id, to: to.name, packageKey: k.key, packageName: k.name };
  });
  const bonus = mimo ? { ...mimo, qty: 1, everyDay: true } : null;
  if (step === "ceremony") return <RevealCeremony key={run} giver={GIVER} mine={mine} packages={packages} doubled={doubled} mimo={bonus} onClose={() => setStep("card")} />;
  const b = "rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20";
  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-[#0b1d3a] p-3 text-slate-100 sm:p-5" role="dialog" aria-label="Teste da revelação">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm font-bold text-amber-200">🧪 Teste da revelação: dados de exemplo, nada é entregue</p>
          <button className={b} onClick={() => replay(true)}>▶ Em dobro (menos de {goal})</button>
          <button className={b} onClick={() => replay(false)}>▶ Normal ({goal} ou mais)</button>
          <button className={b} onClick={onClose}>Fechar ✕</button>
        </div>
        {doubled && <SantaDoubleBanner bonds={Math.min(bonds, goal - 1)} goal={goal} />}
        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
          <h2 className="text-lg font-bold">💌 Seu cartão chegou!</h2>
          <EnvelopeReveal key={run} card={CARD} from={GIVER.name}><ReceivedGift pkg={won} mimo={bonus} doubled={doubled} delivered /></EnvelopeReveal>
          <RevealShortcuts onGo={go} />
        </section>
        <div id="debug-mural"><Mural items={items} people={new Map(PEOPLE.map((p) => [p.id, p]))} packages={packages} doubled={doubled} /></div>
        {santaGifts.length > 0 && <SantaGifts items={santaGifts} />}
        <div id="debug-galeria"><Gallery items={items} packages={packages} doubled={doubled} /></div>
        <section id="debug-kits" className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
          <h2 className="text-lg font-bold">🎁 Kits de presente</h2>
          <PackagePicker packages={packages} level={doubled ? 3 : 4} levels={levels} selected={[]} onChange={() => {}} readOnly received={won.key} doubled={doubled} />
        </section>
      </div>
    </div>
  );
}
