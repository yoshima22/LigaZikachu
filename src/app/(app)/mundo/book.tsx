"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, Check, ChevronLeft, ChevronRight, Gem, Lock, MapPin, ScrollText, Stamp, Store, Users } from "lucide-react";
import { AMULET, CRAFTS, ITEMS, MATERIALS, REGIONS, REGION_IDS, STAMP_PRIZE, iconUrl, materialIcon, specialtyOf, type RegionId } from "@/lib/world-map/content";
import { badgesIn, reached, type Save } from "@/lib/world-map/game";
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
const TURN = "inline-flex min-h-11 items-center justify-center gap-1 rounded-full border border-[#c9a45c]/60 bg-[#2a1a0e] px-3 text-sm font-semibold text-[#f1e2bb] hover:bg-[#4a3120] disabled:opacity-40 md:h-24 md:w-11 md:px-0";
const Title = ({ children, small }: { children: ReactNode; small?: string }) => <header className="mb-4 border-b-4 border-double border-[#8a6a35]/60 pb-2"><h3 className="font-serif text-xl font-bold leading-tight sm:text-2xl">{children}</h3>{small && <p className="text-xs font-semibold text-[#7a3b1c]">{small}</p>}</header>;
const chunk = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
type View = { id: string; spread: number };
type Page = { title: string; small?: string; body: ReactNode };
type Chapter = { id: string; label: string; Icon: typeof BookOpen; tint: string; count?: string; text: string; pages: Page[]; marks?: Partial<Record<RegionId, number>> }; // `marks`: página em que cada região começa
/** Junta as páginas das regiões, na ordem da jornada, e guarda onde cada uma começa. */
const byRegion = (regions: RegionId[], pagesOf: (region: RegionId) => Page[]) => { const pages: Page[] = [], marks: Chapter["marks"] = {}; for (const region of regions) { const list = pagesOf(region); if (list.length) { marks[region] = pages.length; pages.push(...list); } } return { pages, marks }; };

