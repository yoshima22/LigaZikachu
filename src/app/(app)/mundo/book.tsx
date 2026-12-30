"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, Check, ChevronLeft, ChevronRight, Gem, MapPin, ScrollText, Stamp, Store, Users } from "lucide-react";
import { AMULET, CRAFTS, ITEMS, MATERIALS, REGIONS, REGION_IDS, STAMP_PRIZE, iconUrl, materialIcon, specialtyOf, type RegionId } from "@/lib/world-map/content";
import { badgesIn, type Save } from "@/lib/world-map/game";
import { elementsAt } from "@/lib/world-map/life";
import { MAPS, isRevealed, nameOf, regionOf } from "@/lib/world-map/map";
import { lookUrl } from "@/lib/world-map/spots";
import { FINDS, PEOPLE, QUESTS, QUEST_BY_ID, areasOf, hasFind, homeOf, isKnown, merchantAt, needsOf, personName, questState, whereText } from "@/lib/world-map/story";
import { Pixel, findIcon, needIcon } from "./talk";
import { either, plural } from "./ui";

// Mesmo papel, tinta e couro do Diário do álbum (journal-book.tsx).
const PAPER = "bg-[#e9d7ab] bg-[radial-gradient(ellipse_at_center,#f1e2bb_0%,#e2cd9b_70%,#c9ae76_100%)] text-[#3a2a14]";
const LEATHER = "bg-[linear-gradient(135deg,#4a3120,#2a1a0e_55%,#3a2616)]";
const LINK = "inline font-bold text-[#7a3b1c] underline underline-offset-2 hover:text-[#a04a1c]";
const TURN = "inline-flex min-h-10 items-center gap-1 rounded-full border border-[#c9a45c]/60 bg-[#2a1a0e] px-4 text-sm font-semibold text-[#f1e2bb] hover:bg-[#4a3120] disabled:opacity-40";
const Title = ({ children, small }: { children: ReactNode; small?: string }) => <header className="mb-3 border-b border-[#8a6a35]/50 pb-2"><h3 className="font-serif text-xl font-bold leading-tight sm:text-2xl">{children}</h3>{small && <p className="text-xs font-semibold text-[#7a3b1c]">{small}</p>}</header>;
const chunk = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
type Chapter = { id: string; label: string; Icon: typeof BookOpen; pages: ReactNode[]; marks?: Partial<Record<RegionId, number>> }; // `marks`: página em que cada região começa
/** Junta as páginas das regiões, na ordem da jornada, e guarda onde cada uma começa. */
const byRegion = (pagesOf: (region: RegionId) => ReactNode[]) => { const pages: ReactNode[] = [], marks: Chapter["marks"] = {}; for (const region of REGION_IDS) { const list = pagesOf(region); if (list.length) { marks[region] = pages.length; pages.push(...list); } } return { pages, marks }; };

