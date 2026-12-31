"use client";

import { Fragment, type ReactNode } from "react";
import { Anchor, ArrowLeft, PawPrint, Compass, ChevronRight, Coins, HeartPulse, Info, MapPinned, Search, ShoppingBag, Swords, Trophy, Users } from "lucide-react";
import { worldModeAsset } from "@/world-data/assets";
import { BOAT_DAY, HUNT, ITEMS, KEYS, NPC_BY_ID, PLACES, REGIONS, MATERIALS, SEARCH, iconUrl, materialIcon, soldAt, specialtyOf, type ItemId, type Key, type Lock, type Npc } from "@/lib/world-map/content";
import { badgesIn, fareOf, gymAt, huntChance, isCity, looseAt, npcsAt, portsAt, prizeOf, regionNow, routeTo, searchReadyIn, staminaAt, teamOf, type Mascot } from "@/lib/world-map/game";
import { COURSES, MAPS, NODES, regionOf, isRevealed, levelsAt, nameOf, portLeaves, portTimes, sailingsAt } from "@/lib/world-map/map";
import { elementsAt } from "@/lib/world-map/life";
import { TypeBadges } from "@/components/mascot/type-badges";
import { typeLabel } from "@/lib/world-map/battle";
import type { Traveler } from "./travelers";
import type { Game } from "./use-game";
import { findsAt, merchantHere, signOf, soldOut, whoIs } from "@/lib/world-map/story";
import { Talk, findIcon } from "./talk";
import type { Spot } from "@/lib/world-map/kit";
import { INFO, SPOT_BY_ID, leaderUrl, lookUrl, spotsIn, trainerSpot } from "@/lib/world-map/spots";
import { Rules } from "./objectives";
import { PlayerList } from "./players";
import { BUTTON, FIELD, MAIN_BUTTON, PlaceLink, clock, duration, plural } from "./ui";

const needs = (lock: Lock) => [lock.key && KEYS[lock.key].name, lock.types && `um mascote de ${lock.types.map(typeLabel).join(" ou ")} no time`, lock.boat && "moedas para o barco ou a balsa"].filter(Boolean).join(", ou ");
const prizeText = (npc: Npc) => { const prize = prizeOf(npc); return `${npc.coins} moedas${prize ? ` e ${prize[1]}x ${ITEMS[prize[0]].name}` : ""}`; };
/** Todos os horários do dia, recolhidos. */
export function Times({ times, now }: { times: number[]; now: number }) {
  return <details><summary className="cursor-pointer text-cyan-200">Todos os horários</summary><p className="mt-1 flex flex-wrap gap-1 tabular-nums">{times.map((time) => <span key={time} className={`rounded px-1.5 ${time < now ? "text-slate-500 line-through" : "bg-white/5 text-slate-100"}`}>{clock(time)}</span>)}</p></details>;
}
const GROUPS = [["city", "Cidades"], ["special", "Locais especiais"], ["route", "Rotas"]] as const;

function Icon({ id }: { id: ItemId | Key }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={iconUrl(id)} alt="" loading="lazy" className="h-9 w-9 shrink-0 object-contain [image-rendering:pixelated]" />;
}
function Section({ icon, title, image, children }: { icon: ReactNode; title: string; image?: string; children: ReactNode }) {
  return <div>{image && <div aria-hidden className="mb-2 h-20 rounded-xl border border-white/10 bg-cover bg-center" style={{ backgroundImage: `url(${worldModeAsset(image)})` }} />}<h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">{icon} {title}</h3><div className="mt-1.5 space-y-2">{children}</div></div>;
}