export function AdventureBook({ save, now, onLocate }: { save: Save; now: number; onLocate: (id: string) => void }) {
  const [{ id: chapterId, spread: wanted }, setView] = useState<View>({ id: "inicio", spread: 0 }), [flip, setFlip] = useState<(View & { dir: 1 | -1 }) | null>(null); // `flip`: de onde a folha está saindo
  const bookRef = useRef<HTMLDivElement>(null), leafRef = useRef<HTMLDivElement>(null);
  const been = REGION_IDS.filter((id) => reached(save, id)); // o livro só fala de onde o jogador já esteve
  const open = (place: string) => been.includes(regionOf(place)) && isRevealed(place, badgesIn(save, regionOf(place))), link = (id: string) => <button type="button" onClick={() => onLocate(id)} title={`Mostrar ${nameOf(id)} no mapa`} className={LINK}><MapPin size={12} className="mr-0.5 inline" aria-hidden />{nameOf(id)}</button>;
  const known = QUESTS.map((quest) => ({ quest, state: questState(save, quest) }));
  const active = known.filter(({ state }) => state === "open" || state === "ready"), done = known.filter(({ state }) => state === "done"), offers = known.filter(({ quest, state }) => state === "offer" && save.met.includes(quest.giver)), rumors = known.filter(({ state }) => state === "offer").length - offers.length;

  // ---------- missões: um índice e uma folha por história
  const entries = ([["Em andamento", active], ["Pedidos que você ouviu", offers], ["Concluídas", done]] as [string, typeof known][]).flatMap(([label, list]) => list.map((item, i) => ({ ...item, label: i ? null : label })));
  const intro: Page = { title: "Livro de Aventura", small: `Histórias de ${new Intl.ListFormat("pt-BR").format(been.map((id) => REGIONS[id].name))}`, body: <>
      <p className="font-serif text-sm leading-6 first-letter:float-left first-letter:mr-1 first-letter:text-4xl first-letter:font-bold first-letter:leading-[0.85] first-letter:text-[#7a3b1c]">Cada pessoa do caminho guarda uma história, e algumas precisam de alguém para terminá-la. Converse com todos: quem tem um pedido traz um “!”, e quem espera algo de você traz um “?”.</p>
      <p className="mt-3 font-serif text-sm leading-6">As escolhas mudam o preço das coisas, o fim das histórias e, às vezes, a história que vem depois.</p>
      <p className="mt-4 text-sm font-bold">{plural(done.length, "história concluída", "histórias concluídas")}, {active.length} em andamento.{rumors > 0 && ` ${plural(rumors, "pessoa espera", "pessoas esperam")} para contar a sua.`}</p></> };
  const front: Page[] = [
    ...(entries.length ? chunk(entries, 13) : [[]]).map((list, page) => ({ title: page ? "Índice, continuação" : "Índice das missões", small: page ? undefined : "Toque numa história para abrir a página dela", body: <>
      <ul className="text-sm">{list.map(({ quest, state, label }) => { const at = [...active, ...done].findIndex((item) => item.quest === quest); return <li key={quest.id}>{label && <h4 className="mt-2 font-bold text-[#7a3b1c]">{label}</h4>}<button type="button" disabled={at < 0} onClick={() => turn("missoes", front.length / 2 + at)} className={`flex w-full items-baseline gap-2 py-1 text-left font-serif ${at < 0 ? "" : "hover:text-[#a04a1c]"}`}><span className="font-bold">{quest.title}</span><span aria-hidden className="flex-1 border-b border-dotted border-[#8a6a35]" /><span className="text-xs">{state === "ready" ? "pronta para entregar" : state === "done" ? "fim" : `${personName(quest.giver)}, ${nameOf(homeOf(quest.giver))}`}</span></button></li>; })}</ul>
      {!entries.length && <p className="font-serif text-sm italic">Nada escrito ainda. Procure alguém com um “!” no mapa.</p>}</> })),
  ];
  if (front.length % 2) front.push({ title: "", body: <p className="grid h-full min-h-40 place-items-center font-serif text-sm italic opacity-60">{active.length + done.length ? "As histórias começam na próxima página." : "Suas histórias vão ocupar estas páginas."}</p> }); // cada história ocupa uma folha aberta
  const quests: Page[] = [
    ...front,
    ...[...active, ...done].flatMap(({ quest, state }) => {
      const giver = PEOPLE.get(quest.giver)!, ending = save.quests[quest.id].ending;
      return [
        { title: quest.title, small: quest.kind, body: <>
          <div className="mb-3 flex items-end gap-3"><span className="grid h-24 w-20 shrink-0 place-items-end justify-center overflow-hidden rounded border-[3px] border-double border-[#8a6a35] bg-[#d9c28d]/60 pb-1"><Pixel src={lookUrl(giver.look!)} className="h-20 w-14 object-bottom" /></span><p className="text-sm"><strong className="font-serif text-base">{personName(quest.giver)}</strong><br />{link(homeOf(quest.giver))}</p></div>
          <p className="font-serif text-sm italic leading-6">“{quest.story}”</p>
          {ending !== undefined && <><p className="mt-3 text-sm"><strong>Sua escolha:</strong> {quest.endings[ending].label}.</p><p className="mt-2 font-serif text-sm leading-6">{quest.endings[ending].epilogue}</p></>}</> },
        { title: state === "done" ? "O que foi entregue" : "Lista de entrega", small: state === "done" ? "Tudo entregue" : state === "ready" ? `Volte a ${nameOf(homeOf(quest.giver))} para entregar` : "O que falta reunir", body: <>
          <ul className="space-y-3">{needsOf(save, quest).map((need) => { const got = state === "done" || need.have >= need.need, clue = need.find?.clues[0]; return (
            <li key={need.key} className="flex gap-3"><Pixel src={needIcon(need)} className={`h-11 w-11 rounded border border-[#8a6a35]/50 bg-[#d9c28d]/50 p-0.5 ${got ? "" : "opacity-60 grayscale"}`} />
              <div className="min-w-0 text-sm"><strong className="font-serif">{need.label}</strong>{need.need > 1 && ` ${state === "done" ? need.need : need.have}/${need.need}`} {got && <Check size={15} className="inline text-green-800" aria-label="Conseguido" />}
                {need.find && got && <p className="text-xs italic">{need.find.text}</p>}
                {!got && need.find && (isKnown(save, need.find) ? <p className="text-xs">{whereText(need.find)}. {link(need.find.place)}</p> : clue && <p className="text-xs">Quem sabe: <strong>{personName(clue.who)}</strong>, em {link(homeOf(clue.who))}</p>)}
                {!got && need.item && <p className="text-xs">Item comum. Leve na mochila na hora da entrega.</p>}
                {!got && need.mat && <p className="text-xs">Vasculhe: {MAPS[regionOf(homeOf(quest.giver))].nodes.filter((node) => node.type !== "city" && open(node.id) && elementsAt(node.id).slice(0, 2).includes(need.mat!)).slice(0, 3).map((node, i) => <span key={node.id}>{i > 0 && ", "}{link(node.id)}</span>)}</p>}</div></li>); })}</ul></> },
      ];
    }),
  ];

  // ---------- pessoas dos lugares já visitados
  const people = byRegion(been, (region) => { const folk = [...PEOPLE].filter(([who]) => regionOf(homeOf(who)) === region && save.visited.includes(homeOf(who))), met = folk.filter(([who]) => save.met.includes(who));
  return chunk(folk.sort((a, b) => Number(save.met.includes(b[0])) - Number(save.met.includes(a[0]))), 6).map((list, i) => ({ title: `Gente de ${REGIONS[region].name}`, small: i ? undefined : `${met.length} de ${folk.length} conhecidas nos lugares por onde você passou`, body: <>
    <ul className="space-y-2.5">{list.map(([who, spot]) => { const friend = save.met.includes(who); return <li key={who} className="flex gap-3"><span className="grid h-14 w-12 shrink-0 place-items-end justify-center overflow-hidden rounded border border-[#8a6a35]/60 bg-[#d9c28d]/60"><Pixel src={lookUrl(spot.look!)} className={`h-12 w-9 object-bottom ${friend ? "" : "opacity-40 brightness-0"}`} /></span><p className="min-w-0 text-xs leading-5"><strong className="font-serif text-sm">{friend ? personName(who) : "Alguém que você não conhece"}</strong>, {link(homeOf(who))}{friend && <><br /><span className="line-clamp-2 italic">“{spot.line}”</span></>}</p></li>; })}</ul></> })); });

  // ---------- itens das histórias
  const relics = byRegion(been, (region) => { const things = FINDS.filter((find) => regionOf(homeOf(QUEST_BY_ID.get(find.quest)!.giver)) === region && questState(save, QUEST_BY_ID.get(find.quest)!) !== "hidden"), got = things.filter((find) => hasFind(save, find.id));
  return chunk(things, 6).map((list, i) => ({ title: `Itens de ${REGIONS[region].name}`, small: i ? undefined : `${got.length} de ${things.length} encontrados. Mais histórias aparecem conforme a névoa some.`, body: <>
    <ul className="space-y-2.5">{list.map((find) => { const quest = QUEST_BY_ID.get(find.quest)!, have = hasFind(save, find.id), asked = quest.id in save.quests, heard = save.clues.includes(find.id), named = have || asked || heard; return (
      <li key={find.id} className="flex gap-3"><Pixel src={findIcon(find)} className={`h-12 w-12 rounded border border-[#8a6a35]/60 bg-[#d9c28d]/60 p-1 ${have ? "" : named ? "opacity-60 grayscale" : "opacity-30 brightness-0"}`} />
        <p className="min-w-0 text-xs leading-5"><strong className="font-serif text-sm">{named ? find.name : "Ainda não se sabe"}</strong><br />{have ? <em>{find.text}</em> : heard || (asked && isKnown(save, find)) ? <>{whereText(find)}. {link(find.place)}</> : asked ? <>Quem sabe: {personName(find.clues[0].who)}, em {link(homeOf(find.clues[0].who))}</> : "Alguém por aí procura por isto."}</p></li>); })}</ul></> })); });

  // ---------- selos, uma área por página
  const stamps = byRegion(been, (region) => areasOf(region).map((area) => { const count = area.places.filter((id) => save.visited.includes(id)).length, full = count === area.places.length; return { title: area.name, small: full ? `${REGIONS[region].name}: área completa, prêmio recebido` : `${REGIONS[region].name}: ${count} de ${area.places.length}. Completar vale ${STAMP_PRIZE.coins} moedas e ${STAMP_PRIZE.item[1]}x ${ITEMS[STAMP_PRIZE.item[0]].name}`, body: <>
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{area.places.map((id, i) => { const been = save.visited.includes(id); return <li key={id}><button type="button" onClick={() => onLocate(id)} title={`Mostrar ${nameOf(id)} no mapa`} style={{ rotate: been ? `${((i * 7) % 11) - 5}deg` : undefined }} className={`grid aspect-square w-full place-items-center rounded-full border-2 p-1 text-center font-serif text-[11px] font-bold leading-tight ${been ? "border-double border-[#a8321c] bg-[#a8321c]/10 text-[#a8321c] outline outline-1 outline-offset-[-5px] outline-[#a8321c]/60" : "border-dashed border-[#8a6a35]/60 text-[#3a2a14]/70"}`}>{nameOf(id)}</button></li>; })}</ul></> }; }));

  // ---------- o que só existe em certos lugares
  const makers = [...new Set(CRAFTS.map((craft) => craft.who))];
  const row = (key: string, icon: string, title: string, text: ReactNode) => <li key={key} className="flex gap-2.5"><Pixel src={icon} className="h-9 w-9" /><p className="min-w-0 text-xs leading-5"><strong className="font-serif text-sm">{title}</strong><br />{text}</p></li>;
  const materials = chunk(Object.keys(MATERIALS), 5).map((list, i): Page => ({ title: i ? "Materiais, continuação" : "Materiais dos elementos", small: i ? undefined : "Vasculhe fora das cidades. Cada lugar dá o seu elemento mais comum.", body: <ul className="space-y-2.5">{list.map((type) => { const spots = REGION_IDS.flatMap((region) => MAPS[region].nodes.filter((node) => node.type !== "city" && open(node.id) && elementsAt(node.id)[0] === type).slice(0, 2)); return row(type, materialIcon(type), `${MATERIALS[type]} (você tem ${save.mats[type] ?? 0})`, spots.length ? spots.map((node, j) => <span key={node.id}>{j > 0 && ", "}{link(node.id)}</span>) : "Raro ou ainda na névoa."); })}</ul> }));
  const shops = byRegion(been, (region) => [{ title: `Especialidades de ${REGIONS[region].name}`, small: "Só vendem na própria cidade, uma por dia", body: <ul className="space-y-2">{REGIONS[region].gyms.map(({ place: city }) => { const id = specialtyOf(city)!; return open(city) ? row(id, iconUrl(id), ITEMS[id].name, <>{ITEMS[id].text} {link(city)}, {ITEMS[id].price} moedas</>) : <li key={id} className="text-xs italic">Uma cidade ainda na névoa.</li>; })}</ul> }]);
  const local: Page[] = [
    ...shops.pages,
    { title: "Oficinas e mercador", body: <ul className="space-y-3 text-sm">
      {[...makers, AMULET.who].filter((who) => been.includes(regionOf(homeOf(who)))).map((who) => <li key={who}><strong className="font-serif">{personName(who)}</strong>, {link(homeOf(who))}<br /><span className="text-xs">{who === AMULET.who ? `${AMULET.n} materiais iguais viram um amuleto do elemento.` : `${CRAFTS.filter((craft) => craft.who === who).map((craft) => `${ITEMS[craft.item].name}: ${craft.n} de ${either(craft.types.map((type) => MATERIALS[type]))}`).join(". ")}.`}</span></li>)}
      <li><strong className="font-serif">Mercadores viajantes</strong><br /><span className="text-xs">Mudam de cidade toda segunda-feira. Esta semana:</span>{been.map((region) => { const merchant = merchantAt(region, now); return <span key={region} className="block text-xs"><strong>{REGIONS[region].name}:</strong> {open(merchant.place) ? <>{link(merchant.place)}, com {merchant.items.map((id) => ITEMS[id].name).join(", ")}.</> : "em uma cidade ainda na névoa."}</span>; })}</li></ul> },
    ...materials,
  ];

  const metCount = [...PEOPLE.keys()].filter((who) => save.met.includes(who)).length, foundCount = FINDS.filter((find) => hasFind(save, find.id)).length, stamped = been.flatMap((id) => MAPS[id].nodes), stampCount = stamped.filter((node) => save.visited.includes(node.id)).length;
  const parts: Chapter[] = [
    { id: "missoes", label: "Missões", Icon: ScrollText, tint: "#9c3b22", text: "As histórias que você aceitou e o que falta em cada uma", count: plural(active.length + done.length, "história", "histórias"), pages: quests },
    { id: "pessoas", label: "Pessoas", Icon: Users, tint: "#3f6b4a", text: "Quem você conheceu e onde mora", count: plural(metCount, "conhecida", "conhecidas"), ...people },
    { id: "itens", label: "Itens", Icon: Gem, tint: "#7a4a8c", text: "Objetos das histórias e onde procurar", count: plural(foundCount, "encontrado", "encontrados"), ...relics },
    { id: "selos", label: "Selos", Icon: Stamp, tint: "#a8641c", text: "Carimbos dos lugares por onde passou", count: `${stampCount} de ${stamped.length}`, ...stamps },
    { id: "lugares", label: "Onde achar", Icon: Store, tint: "#2f5f86", text: "Especialidades, oficinas, mercador e materiais", pages: local, marks: shops.marks },
  ];
  const chapters: Chapter[] = [{ id: "inicio", label: "Início", Icon: BookOpen, tint: "#6b4a24", text: "", pages: [intro, { title: "Capítulos", small: "Toque para abrir. As setas do teclado também viram a página.", body: <ul className="space-y-2">{parts.map(({ id, label, Icon, tint, text, count }) => <li key={id}><button type="button" onClick={() => turn(id, 0)} className="flex w-full items-center gap-3 rounded-lg border border-[#8a6a35]/50 bg-[#f6ebcb]/50 p-2.5 text-left hover:border-[#7a3b1c] hover:bg-[#f6ebcb]"><span style={{ background: tint }} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#f6ebcb] shadow-inner"><Icon size={20} aria-hidden /></span><span className="min-w-0 flex-1"><strong className="block font-serif text-base leading-5">{label}</strong><span className="text-xs">{text}</span></span>{count && <span className="shrink-0 text-xs font-bold text-[#7a3b1c]">{count}</span>}</button></li>)}</ul> }] }, ...parts];
  const order = chapters.findIndex((item) => item.id === chapterId), chapter = chapters[order], sheets = (item: Chapter) => Math.max(1, Math.ceil(item.pages.length / 2)), total = sheets(chapter), spread = Math.min(wanted, total - 1);
  const wide = () => window.matchMedia("(min-width: 768px)").matches, calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const turn = (id: string, to: number) => {
    const ahead = chapters.findIndex((item) => item.id === id) - order || to - spread;
    if (!ahead) return;
    setView({ id, spread: to }); setFlip(wide() && !calm() ? { id: chapterId, spread, dir: ahead > 0 ? 1 : -1 } : null);
    if (!wide()) bookRef.current?.scrollIntoView({ block: "start" }); // no celular as páginas ficam uma sobre a outra: volta ao topo delas
  };
  // No fim de um capítulo, virar a página abre o seguinte.
  const back = spread > 0 ? () => turn(chapterId, spread - 1) : order > 0 ? () => turn(chapters[order - 1].id, sheets(chapters[order - 1]) - 1) : null;
  const forward = spread < total - 1 ? () => turn(chapterId, spread + 1) : order < chapters.length - 1 ? () => turn(chapters[order + 1].id, 0) : null;
  const keys = useRef({ back, forward }); keys.current = { back, forward };
  useEffect(() => {
    const press = (event: KeyboardEvent) => { if (event.altKey || event.ctrlKey || event.metaKey || (event.target as Element).closest?.("input, select, textarea, [role=dialog]")) return; if (event.key === "ArrowLeft") keys.current.back?.(); if (event.key === "ArrowRight") keys.current.forward?.(); };
    window.addEventListener("keydown", press); return () => window.removeEventListener("keydown", press);
  }, []);

  // Uma folha de verdade: na frente a página que sai, no verso a que chega, girando na lombada por cima das outras duas.
  useEffect(() => {
    const leaf = leafRef.current; if (!flip || !leaf) return;
    const timing = { duration: 750, easing: "cubic-bezier(.45,.05,.35,1)", fill: "forwards" } as const;
    const spin = leaf.animate([{ transform: "rotateY(0deg)" }, { transform: `rotateY(${-180 * flip.dir}deg)` }], timing);
    leaf.querySelectorAll("[data-shade]").forEach((shade) => shade.animate([{ opacity: 0 }, { opacity: 0.45 }, { opacity: 0 }], timing));
    spin.onfinish = () => setFlip(null);
    return () => { spin.onfinish = null; };
  }, [flip]);

  const names = Array.from({ length: total }, (_, i) => [...new Set(chapter.pages.slice(i * 2, i * 2 + 2).map((page) => page.title).filter(Boolean))].slice(0, chapterId === "missoes" ? 1 : 2).join(" e ") || chapter.label);
  const first = (item: Chapter, at: number) => chapters.slice(0, chapters.indexOf(item)).reduce((sum, one) => sum + sheets(one) * 2, 0) + at * 2 + 1; // numeração corrida do livro
  const sheet = (view: View, side: 0 | 1) => {
    const item = chapters.find((one) => one.id === view.id)!, page: Page | undefined = item.pages[view.spread * 2 + side], number = first(item, view.spread) + side;
    return <div className={`relative flex h-full min-w-0 flex-col p-5 sm:p-7 md:p-9 md:pb-6 ${side ? "md:rounded-r-lg md:shadow-[inset_28px_0_36px_-26px_rgba(58,42,20,.75)]" : "min-h-[300px] md:rounded-l-lg md:shadow-[inset_-28px_0_36px_-26px_rgba(58,42,20,.75)]"} ${PAPER} ${side && !page ? "max-md:hidden" : ""}`}>
      <span aria-hidden className="pointer-events-none absolute inset-2.5 rounded border border-[#8a6a35]/35 sm:inset-3.5" />
      <div key={`${view.id}${view.spread}`} className="relative min-h-0 flex-1 [scrollbar-color:#8a6a35_transparent] [scrollbar-width:thin] md:-mr-3 md:overflow-y-auto md:pr-3">{page ? <>{page.title && <Title small={page.small}>{page.title}</Title>}{page.body}</> : !side && <><Title>{item.label}</Title><p className="font-serif text-sm italic">Páginas em branco. Ande um pouco mais pelo mundo.</p></>}</div>
      <p aria-hidden className={`relative mt-3 font-serif text-xs text-[#7a3b1c] ${side ? "text-right" : ""}`}>{side ? `${item.label}, ${number}` : `${number}, Livro de Aventura`}</p>
    </div>;
  };
  const here: View = { id: chapterId, spread }, ahead = flip?.dir === 1;
  const face = (view: View, side: 0 | 1, verso = false) => <div className={`absolute inset-0 [backface-visibility:hidden] ${verso ? "[transform:rotateY(180deg)]" : ""}`}>{sheet(view, side)}<span data-shade className="pointer-events-none absolute inset-0 bg-[#2a1a0e] opacity-0" /></div>;
  // Na borda do capítulo, o botão diz para qual ele leva.
  const backTo = spread > 0 || !order ? "Voltar" : `Voltar para ${chapters[order - 1].label}`, forwardTo = spread < total - 1 || order === chapters.length - 1 ? "Avançar" : `Ir para ${chapters[order + 1].label}`;
  return (
    <section aria-label="Livro de Aventura" className="mx-auto max-w-6xl md:pb-6">
      <div role="group" aria-label="Capítulos" className="flex gap-1 overflow-x-auto px-3 sm:px-8">{chapters.map(({ id, label, Icon, tint }) => <button key={id} type="button" aria-pressed={id === chapterId} onClick={() => turn(id, 0)} style={{ background: tint }} className={`inline-flex shrink-0 items-center gap-1.5 rounded-t-xl px-3.5 font-serif text-sm font-bold text-[#fbf1d6] ${id === chapterId ? "min-h-12" : "mt-1.5 min-h-10 opacity-75 hover:opacity-100"}`}><Icon size={15} aria-hidden /> {label}</button>)}</div>
      <div className={`rounded-2xl border-t-4 p-2.5 shadow-2xl shadow-black/60 sm:p-4 ${LEATHER}`} style={{ borderColor: chapter.tint }}>
        <div className="mb-2.5 flex flex-wrap items-center gap-2 text-sm text-[#f1e2bb]">
          <select aria-label="Ir para a página" value={spread} onChange={(event) => turn(chapterId, Number(event.target.value))} className="min-h-10 min-w-0 flex-1 rounded-full border border-[#c9a45c]/60 bg-[#2a1a0e] px-3 font-serif text-sm text-[#f1e2bb]">{names.map((name, i) => <option key={i} value={i}>Páginas {first(chapter, i)} e {first(chapter, i) + 1}: {name}</option>)}</select>
          {chapter.marks && <div role="group" aria-label="Ir para a região" className="flex gap-1 max-sm:w-full">{REGION_IDS.map((id, i) => { const page = chapter.marks![id], on = page !== undefined && Math.floor(page / 2) <= spread && !REGION_IDS.slice(i + 1).some((later) => chapter.marks![later] !== undefined && Math.floor(chapter.marks![later]! / 2) <= spread); return <button key={id} type="button" aria-pressed={on} disabled={page === undefined} title={page === undefined ? (been.includes(id) ? "Nada escrito sobre esta região ainda" : "Você ainda não chegou a esta região") : undefined} onClick={() => turn(chapterId, Math.floor(page! / 2))} className={`inline-flex min-h-10 items-center justify-center gap-1 rounded-full border border-[#c9a45c]/60 px-3 text-xs font-semibold max-sm:flex-1 disabled:opacity-40 ${on ? "bg-[#e9d7ab] text-[#3a2a14]" : "bg-[#2a1a0e] hover:bg-[#4a3120]"}`}>{!been.includes(id) && <Lock size={12} aria-hidden />}{REGIONS[id].name}</button>; })}</div>}
        </div>
        <div className="grid grid-cols-2 items-center gap-2 md:grid-cols-[auto_minmax(0,1fr)_auto]">
          <button type="button" className={TURN} disabled={!back} title={backTo} onClick={back ?? undefined}><ChevronLeft size={20} aria-hidden /> <span className="md:sr-only">{backTo}</span></button>
          <div ref={bookRef} className="relative scroll-mt-20 rounded-lg bg-[#5c4126] max-md:order-first max-md:col-span-2 max-md:overflow-hidden md:h-[710px] md:[perspective:4500px]">
            <div className="grid gap-px md:h-full md:grid-cols-2 md:grid-rows-[minmax(0,1fr)]">{sheet(flip && ahead ? flip : here, 0)}{sheet(flip && !ahead ? flip : here, 1)}</div>
            {flip && <div ref={leafRef} key={`${flip.id}${flip.spread}${chapterId}${spread}`} inert aria-hidden className={`absolute inset-y-0 z-10 w-1/2 will-change-transform [transform-style:preserve-3d] max-md:hidden ${ahead ? "right-0 origin-left" : "left-0 origin-right"}`}>{face(flip, ahead ? 1 : 0)}{face(here, ahead ? 0 : 1, true)}</div>}
          </div>
          <button type="button" className={TURN} disabled={!forward} title={forwardTo} onClick={forward ?? undefined}><span className="md:sr-only">{forwardTo}</span> <ChevronRight size={20} aria-hidden /></button>
        </div>
      </div>
    </section>
  );
}