export function AdventureBook({ save, now, onLocate }: { save: Save; now: number; onLocate: (id: string) => void }) {
  const [chapterId, setChapter] = useState("missoes"), [wanted, setSpread] = useState(0), pageRef = useRef<HTMLDivElement>(null);
  const open = (place: string) => isRevealed(place, badgesIn(save, regionOf(place))), link = (id: string) => <button type="button" onClick={() => onLocate(id)} title={`Mostrar ${nameOf(id)} no mapa`} className={LINK}><MapPin size={12} className="mr-0.5 inline" aria-hidden />{nameOf(id)}</button>;
  const known = QUESTS.map((quest) => ({ quest, state: questState(save, quest) }));
  const active = known.filter(({ state }) => state === "open" || state === "ready"), done = known.filter(({ state }) => state === "done"), offers = known.filter(({ quest, state }) => state === "offer" && save.met.includes(quest.giver)), rumors = known.filter(({ state }) => state === "offer").length - offers.length;

  // ---------- missões: um índice e uma folha por história
  const entries = ([["Em andamento", active], ["Pedidos que você ouviu", offers], ["Concluídas", done]] as [string, typeof known][]).flatMap(([label, list]) => list.map((item, i) => ({ ...item, label: i ? null : label })));
  const front: ReactNode[] = [
    <><Title small="Histórias de Kanto, Johto e Hoenn">Livro de Aventura</Title>
      <p className="font-serif text-sm leading-6 first-letter:float-left first-letter:mr-1 first-letter:text-4xl first-letter:font-bold first-letter:leading-[0.85] first-letter:text-[#7a3b1c]">Cada pessoa do caminho guarda uma história, e algumas precisam de alguém para terminá-la. Converse com todos: quem tem um pedido traz um “!”, e quem espera algo de você traz um “?”.</p>
      <p className="mt-3 font-serif text-sm leading-6">As escolhas mudam o preço das coisas, o fim das histórias e, às vezes, a história que vem depois.</p>
      <p className="mt-4 text-sm font-bold">{plural(done.length, "história concluída", "histórias concluídas")}, {active.length} em andamento.{rumors > 0 && ` ${plural(rumors, "pessoa espera", "pessoas esperam")} para contar a sua.`}</p></>,
    ...(entries.length ? chunk(entries, 13) : [[]]).map((list, page) => <><Title>{page ? "Índice, continuação" : "Índice"}</Title>
      <ul className="text-sm">{list.map(({ quest, state, label }) => { const at = [...active, ...done].findIndex((item) => item.quest === quest); return <li key={quest.id}>{label && <h4 className="mt-2 font-bold text-[#7a3b1c]">{label}</h4>}<button type="button" disabled={at < 0} onClick={() => setSpread(front.length / 2 + at)} className={`flex w-full items-baseline gap-2 py-1 text-left font-serif ${at < 0 ? "" : "hover:text-[#a04a1c]"}`}><span className="font-bold">{quest.title}</span><span aria-hidden className="flex-1 border-b border-dotted border-[#8a6a35]" /><span className="text-xs">{state === "ready" ? "pronta para entregar" : state === "done" ? "fim" : `${personName(quest.giver)}, ${nameOf(homeOf(quest.giver))}`}</span></button></li>; })}</ul>
      {!entries.length && <p className="font-serif text-sm italic">Nada escrito ainda. Procure alguém com um “!” no mapa.</p>}</>),
  ];
  if (front.length % 2) front.push(<p className="grid h-full place-items-center font-serif text-sm italic opacity-60">As histórias começam na próxima página.</p>); // cada história ocupa uma folha aberta
  const quests: ReactNode[] = [
    ...front,
    ...[...active, ...done].flatMap(({ quest, state }) => {
      const giver = PEOPLE.get(quest.giver)!, ending = save.quests[quest.id].ending;
      return [
        <><Title small={quest.kind}>{quest.title}</Title>
          <div className="mb-3 flex items-end gap-3"><span className="grid h-24 w-20 shrink-0 place-items-end justify-center overflow-hidden rounded border-[3px] border-double border-[#8a6a35] bg-[#d9c28d]/60 pb-1"><Pixel src={lookUrl(giver.look!)} className="h-20 w-14 object-bottom" /></span><p className="text-sm"><strong className="font-serif text-base">{personName(quest.giver)}</strong><br />{link(homeOf(quest.giver))}</p></div>
          <p className="font-serif text-sm italic leading-6">“{quest.story}”</p>
          {ending !== undefined && <><p className="mt-3 text-sm"><strong>Sua escolha:</strong> {quest.endings[ending].label}.</p><p className="mt-2 font-serif text-sm leading-6">{quest.endings[ending].epilogue}</p></>}</>,
        <><Title small={state === "done" ? "Tudo entregue" : state === "ready" ? `Volte a ${nameOf(homeOf(quest.giver))} para entregar` : "O que falta reunir"}>{state === "done" ? "O que foi entregue" : "Lista de entrega"}</Title>
          <ul className="space-y-3">{needsOf(save, quest).map((need) => { const got = state === "done" || need.have >= need.need, clue = need.find?.clues[0]; return (
            <li key={need.key} className="flex gap-3"><Pixel src={needIcon(need)} className={`h-11 w-11 rounded border border-[#8a6a35]/50 bg-[#d9c28d]/50 p-0.5 ${got ? "" : "opacity-60 grayscale"}`} />
              <div className="min-w-0 text-sm"><strong className="font-serif">{need.label}</strong>{need.need > 1 && ` ${state === "done" ? need.need : need.have}/${need.need}`} {got && <Check size={15} className="inline text-green-800" aria-label="Conseguido" />}
                {need.find && got && <p className="text-xs italic">{need.find.text}</p>}
                {!got && need.find && (isKnown(save, need.find) ? <p className="text-xs">{whereText(need.find)}. {link(need.find.place)}</p> : clue && <p className="text-xs">Quem sabe: <strong>{personName(clue.who)}</strong>, em {link(homeOf(clue.who))}</p>)}
                {!got && need.item && <p className="text-xs">Item comum. Leve na mochila na hora da entrega.</p>}
                {!got && need.mat && <p className="text-xs">Vasculhe: {MAPS[regionOf(homeOf(quest.giver))].nodes.filter((node) => node.type !== "city" && open(node.id) && elementsAt(node.id).slice(0, 2).includes(need.mat!)).slice(0, 3).map((node, i) => <span key={node.id}>{i > 0 && ", "}{link(node.id)}</span>)}</p>}</div></li>); })}</ul></>,
      ];
    }),
  ];

  // ---------- pessoas dos lugares já visitados
  const people = byRegion((region) => { const folk = [...PEOPLE].filter(([who]) => regionOf(homeOf(who)) === region && save.visited.includes(homeOf(who))), met = folk.filter(([who]) => save.met.includes(who));
  return chunk(folk.sort((a, b) => Number(save.met.includes(b[0])) - Number(save.met.includes(a[0]))), 6).map((list, i) => <><Title small={i ? undefined : `${met.length} de ${folk.length} conhecidas nos lugares por onde você passou`}>{`Gente de ${REGIONS[region].name}`}</Title>
    <ul className="space-y-2.5">{list.map(([who, spot]) => { const friend = save.met.includes(who); return <li key={who} className="flex gap-3"><span className="grid h-14 w-12 shrink-0 place-items-end justify-center overflow-hidden rounded border border-[#8a6a35]/60 bg-[#d9c28d]/60"><Pixel src={lookUrl(spot.look!)} className={`h-12 w-9 object-bottom ${friend ? "" : "opacity-40 brightness-0"}`} /></span><p className="min-w-0 text-xs leading-5"><strong className="font-serif text-sm">{friend ? personName(who) : "Alguém que você não conhece"}</strong>, {link(homeOf(who))}{friend && <><br /><span className="line-clamp-2 italic">“{spot.line}”</span></>}</p></li>; })}</ul></>); });

  // ---------- itens das histórias
  const relics = byRegion((region) => { const things = FINDS.filter((find) => regionOf(homeOf(QUEST_BY_ID.get(find.quest)!.giver)) === region && questState(save, QUEST_BY_ID.get(find.quest)!) !== "hidden"), got = things.filter((find) => hasFind(save, find.id));
  return chunk(things, 6).map((list, i) => <><Title small={i ? undefined : `${got.length} de ${things.length} encontrados. Mais histórias aparecem conforme a névoa some.`}>{`Itens de ${REGIONS[region].name}`}</Title>
    <ul className="space-y-2.5">{list.map((find) => { const quest = QUEST_BY_ID.get(find.quest)!, have = hasFind(save, find.id), asked = quest.id in save.quests, heard = save.clues.includes(find.id), named = have || asked || heard; return (
      <li key={find.id} className="flex gap-3"><Pixel src={findIcon(find)} className={`h-12 w-12 rounded border border-[#8a6a35]/60 bg-[#d9c28d]/60 p-1 ${have ? "" : named ? "opacity-60 grayscale" : "opacity-30 brightness-0"}`} />
        <p className="min-w-0 text-xs leading-5"><strong className="font-serif text-sm">{named ? find.name : "Ainda não se sabe"}</strong><br />{have ? <em>{find.text}</em> : heard || (asked && isKnown(save, find)) ? <>{whereText(find)}. {link(find.place)}</> : asked ? <>Quem sabe: {personName(find.clues[0].who)}, em {link(homeOf(find.clues[0].who))}</> : "Alguém por aí procura por isto."}</p></li>); })}</ul></>); });

  // ---------- selos, uma área por página
  const stamps = byRegion((region) => areasOf(region).map((area) => { const count = area.places.filter((id) => save.visited.includes(id)).length, full = count === area.places.length; return <><Title small={full ? `${REGIONS[region].name}: área completa, prêmio recebido` : `${REGIONS[region].name}: ${count} de ${area.places.length}. Completar vale ${STAMP_PRIZE.coins} moedas e ${STAMP_PRIZE.item[1]}x ${ITEMS[STAMP_PRIZE.item[0]].name}`}>{area.name}</Title>
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{area.places.map((id, i) => { const been = save.visited.includes(id); return <li key={id}><button type="button" onClick={() => onLocate(id)} title={`Mostrar ${nameOf(id)} no mapa`} style={{ rotate: been ? `${((i * 7) % 11) - 5}deg` : undefined }} className={`grid aspect-square w-full place-items-center rounded-full border-2 p-1 text-center font-serif text-[11px] font-bold leading-tight ${been ? "border-double border-[#a8321c] bg-[#a8321c]/10 text-[#a8321c] outline outline-1 outline-offset-[-5px] outline-[#a8321c]/60" : "border-dashed border-[#8a6a35]/60 text-[#3a2a14]/70"}`}>{nameOf(id)}</button></li>; })}</ul></>; }));

  // ---------- o que só existe em certos lugares
  const makers = [...new Set(CRAFTS.map((craft) => craft.who))];
  const row = (key: string, icon: string, title: string, text: ReactNode) => <li key={key} className="flex gap-2.5"><Pixel src={icon} className="h-9 w-9" /><p className="min-w-0 text-xs leading-5"><strong className="font-serif text-sm">{title}</strong><br />{text}</p></li>;
  const materials = chunk(Object.keys(MATERIALS), 6).map((list, i) => <><Title small={i ? undefined : "Vasculhe fora das cidades. Cada lugar dá o seu elemento mais comum."}>{i ? "Materiais" : "Materiais dos elementos"}</Title><ul className="space-y-2.5">{list.map((type) => { const spots = REGION_IDS.flatMap((region) => MAPS[region].nodes.filter((node) => node.type !== "city" && open(node.id) && elementsAt(node.id)[0] === type).slice(0, 2)); return row(type, materialIcon(type), `${MATERIALS[type]} (você tem ${save.mats[type] ?? 0})`, spots.length ? spots.map((node, j) => <span key={node.id}>{j > 0 && ", "}{link(node.id)}</span>) : "Raro ou ainda na névoa."); })}</ul></>);
  const shops = byRegion((region) => [<><Title small="Só vendem na própria cidade, uma por dia">Especialidades de {REGIONS[region].name}</Title><ul className="space-y-2">{REGIONS[region].gyms.map(({ place: city }) => { const id = specialtyOf(city)!; return open(city) ? row(id, iconUrl(id), ITEMS[id].name, <>{ITEMS[id].text} {link(city)}, {ITEMS[id].price} moedas</>) : <li key={id} className="text-xs italic">Uma cidade ainda na névoa.</li>; })}</ul></>]);
  const local: ReactNode[] = [
    ...shops.pages,
    <><Title>Oficinas e mercador</Title><ul className="space-y-3 text-sm">
      {[...makers, AMULET.who].map((who) => <li key={who}><strong className="font-serif">{personName(who)}</strong>, {link(homeOf(who))}<br /><span className="text-xs">{who === AMULET.who ? `${AMULET.n} materiais iguais viram um amuleto do elemento.` : `${CRAFTS.filter((craft) => craft.who === who).map((craft) => `${ITEMS[craft.item].name}: ${craft.n} de ${either(craft.types.map((type) => MATERIALS[type]))}`).join(". ")}.`}</span></li>)}
      <li><strong className="font-serif">Mercadores viajantes</strong><br /><span className="text-xs">Mudam de cidade toda segunda-feira. Esta semana:</span>{REGION_IDS.map((region) => { const merchant = merchantAt(region, now); return <span key={region} className="block text-xs"><strong>{REGIONS[region].name}:</strong> {open(merchant.place) ? <>{link(merchant.place)}, com {merchant.items.map((id) => ITEMS[id].name).join(", ")}.</> : "em uma cidade ainda na névoa."}</span>; })}</li></ul></>,
    ...materials,
  ];

  const chapters: Chapter[] = [{ id: "missoes", label: "Missões", Icon: ScrollText, pages: quests }, { id: "pessoas", label: "Pessoas", Icon: Users, ...people }, { id: "itens", label: "Itens", Icon: Gem, ...relics }, { id: "selos", label: "Selos", Icon: Stamp, ...stamps }, { id: "lugares", label: "Onde achar", Icon: Store, pages: local, marks: shops.marks }];
  const chapter = chapters.find((item) => item.id === chapterId)!, spreads = chunk(chapter.pages, 2), spread = Math.min(wanted, Math.max(0, spreads.length - 1)), [left, right] = spreads[spread] ?? [];
  const turn = (id: string, to: number) => { setChapter(id); setSpread(to); };

  // A folha vira: a página da direita gira em torno da lombada.
  useEffect(() => { if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) pageRef.current?.animate([{ transform: "perspective(1600px) rotateY(-80deg)", opacity: 0.3 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.45,.05,.25,1)" }); }, [chapterId, spread]);

  return (
    <section aria-label="Livro de Aventura" className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-2 px-2 sm:px-6">
        <div role="tablist" aria-label="Capítulos" className="flex flex-wrap gap-1">{chapters.map(({ id, label, Icon }) => <button key={id} type="button" role="tab" aria-selected={id === chapterId} onClick={() => turn(id, 0)} className={`inline-flex min-h-10 items-center gap-1.5 rounded-t-lg border border-b-0 px-3 font-serif text-sm font-bold ${id === chapterId ? "border-[#c9a45c] bg-[#e9d7ab] text-[#3a2a14]" : "border-[#5c4126] bg-[#3a2616] text-[#d9c28d] hover:bg-[#4a3120]"}`}><Icon size={15} className="max-sm:hidden" /> {label}</button>)}</div>
        {chapter.marks && <div role="group" aria-label="Ir para a região" className="mb-1 flex gap-1">{REGION_IDS.map((id) => { const page = chapter.marks![id]; return <button key={id} type="button" disabled={page === undefined} title={page === undefined ? "Nada escrito sobre esta região ainda" : undefined} onClick={() => setSpread(Math.floor(page! / 2))} className="min-h-9 rounded-lg border border-[#5c4126] bg-[#2a1a0e] px-3 text-xs font-semibold text-[#f1e2bb] hover:bg-[#4a3120] disabled:opacity-40">{REGIONS[id].name}</button>; })}</div>}
      </div>
      <div className={`rounded-2xl p-2.5 shadow-2xl shadow-black/60 sm:p-4 ${LEATHER}`}>
        <div className="grid gap-px overflow-hidden rounded-lg bg-[#5c4126] md:grid-cols-2">
          <div className={`min-h-[300px] p-5 md:min-h-[540px] md:p-8 md:shadow-[inset_-28px_0_36px_-26px_rgba(58,42,20,.75)] ${PAPER}`}>{left ?? <><Title>{chapter.label}</Title><p className="font-serif text-sm italic">Páginas em branco. Ande um pouco mais pelo mundo.</p></>}</div>
          <div ref={pageRef} className={`origin-left p-5 md:min-h-[540px] md:p-8 md:shadow-[inset_28px_0_36px_-26px_rgba(58,42,20,.75)] ${PAPER} ${right ? "" : "max-md:hidden"}`}>{right}</div>
        </div>
        <div className="mt-3 flex items-center justify-center gap-4 text-sm text-[#f1e2bb]"><button type="button" className={TURN} disabled={spread === 0} onClick={() => setSpread(spread - 1)}><ChevronLeft size={16} /> Voltar</button><span className="tabular-nums">{spread + 1} de {Math.max(1, spreads.length)}</span><button type="button" className={TURN} disabled={spread >= spreads.length - 1} onClick={() => setSpread(spread + 1)}>Virar <ChevronRight size={16} /></button></div>
      </div>
    </section>
  );
}