export function PlacePanel({ fast, onFast, game, mascots, selectedId, spotId, onSpot, route, travelers, onSelect, onFight, onHunt, onBag, onLocate, onPlayer }: {
  fast: boolean; onFast: (fast: boolean) => void; // ritmo da bicicleta
  game: Game; mascots: Mascot[]; selectedId: string; spotId: string | null; onSpot: (id: string | null) => void; route: ReturnType<typeof routeTo>; travelers: Traveler[]; onSelect: (id: string) => void; onFight: (npc: Npc) => void; onHunt: () => void; onBag: () => void; onLocate: (id: string) => void; onPlayer: (id: string) => void;
}) {
  const { save, now, dispatch } = game, place = PLACES[selectedId] ?? {}, here = !save.trip && save.at === selectedId, region = regionOf(selectedId), { gyms } = REGIONS[region], map = MAPS[region], badges = badgesIn(save, region), ports = portsAt(save, selectedId);
  const rivals = npcsAt(save, selectedId), gym = gymAt(save, selectedId), wait = searchReadyIn(save, now);
  const people = travelers.filter((item) => !item.trip && item.at === selectedId);
  const exits = map.edges.flatMap((edge) => (edge.a === selectedId ? edge.b : edge.b === selectedId ? edge.a : [])).filter((id) => isRevealed(id, badges));
  const { mascots: owned } = game, elements = elementsAt(selectedId), loose = looseAt(save, owned, selectedId, now), levels = levelsAt(selectedId), fare = fareOf(save);
  const sailings = sailingsAt(selectedId, now).filter((item) => item.line.via.every((id) => isRevealed(id, badges))), informed = here || save.keys.includes("guia");
  // Cada barco do caminho, com a hora em que sai.
  const boats = route?.plan.legs.filter((leg, i, legs) => i >= route.kept && leg.by === "boat" && legs[i - 1]?.line !== leg.line) ?? [], departure = save.trip?.startedAt ?? now;

  const spots = spotsIn(selectedId), spot = spotId ? SPOT_BY_ID.get(spotId) : undefined, fighter = spotId ? rivals.find((npc) => npc.id === spotId) ?? null : null;
  const beaten = spotId && !spot && !fighter ? NPC_BY_ID.get(spotId) : undefined;

  const travel = !here && route && (
    <div>
      <p>{[route.plan.legs[0].from, ...route.plan.legs.map((leg) => leg.to)].map(nameOf).join(" → ")}</p>
      {route.turnAt && route.turnAt !== selectedId && <p className="text-slate-400">O novo caminho começa em {nameOf(route.turnAt)}.</p>}
      {route.plan.passages.filter((item, i, all) => item.by && (!item.boat || all.findIndex((other) => other.boat) === i)).map((item) => <p key={item.lock.reason} className="text-emerald-300">{item.boat ? `Passagem de barco ou balsa: ${fare ? `${fare} moedas` : "de graça com o passe"}.` : `${item.by} abre o caminho.`}</p>)}
      {boats.map((leg) => <p key={leg.from} className="flex items-center gap-1.5 text-cyan-200"><Anchor size={13} /> {COURSES.find((line) => line.id === leg.line)!.name} sai de {nameOf(leg.from)} às {clock(departure + leg.start * 60_000)}.</p>)}
      {route.plan.legs.some((leg) => leg.by === "bike" || leg.by === "sprint") && (
        <div role="group" aria-label="Ritmo da bicicleta" className="mt-2 grid grid-cols-2 gap-1.5">
          {[{ on: false, name: "Passeio", text: "Metade do tempo a pé, menos stamina" }, { on: true, name: "Acelerado", text: "Um terço do tempo a pé, o dobro da stamina do passeio" }].map((pace) => <button key={pace.name} type="button" aria-pressed={fast === pace.on} onClick={() => onFast(pace.on)} className={`rounded-xl border p-2 text-left ${fast === pace.on ? "border-emerald-300 bg-emerald-950/60 text-emerald-50" : "border-slate-700 bg-slate-900/60 hover:border-slate-500"}`}><strong className="block text-white">{pace.name}</strong>{pace.text}</button>)}
        </div>
      )}
      {route.plan.blocked.map(({ lock }) => <p key={lock.reason} className="mt-2 rounded-lg border border-red-400/30 bg-red-950/40 px-3 py-2 text-red-100">{lock.reason} <strong>Precisa de {needs(lock)}.</strong>{lock.key && <> À venda em <PlaceLink id={soldAt(lock.key, region)} onLocate={onLocate} />.</>}</p>)}
      <button type="button" disabled={route.plan.blocked.length > 0 || staminaAt(save, now) < route.stamina} onClick={() => dispatch({ type: "travel", to: selectedId, fast })} className={`${MAIN_BUTTON} mt-3 w-full`}>
        {route.plan.blocked.length ? "Caminho bloqueado" : `${route.turnAt ? "Mudar destino" : "Viajar"}: ${duration(route.minutes)}, ${route.stamina < 0 ? `devolve ${-route.stamina}` : route.stamina} de stamina`}
      </button>
      {!route.plan.blocked.length && staminaAt(save, now) < route.stamina && <p className="mt-1 text-amber-200">Stamina insuficiente. Pare num ponto mais perto, espere ou use um lanche.</p>}
    </div>
  );
  const gymPart = gym && (
    <Section icon={<Trophy size={14} />} title={`Ginásio de ${gym.gym.name}`}>
      <p>Prêmio: {prizeText(gym.gym)}. Tipo {typeLabel(gym.gym.type)}, até {plural(gym.gym.team.length, "mascote", "mascotes")}. {gyms.indexOf(gym.gym) + 1}º líder de {REGIONS[region].name}.</p>
      <Rules rules={gym.gym.rules} team={teamOf(save, mascots)} />
      {gym.state === "beaten" ? <p className="font-semibold text-emerald-300">Insígnia conquistada</p>
        : gym.state === "waiting" ? <p>Fechado por enquanto. Antes de {gym.gym.name}, vença nesta ordem: {gyms.slice(badges, gyms.indexOf(gym.gym)).map((item, i) => <Fragment key={item.id}>{i > 0 && " "}<span className="whitespace-nowrap"><PlaceLink id={item.place} label={item.name} onLocate={onLocate} />{i < gyms.indexOf(gym.gym) - badges - 1 ? "," : "."}</span></Fragment>)}</p>
        : <button type="button" disabled={!here} className={`${MAIN_BUTTON} w-full`} onClick={() => onFight(gym.gym)}><Swords size={15} /> Desafiar {gym.gym.name}</button>}
    </Section>
  );
  const centerPart = place.center && (
    <Section icon={<HeartPulse size={14} />} title="Recuperação e baú" image="healing-center.webp">
      <div className="flex gap-2"><button type="button" disabled={!here} className={`${BUTTON} flex-1`} onClick={() => dispatch({ type: "heal" })}>Recuperar time</button><button type="button" disabled={!here} className={`${BUTTON} flex-1`} onClick={onBag}>Abrir baú e time</button></div>
    </Section>
  );
  const shelf = (id: ItemId) => <div key={id} className="flex items-center gap-2"><Icon id={id} /><span className="min-w-0 flex-1"><strong className="text-slate-100">{ITEMS[id].name}{save.bag[id] ? <span className="font-normal text-amber-200"> (você tem {save.bag[id]})</span> : null}</strong>{ITEMS[id].city && <span className="ml-1 rounded-full bg-amber-300/20 px-1.5 text-amber-100">só em {nameOf(ITEMS[id].city)}</span>}<br />{ITEMS[id].text}</span>{soldOut(save, id, now) ? <span className="shrink-0 text-slate-400">Amanhã tem mais</span> : <button type="button" aria-label={`Comprar ${ITEMS[id].name} por ${ITEMS[id].price} moedas`} disabled={!here || save.coins < ITEMS[id].price} className={`${BUTTON} shrink-0`} onClick={() => dispatch({ type: "buy", item: id })}><Coins size={13} /> {ITEMS[id].price}</button>}</div>;
  const specialty = specialtyOf(selectedId), relics = here ? findsAt(save, selectedId, "loja") : [], merchant = merchantHere(selectedId, now);
  const marketPart = (place.market || place.keys) && (
    <Section icon={<ShoppingBag size={14} />} title="À venda" image="regional-shop.webp">
      {place.keys?.map((key) => <div key={key} className="flex items-center gap-2"><Icon id={key} /><span className="min-w-0 flex-1"><strong className="text-cyan-200">{KEYS[key].name}</strong><br />{KEYS[key].text}</span>{save.keys.includes(key) ? <span className="shrink-0 text-emerald-300">Você já tem</span> : <button type="button" aria-label={`Comprar ${KEYS[key].name} por ${KEYS[key].price} moedas`} disabled={!here || save.coins < KEYS[key].price} className={`${BUTTON} shrink-0`} onClick={() => dispatch({ type: "buyKey", key })}><Coins size={13} /> {KEYS[key].price}</button>}</div>)}
      {relics.map((find) => <div key={find.id} className="flex items-center gap-2 rounded-xl border border-amber-300/30 bg-amber-950/20 p-2">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={findIcon(find)} alt="" className="h-9 w-9 shrink-0 object-contain [image-rendering:pixelated]" /><span className="min-w-0 flex-1"><strong className="text-amber-100">{find.name}</strong><br />{find.text} Alguém pode estar procurando.</span><button type="button" aria-label={`Comprar ${find.name} por ${find.price} moedas`} disabled={save.coins < find.price!} className={`${BUTTON} shrink-0`} onClick={() => dispatch({ type: "buyFind", find: find.id })}><Coins size={13} /> {find.price}</button></div>)}
      {specialty && shelf(specialty)}
      {place.market?.map(shelf)}
    </Section>
  );

  // ---------- um prédio ou uma pessoa
  // De longe não há conversa, compra nem luta: só o local e o caminho até ele.
  const focus = here ? spot ?? fighter ?? beaten : undefined;
  if (focus) {
    const leader = spot?.kind === "gym" ? gym?.gym : null, look = spot?.look ?? trainerSpot(focus.id)?.look ?? "man", line = leader ? leader.intro : spot ? spot.line : fighter ? fighter.intro : "Você já me venceu. Boa viagem!";
    return (
      <div className="space-y-4 text-xs leading-5 text-slate-300">
        <button type="button" className={BUTTON} onClick={() => onSpot(null)}><ArrowLeft size={14} /> {nameOf(selectedId)}</button>
        <div className="flex items-end gap-3 rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_20%_100%,rgba(34,211,238,.22),transparent_60%)] px-4 pt-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={leader ? leaderUrl(leader.id) : lookUrl(look)} alt="" className={`shrink-0 object-contain object-bottom [image-rendering:pixelated] ${leader ? "h-28 w-24" : "h-20 w-12"}`} />
          <div className="min-w-0 self-center pb-3"><h2 className="text-lg font-bold leading-6 text-white">{leader ? leader.name : focus.name}</h2><p className="text-slate-400">{leader ? `Líder em ${nameOf(selectedId)}` : spot?.owner && spot.owner !== spot.name ? spot.owner : nameOf(selectedId)}</p></div>
        </div>
        <p className="rounded-2xl rounded-tl-none bg-white/5 px-4 py-3 text-sm text-slate-100">“{line}”</p>
        {spot && <Talk key={spot.id} game={game} spot={spot} />}
        {fighter && <Section icon={<Swords size={14} />} title="Batalha"><p>Até {plural(fighter.team.length, "mascote", "mascotes")}, {prizeText(fighter)}{fighter.tier === "hard" ? ", difícil" : fighter.tier === "leader" ? ", muito difícil" : ""}.</p>{fighter.rules && <Rules rules={fighter.rules} team={teamOf(save, mascots)} />}<button type="button" disabled={!here} className={`${MAIN_BUTTON} w-full`} onClick={() => onFight(fighter)}><Swords size={15} /> Lutar</button></Section>}
        {spot?.kind === "gym" && gymPart}
        {spot?.kind === "center" && <>{centerPart}{!spots.some((item) => item.kind === "market") && marketPart}</>}
        {spot?.kind === "market" && marketPart}
        {spot?.about && <p className="flex gap-2 rounded-lg border border-slate-800 px-3 py-2 text-slate-400"><Info size={14} className="mt-0.5 shrink-0" /> {spot.about}</p>}
      </div>
    );
  }

  // ---------- o local inteiro
  const info = INFO[selectedId], list = [...spots].sort((a, b) => Number(a.kind === "person") - Number(b.kind === "person"));
  const row = (id: string, title: string, text: string, image: string, tall = false) => (
    <li key={id}><button type="button" disabled={!here} onClick={() => onSpot(id)} className="flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-1.5 text-left enabled:hover:border-cyan-300/60 disabled:cursor-default disabled:opacity-70">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="" loading="lazy" className={`h-10 w-10 shrink-0 object-contain [image-rendering:pixelated] ${tall ? "scale-125" : ""}`} />
      <span className="min-w-0 flex-1"><strong className="block text-sm text-slate-100">{title}</strong><span className="block truncate text-slate-400">{text}</span></span>{here && <ChevronRight size={15} className="shrink-0 text-slate-500" />}
    </button></li>
  );
  const KIND_TEXT = { center: "Recuperar time, baú", market: "Comprar itens", house: "Conversar", person: "Conversar", trainer: "Lutar" };
  const what = (item: Spot) => { const sign = signOf(save, whoIs(item)), who = item.owner && item.kind === "house" ? `${item.owner}: ` : "", text = sign === "!" ? "tem um pedido para você" : sign === "?" ? "espera algo de você" : KIND_TEXT[item.kind as keyof typeof KIND_TEXT].toLowerCase(); return who ? who + text : text[0].toUpperCase() + text.slice(1); };

  return (
    <div className="space-y-4 text-xs leading-5 text-slate-300">
      <label className="block text-slate-400">Local
        <select value={selectedId} onChange={(event) => onSelect(event.target.value)} className={`${FIELD} mt-1 w-full text-sm`}>
          {GROUPS.map(([type, label]) => <optgroup key={type} label={label}>{map.nodes.filter((node) => node.type === type && isRevealed(node.id, badges)).map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}</optgroup>)}
        </select>
      </label>
      <div>
        <h2 className="text-2xl font-black text-white">{NODES.get(selectedId)!.name}</h2>
        {info?.motto && <p className="text-sm italic text-cyan-200">“{info.motto}”</p>}
        {here && <p className="font-semibold text-emerald-300">Você está aqui</p>}
        {info && <p className="mt-1 text-sm">{info.text}</p>}
      </div>
      {travel}
      {region !== regionNow(save) && <p className="rounded-lg border border-cyan-300/20 bg-cyan-950/20 px-3 py-2 text-cyan-50">Fica em {REGIONS[region].name}, e você está em {REGIONS[regionNow(save)].name}. Veja acima do mapa como chegar lá.</p>}

      {merchant && here && <Section icon={<ShoppingBag size={14} />} title="Mercador viajante"><p className="text-slate-400">Fica nesta cidade até {new Date(merchant.until - 1).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit" })}.</p>{merchant.items.map(shelf)}</Section>}
      {(gym || list.length > 0 || rivals.length > 0) && (
        <Section icon={<MapPinned size={14} />} title={here ? "O que há aqui" : "O que há lá"}>
          <p className="text-slate-400">{here ? "Toque aqui ou direto no mapa." : "Chegue até lá para conversar, comprar e lutar."}</p>
          <ul className="space-y-1.5">
            {list.map((item) => item.kind === "gym" && gym ? row(item.id, `Ginásio de ${gym.gym.name}`, `Tipo ${typeLabel(gym.gym.type)}, ${gym.state === "beaten" ? "vencido" : gym.state === "open" ? "aberto para você" : "fechado por enquanto"}`, leaderUrl(gym.gym.id), true) : row(item.id, item.name, item.kind === "gym" ? "" : what(item), lookUrl(item.look!)))}
            {rivals.map((npc) => row(npc.id, npc.name, `${prizeText(npc)}${npc.tier === "easy" ? "" : ", difícil"}`, lookUrl(trainerSpot(npc.id)?.look ?? "man")))}
          </ul>
        </Section>
      )}
      {!isCity(selectedId) && (
        <Section icon={<PawPrint size={14} />} title="Seus mascotes por perto">
          <p className="flex flex-wrap items-center gap-1.5">Mais chance aqui: <TypeBadges types={elements} /></p>
          <p>Do nível <strong className="text-white">{levels[0]}</strong> ao <strong className="text-white">{levels[1]}</strong>.</p>
          <button type="button" disabled={!here || (!save.wild && !loose.length)} onClick={onHunt} className={`${here ? MAIN_BUTTON : BUTTON} w-full`}><PawPrint size={15} /> {here && save.wild ? "Voltar ao encontro" : `Procurar mascotes (${HUNT.stamina} de stamina)`}</button>
          <p className="text-slate-400">{loose.length ? `${plural(loose.length, "mascote seu", "mascotes seus")} desta faixa ${loose.length === 1 ? "está solto" : "estão soltos"}. Chance de achar algum: ${Math.round(huntChance(save, selectedId) * 100)}%${save.lure ? ", pelo mel" : ""}.` : "Nenhum mascote seu desta faixa está solto. Em Mochila, baú e time, cada um mostra onde procurar."}</p>
        </Section>
      )}
      {sailings.length > 0 && <Section icon={<Anchor size={14} />} title="Barcos">
        {sailings.map(({ line, to, next, minutes, times }) => (
          <div key={line.id + to} className="rounded-xl border border-cyan-300/20 bg-cyan-950/20 px-3 py-2">
            <p><strong className="text-slate-100">{line.name}</strong> para <PlaceLink id={to} onLocate={onLocate} />, {duration(Math.round(minutes))} de viagem.</p>
            {informed ? <><p className="text-emerald-300">Próximo às {clock(next)}, em {duration((next - now) / 60_000)}.</p><Times times={times} now={now} /></> : null}
          </div>
        ))}
        <p className="text-slate-400">{informed ? "" : "Os horários ficam no quadro do porto ou no Guia dos Portos. "}Das {BOAT_DAY[0]}h às {BOAT_DAY[1]}h de Brasília, {fare ? `${fare} moedas` : "de graça com o seu passe"}. Com a Prancha de surfe ou um mascote de Água no time, você atravessa a qualquer hora.</p>
      </Section>}
      {ports.length > 0 && <Section icon={<Compass size={14} />} title="Outras regiões">{ports.map(({ port, to, closed }) => (
        <div key={to}><p><strong className="text-slate-100">{port.name}</strong>: {port.text}</p>{port.ship && (informed ? <><p className="text-emerald-300">Próxima saída às {clock(portLeaves(port, selectedId, now))}, em {duration((portLeaves(port, selectedId, now) - now) / 60_000)}.</p><Times times={portTimes(port, selectedId, now)} now={now} /></> : <p className="text-slate-400">Veja os horários no porto ou no Guia dos Portos.</p>)}{closed && <p className="text-amber-200">{closed}</p>}
          <button type="button" disabled={!here || closed !== null || save.coins < port.coins} onClick={() => dispatch({ type: "cross", to })} className={`${BUTTON} mt-1.5 w-full`}>Ir para {nameOf(to)}, {REGIONS[regionOf(to)].name}: {duration(port.minutes)}{port.coins ? `, ${port.coins} moedas` : ", de graça"}</button></div>
      ))}</Section>}
      <Section icon={<Search size={14} />} title="Vasculhar o chão">
        {!isCity(selectedId) && elements.length > 0 && <p className="flex items-center gap-1.5">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={materialIcon(elements[0])} alt="" className="h-6 w-6 [image-rendering:pixelated]" /> Costuma render {MATERIALS[elements[0]]}.</p>}
        <button type="button" disabled={!here || wait > 0} className={`${BUTTON} w-full`} onClick={() => dispatch({ type: "search" })}>{here && wait > 0 ? `De novo em ${duration(Math.ceil(wait))}` : `Procurar itens (${SEARCH.stamina} de stamina)`}</button>
      </Section>
      <Section icon={<MapPinned size={14} />} title="Caminhos daqui"><p className="flex flex-wrap gap-1.5">{exits.map((id) => <button key={id} type="button" className={BUTTON} onClick={() => onSelect(id)}>{nameOf(id)}</button>)}</p></Section>
      <Section icon={<Users size={14} />} title={`Jogadores aqui (${people.length})`}>
        <PlayerList key={selectedId} players={people} now={now} onOpen={onPlayer} />
      </Section>
    </div>
  );
}
