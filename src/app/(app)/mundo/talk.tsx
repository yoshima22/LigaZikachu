"use client";

import { useState, type ReactNode } from "react";
import { Coins, Hammer, Lightbulb, ScrollText } from "lucide-react";
import { AMULET, CRAFTS, ITEMS, MATERIALS, QUEST_PAY, iconUrl, materialIcon } from "@/lib/world-map/content";
import type { Spot } from "@/lib/world-map/kit";
import type { Find, Quest } from "@/lib/world-map/quests";
import { FINDS, QUEST_BY_ID, cluesFrom, hasFind, isKnown, needsOf, payMaterials, questState, questsFrom, tipOf, whereText, whoIs, type Need } from "@/lib/world-map/story";
import type { Game } from "./use-game";
import { BUTTON, either } from "./ui";

export const findIcon = (find: Find) => iconUrl(`missao-${find.icon}`);
export const needIcon = (need: Need) => (need.find ? findIcon(need.find) : need.item ? iconUrl(need.item) : materialIcon(need.mat!));
export function Pixel({ src, className = "h-9 w-9" }: { src: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" className={`shrink-0 object-contain [image-rendering:pixelated] ${className}`} />;
}
const Says = ({ children, icon }: { children: ReactNode; icon?: string }) => <p className="flex items-center gap-2 rounded-2xl rounded-tl-none bg-white/5 px-4 py-3 text-sm text-slate-100">{icon && <Pixel src={icon} />}<span>“{children}”</span></p>;
const Answer = ({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) => <button type="button" disabled={disabled} onClick={onClick} className="flex min-h-10 w-full items-center gap-2 rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-left text-sm font-semibold text-amber-50 hover:border-amber-200 hover:bg-amber-300/20 disabled:cursor-not-allowed disabled:opacity-50">{children}</button>;

/** Conversa com quem está no mesmo lugar: pistas, pedidos, itens guardados e oficinas. */
export function Talk({ game, spot }: { game: Game; spot: Spot }) {
  const { save, now, dispatch } = game, who = whoIs(spot), [said, setSaid] = useState<string | null>(null);
  const clues = cluesFrom(save, who), quests = questsFrom(who).map((quest) => ({ quest, state: questState(save, quest) })), kept = FINDS.filter((find) => find.from === who && !hasFind(save, find.id) && questState(save, QUEST_BY_ID.get(find.quest)!) === "open");
  const quest = (["ready", "offer", "open", "done"] as const).flatMap((state) => quests.filter((item) => item.state === state))[0], recipes = CRAFTS.map((craft, index) => ({ ...craft, index })).filter((craft) => craft.who === who), busy = quest && quest.state !== "done";
  return (
    <div className="space-y-3">
      {said && <Says>{said}</Says>}
      {clues.map(({ find, line }) => <Says key={find.id} icon={findIcon(find)}>{line}</Says>)}
      {quest && <Request game={game} {...quest} onSay={setSaid} />}
      {kept.map((find) => <Keeper key={find.id} game={game} find={find} onSay={setSaid} />)}
      {recipes.length > 0 && <div className="space-y-2"><h3 className="flex items-center gap-1.5 text-sm font-semibold text-white"><Hammer size={14} /> Oficina</h3>{recipes.map((craft) => {
        const owned = craft.types.reduce((sum, type) => sum + (save.mats[type] ?? 0), 0);
        return <div key={craft.index} className="flex items-center gap-2"><Pixel src={iconUrl(craft.item)} /><span className="min-w-0 flex-1"><strong className="text-slate-100">{ITEMS[craft.item].name}</strong><br />{craft.n} de: {either(craft.types.map((type) => MATERIALS[type]))}</span><button type="button" disabled={!payMaterials(save.mats, craft.types, craft.n)} className={`${BUTTON} shrink-0`} onClick={() => dispatch({ type: "craft", index: craft.index })}>Fazer ({Math.min(owned, craft.n)}/{craft.n})</button></div>;
      })}<p className="text-slate-400">Materiais se acham vasculhando fora das cidades.</p></div>}
      {who === AMULET.who && <div className="space-y-2"><h3 className="flex items-center gap-1.5 text-sm font-semibold text-white"><Hammer size={14} /> Amuletos</h3><p>Com {AMULET.n} materiais iguais, os mascotes daquele elemento entram com 20% mais Força nas próximas {AMULET.left} lutas.</p>
        <div className="flex flex-wrap gap-1.5">{Object.keys(MATERIALS).filter((type) => save.mats[type]).map((type) => <button key={type} type="button" disabled={save.mats[type] < AMULET.n || Boolean(save.boost)} className={BUTTON} onClick={() => dispatch({ type: "amulet", element: type })}><Pixel src={materialIcon(type)} className="h-6 w-6" /> {MATERIALS[type]} {Math.min(save.mats[type], AMULET.n)}/{AMULET.n}</button>)}</div>
        {!Object.keys(save.mats).length && <p className="text-slate-400">Você ainda não tem materiais. Vasculhe fora das cidades.</p>}</div>}
      {!clues.length && !busy && !kept.length && <p className="flex gap-2 rounded-xl border border-cyan-300/20 bg-cyan-950/20 px-3 py-2 text-cyan-50"><Lightbulb size={15} className="mt-0.5 shrink-0 text-cyan-300" /> {tipOf(save, who, now)}</p>}
    </div>
  );
}

function Request({ game, quest, state, onSay }: { game: Game; quest: Quest; state: string; onSay: (line: string | null) => void }) {
  const { save, dispatch } = game, mine = save.quests[quest.id];
  if (state === "done") return <p className="flex gap-2 rounded-xl border border-emerald-400/30 bg-emerald-950/30 px-3 py-2 text-emerald-50"><ScrollText size={15} className="mt-0.5 shrink-0" /> <span><strong>{quest.title}.</strong> {quest.endings[mine.ending!].epilogue}</span></p>;
  return (
    <section className="space-y-2 rounded-2xl border border-amber-300/40 bg-amber-950/20 p-3">
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-amber-100"><ScrollText size={15} /> {quest.title} <span className="ml-auto rounded-full border border-amber-300/40 px-2 text-xs font-semibold">{quest.kind}</span></h3>
      <Says>{quest.story}</Says>
      {state === "offer" ? <>
        <Answer onClick={async () => { onSay(null); if (await dispatch({ type: "accept", quest: quest.id, paid: false })) onSay("Sem cobrar nada? Não vou esquecer disso."); }}>“Eu ajudo. Não precisa pagar.”</Answer>
        <Answer onClick={async () => { onSay(null); if (await dispatch({ type: "accept", quest: quest.id, paid: true })) onSay("Justo. Aqui está o adiantado, conto com você."); }}>“Ajudo por {QUEST_PAY.ahead} moedas adiantadas.”</Answer>
        <p className="text-slate-400">Quem ajuda sem cobrar recebe metade a mais no fim.</p>
      </> : <>
        <ul className="space-y-1.5">{needsOf(save, quest).map((need) => <li key={need.key} className={`flex items-center gap-2 ${need.have >= need.need ? "text-emerald-200" : ""}`}><Pixel src={needIcon(need)} className={`h-8 w-8 ${need.have >= need.need ? "" : "opacity-50 grayscale"}`} /><span className="min-w-0 flex-1"><strong className="text-slate-100">{need.label}</strong> {need.have}/{need.need}{need.find && need.have < need.need && <><br />{isKnown(save, need.find) ? `${whereText(need.find)}.` : "Pergunte por aí, ou veja no livro quem sabe."}</>}</span></li>)}</ul>
        {state === "ready" && <><p className="font-semibold text-amber-100">Você trouxe tudo. O que fazer agora? A escolha muda o fim da história e o prêmio.</p>{quest.endings.map((ending, i) => <Answer key={ending.label} onClick={async () => { if (await dispatch({ type: "deliver", quest: quest.id, ending: i })) onSay(ending.reply); }}>{ending.label}</Answer>)}</>}
      </>}
    </section>
  );
}

/** Quem guarda um item: a resposta decide se ele sai de graça, pago ou só depois de pagar pela ofensa. */
function Keeper({ game, find, onSay }: { game: Game; find: Find; onSay: (line: string) => void }) {
  const { save, dispatch } = game, angry = save.offended.includes(find.id), replies = find.replies!.map((reply, index) => ({ ...reply, index })), turn = find.id.length % replies.length;
  return (
    <section className="space-y-2 rounded-2xl border border-amber-300/40 bg-amber-950/20 p-3">
      <h3 className="flex items-center gap-2 text-sm font-bold text-amber-100"><Pixel src={findIcon(find)} /> {find.name}</h3>
      <Says>{angry ? "Você de novo? Agora só pagando." : find.ask}</Says>
      {[...replies.slice(turn), ...replies.slice(0, turn)].filter((reply) => !angry || typeof reply.cost === "number").map((reply) => <Answer key={reply.label} disabled={typeof reply.cost === "number" && save.coins < reply.cost} onClick={async () => { if (await dispatch({ type: "ask", find: find.id, reply: reply.index })) onSay(reply.reply); }}><span className="flex-1">{reply.label}</span>{typeof reply.cost === "number" && <span className="flex items-center gap-1 text-xs"><Coins size={13} /> {reply.cost}</span>}</Answer>)}
    </section>
  );
}
