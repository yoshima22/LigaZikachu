"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Anchor, Award, Backpack, BookOpen, ListChecks, Lock, Map as MapIcon, MapPin, Swords, X } from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_TRAINER, type Trainer } from "@/lib/trainer-creator/trainer";
import { ITEMS, KEYS, MATERIALS, REFUSE_STAMINA, REGIONS, REGION_IDS, STAMINA, isBall, type ItemId, type Key, type Npc, type RegionId } from "@/lib/world-map/content";
import { badgesIn, bagCount, destination, meansOf, prizeOf, nextGym, reached, regionNow, rosterOf, routeTo, teamOf, tripStatus, waysTo, type Mascot } from "@/lib/world-map/game";
import { COURSES, NODES, isAfloat, isRevealed, nameOf, placeOn, regionOf } from "@/lib/world-map/map";
import { lookUrl, trainerSpot, INFO, SPOT_BY_ID } from "@/lib/world-map/spots";
import { VARIANTS, poolOf, type VariantId } from "@/lib/world-map/play";
import { applyContent, type Overrides } from "@/lib/world-map/edit";
import { FINDS, whoIs } from "@/lib/world-map/story";
import { BadgesPanel } from "./badges-panel";
import { BagPanel } from "./bag-panel";
import { BattleDialog } from "./battle-dialog";
import { CaptureGuide } from "./capture-guide";
import { BoatBoard } from "./boats";
import { AdventureBook } from "./book";
import { HuntDialog } from "./hunt-dialog";
import { RevealScene, type Reveal } from "./cutscene";
import { MapView, type Focus } from "./map-view";
import { ModeScreen } from "./mode-screen";
import { Objectives } from "./objectives";
import { PlacePanel } from "./place-panel";
import { PlayerCard, PlayerList } from "./players";
import { StarterScreen } from "./starter-screen";
import { TradeDialog } from "./trade-dialog";
import { TopBar } from "./top-bar";
import { useTravelers } from "./travelers";
import { BUTTON, CARD, FIELD, MAIN_BUTTON, PlaceLink, clock, duration, plural } from "./ui";
import { useGame, type Game } from "./use-game";

const SPEEDS = [[1, "Tempo real"], [60, "1 min = 1 s"], [300, "5 min = 1 s"]] as const;

const CHOICE = "mapa-kanto-modo";

/** Escolhe o modo; cada um monta o próprio jogo do zero, com o progresso guardado à parte. */
export function WorldMap({ trainer, name, mascots, content }: { trainer: Trainer | null; name: string; mascots: Mascot[]; content: Overrides }) {
  useState(() => applyContent(content)); // antes de qualquer leitura: textos, preços e chances mudados pelo admin
  const [variant, setVariant] = useState<VariantId | null | undefined>(undefined); // undefined até ler o navegador
  useEffect(() => { let saved: string | null = null; try { saved = localStorage.getItem(CHOICE); } catch { /* bloqueado: pergunta de novo */ } setVariant(saved && saved in VARIANTS ? (saved as VariantId) : null); }, []);
  const choose = (id: VariantId | null) => { try { if (id) localStorage.setItem(CHOICE, id); else localStorage.removeItem(CHOICE); } catch { /* segue só nesta visita */ } setVariant(id); };
  if (variant === undefined) return <p className="py-20 text-center text-sm text-slate-400">Abrindo o mapa…</p>;
  if (!variant) return <ModeScreen counts={{ padrao: mascots.filter(VARIANTS.padrao.allows).length, estendido: mascots.length }} onChoose={choose} />;
  return <Play key={variant} variant={variant} trainer={trainer} name={name} mascots={mascots} onLeave={() => choose(null)} />;
}

function Play({ variant, trainer, name, mascots, onLeave }: { variant: VariantId; trainer: Trainer | null; name: string; mascots: Mascot[]; onLeave: () => void }) {
  const allowed = useMemo(() => poolOf(mascots, variant), [mascots, variant]);
  const game = useGame(allowed, variant);
  if (game.problem) return <div role="alert" className="space-y-3 py-20 text-center text-sm text-slate-300"><p>{game.problem}</p><button type="button" className={BUTTON} onClick={() => window.location.reload()}>Tentar de novo</button></div>;
  if (!game.save) return <p className="py-20 text-center text-sm text-slate-400">Abrindo o mapa…</p>;
  if (game.save.starter === null) return <div className="space-y-3"><button type="button" className={BUTTON} onClick={onLeave}>Trocar de modo</button><StarterScreen onChoose={(index) => game.dispatch({ type: "starter", index })} /></div>;
  return <Loaded game={{ ...game, save: game.save }} mascots={allowed} trainer={trainer ?? DEFAULT_TRAINER} name={name} variant={variant} onLeave={onLeave} />;
}

function Loaded({ game, mascots: owned, trainer, name, variant, onLeave }: { game: Game; mascots: Mascot[]; trainer: Trainer; name: string; variant: VariantId; onLeave: () => void }) {
  const { save, now, dispatch } = game, region = regionNow(save), { name: regionName, npcs, zones } = REGIONS[region];
  const [viewed, setViewed] = useState(region), travelers = useTravelers(now, viewed); // região aberta no mapa; pode ser outra, só para olhar
  const mascots = useMemo(() => rosterOf(save, owned), [save, owned]);
  const [tab, setTab] = useState<"map" | "goals" | "badges" | "book" | "bag">("map"), [sealed, setSealed] = useState<RegionId | null>(null); // `sealed`: região fechada que o jogador tocou
  const [selected, setSelected] = useState(save.trip ? destination(save.trip) : save.at);
  const [spotId, setSpot] = useState<string | null>(null); // prédio ou pessoa aberta no painel
  const [banner, setBanner] = useState<string | null>(null);
  const [fast, setFast] = useState(false);
  const [sheet, setSheet] = useState(false); // no celular, o painel abre por cima do mapa
  const [group, setGroup] = useState<string[]>([]);
  const [playerId, setPlayer] = useState<string | null>(null), [trading, setTrading] = useState(false);
  const [rival, setRival] = useState<Npc | null>(null);
  const [hunting, setHunting] = useState<Mascot | null>(null); // guarda o mascote: a janela ainda mostra o fim depois que o encontro acaba
  const hunt = async () => { const id = (await dispatch({ type: "track" }))?.save.wild?.id; if (id) setHunting(owned.find((mascot) => mascot.id === id) ?? null); };
  const meet = () => { const wild = save.wild && owned.find((mascot) => mascot.id === save.wild!.id); if (wild) setHunting(wild); else if (save.wild) dispatch({ type: "leaveWild" }); else hunt(); };
  const [focus, setFocus] = useState<Focus | null>(null);
  const badges = badgesIn(save), status = save.trip && tripStatus(save.trip, now);
  const selectedId = regionOf(selected) === viewed && isRevealed(selected, badgesIn(save, viewed)) ? selected : viewed === region ? save.at : REGIONS[viewed].start;

  const means = meansOf(save, mascots, now);
  // Clicar em outro ponto sempre recalcula, também no meio de uma viagem.
  const route = status?.ambush || (save.trip ? destination(save.trip) : save.at) === selectedId ? null : routeTo(save, selectedId, mascots, now, fast);
  const drawn = route?.plan ?? (save.trip && { points: save.trip.points, blocked: [] });
  const spot = save.trip && status ? (() => { const { leg, waiting, wet, under, x, y, direction } = placeOn(save.trip.legs, status.minute); return { x, y, direction, wet, under, moving: !status.ambush && !waiting, by: leg.by, line: waiting ? undefined : leg.line, aboard: leg.by === "boat" && !waiting }; })() : { x: NODES.get(save.at)!.x, y: NODES.get(save.at)!.y, direction: 0 as const, wet: isAfloat(save.at), moving: false, aboard: false };
  const leg = save.trip && status && placeOn(save.trip.legs, status.minute).leg, vessel = leg?.by === "boat" ? COURSES.find((line) => line.id === leg.line)?.name ?? "navio" : null;
  const next = nextGym(save);

  useEffect(() => { if (!save.trip) { setViewed(regionOf(save.at)); setSelected(save.at); setSpot(null); setFocus({ id: save.at, at: Date.now() }); } }, [save.trip, save.at]); // ao chegar, mostra o que há no local

  // Ao chegar, o nome do local aparece sobre o mapa, como nos jogos.
  useEffect(() => { if (save.trip) return; setBanner(save.at); const timer = window.setTimeout(() => setBanner(null), 3500); return () => window.clearTimeout(timer); }, [save.trip, save.at]);

  // Insígnia nova: fechada a luta, uma cena mostra as nuvens saindo. Até lá o mapa fica como estava.
  const [shown, setShown] = useState({ region, badges }), [scene, setScene] = useState<Reveal | null>(null);
  useEffect(() => {
    if (rival || scene || (shown.region === region && shown.badges === badges)) return;
    const names = shown.region === region ? zones.filter((item) => item.badges > shown.badges && item.badges <= badges).map((item) => item.name) : [];
    if (names.length) { setTab("map"); setViewed(region); return setScene({ region, from: shown.badges, to: badges, names }); }
    if (shown.region === region && badges > shown.badges) toast.info("Insígnia ganha. Ela não abre área nova; a próxima abre mais mapa.");
    setShown({ region, badges });
  }, [region, badges, rival, scene, shown, zones]);

  // Primeira vez numa região: uma cena apresenta o continente. Só com o selo da chegada, e uma vez por navegador.
  const welcome = () => { const at = NODES.get(save.at)!.id; setTab("map"); setSealed(null); setViewed(region); setScene({ region, from: -1, to: badges, names: [nameOf(at)], arrival: at }); };
  const landed = !save.trip && region !== "kanto" && save.visited.filter((id) => regionOf(id) === region).length <= 1;
  useEffect(() => {
    if (!landed) return;
    const key = `mapa-chegada:${variant}:${region}`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); } catch { return; } // sem como lembrar, melhor não repetir a cada visita
    welcome();
  }, [landed, region, variant]);

  const challenger = status?.ambush ?? null, challengerId = challenger?.id;
  useEffect(() => { if (challengerId) toast.warning("Um treinador parou você na estrada!"); }, [challengerId]);

  /** De longe, prédios e pessoas só levam à tela do local. Perto, a conversa já rende a pista. */
  const openSpot = ({ id, place }: { id: string; place: string }) => {
    if (save.trip || save.at !== place) { toast.info(`Vá até ${nameOf(place)} para interagir.`, { id: "longe" }); return open(place); }
    talkTo(id); setSelected(place); setSpot(id); setGroup([]); setPlayer(null); setSheet(true);
  };
  const talkTo = (id: string | null) => { const found = id && SPOT_BY_ID.get(id); if (found) dispatch({ type: "talk", who: whoIs(found) }); };
  const open = (id: string, move = false) => { setSpot(null); setSelected(id); setGroup([]); setPlayer(null); setSheet(true); if (move) setFocus({ id, at: Date.now() }); };
  /** Clique no vazio: desmarca o destino e volta ao lugar do jogador, sem mexer na câmera. */
  const clear = () => { setSelected(save.trip ? destination(save.trip) : save.at); setSpot(null); setGroup([]); setPlayer(null); setSheet(false); };
  const mapBox = useRef<HTMLDivElement>(null);
  /** O mapa pode estar escondido ou fora da tela quando alguém pede para ver um local. */
  const showMap = () => requestAnimationFrame(() => mapBox.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  /** Leva a câmera ao local e faz ele piscar, mesmo que ainda esteja na névoa. */
  const locate = (id: string) => {
    const place = regionOf(id), { zones, gyms } = REGIONS[place];
    if (!reached(save, place)) { setTab("map"); setSealed(place); return void toast.info(`Você ainda não chegou a ${REGIONS[place].name}. Veja acima do mapa de onde partir.`); }
    setTab("map"); setSealed(null); setViewed(place); setSheet(false); setSpot(null); setGroup([]); setPlayer(null); setFocus({ id, at: Date.now(), mark: true }); showMap();
    if (isRevealed(id, badgesIn(save, place))) return setSelected(id);
    const need = zones.find((item) => item.places.includes(id))!.badges;
    toast.info(`${nameOf(id)} ainda está na névoa. A área abre quando você vencer ${gyms[need - 1].name}.`);
  };
  const look = (id: RegionId) => { if (scene) { setShown({ region: scene.region, badges: scene.to }); setScene(null); } const at = id === region ? (save.trip ? destination(save.trip) : save.at) : REGIONS[id].start; setSealed(null); setViewed(id); setSelected(at); setSpot(null); setGroup([]); setPlayer(null); setSheet(false); setFocus(id === region && save.trip ? null : { id: at, at: Date.now() }); };
  const abroad = sealed && !reached(save, sealed) ? sealed : viewed, { via, ways } = waysTo(save, abroad), wall = ways.every((way) => way.closed) ? ways[0]?.closed : null;
  /** Quem está parado num ponto cobre o ponto: o clique vale para o local. Só quem está na estrada abre a lista. */
  const openGroup = (ids: string[]) => {
    const parked = ids.map((id) => travelers.find((item) => item.id === id)).find((item) => item && !item.trip);
    if (parked) return open(parked.at);
    setSpot(null); setGroup(ids); setPlayer(null); setSheet(true);
  };
  const player = travelers.find((item) => item.id === playerId);
  const people = group.flatMap((id) => travelers.find((item) => item.id === id) ?? []);

  return (
    <div aria-busy={game.busy} className={`space-y-3 ${game.busy ? "[&_button]:cursor-progress" : ""}`}>
      <TopBar save={save} mascots={mascots} now={now} name={name} trainer={trainer} variant={variant} onLeave={onLeave} onLocate={locate} onTab={setTab}>
        <div role="tablist" aria-label="Partes do modo" className="mt-3 flex gap-1 overflow-x-auto [scrollbar-width:none] rounded-2xl bg-slate-950/60 p-1">
          {([["map", "Mapa", MapIcon], ["goals", "Objetivos", ListChecks], ["badges", "Insígnias", Award], ["book", "Livro", BookOpen], ["bag", `Mochila e time (${bagCount(save)})`, Backpack]] as const).map(([id, label, Icon]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold max-sm:px-1.5 max-sm:text-xs ${tab === id ? "bg-cyan-300 text-slate-950" : "text-slate-300 hover:bg-white/5"}`}><Icon size={16} className="max-sm:hidden" /> {label}</button>)}
        </div>
      </TopBar>

      {tab === "goals" && <Objectives save={save} team={teamOf(save, mascots)} now={now} onLocate={locate} onBook={() => setTab("book")} />}
      {tab === "badges" && <BadgesPanel save={save} onLocate={locate} />}
      {tab === "book" && <AdventureBook save={save} now={now} onLocate={locate} />}
      {tab === "bag" && <BagPanel game={game} mascots={mascots} owned={owned} rule={VARIANTS[variant].text} onLocate={locate} />}
      {tab === "map" && <section aria-label="Região do mapa" className={`${CARD} flex flex-wrap items-center gap-x-4 gap-y-2 !p-2.5 text-xs leading-5 text-slate-300`}>
        <div role="group" aria-label="Olhar o mapa de" className="flex flex-wrap gap-1.5">{REGION_IDS.map((id) => { const open = reached(save, id), on = (sealed ?? viewed) === id; return <button key={id} type="button" aria-pressed={on} title={open ? undefined : `Você ainda não chegou a ${REGIONS[id].name}`} onClick={() => (open ? look(id) : setSealed(sealed === id ? null : id))} className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold ${on ? (open ? "border-cyan-200 bg-cyan-300 text-slate-950" : "border-amber-200 bg-amber-300 text-slate-950") : open ? "border-slate-700 text-slate-200 hover:border-cyan-300/60" : "border-dashed border-slate-700 text-slate-400 hover:border-amber-300/60"}`}>{id === region && <MapPin size={14} aria-label="Você está em" />}{!open && <Lock size={14} aria-label="Ainda não alcançada" />}{REGIONS[id].name}</button>; })}</div>
        {abroad === region ? <p>Você está em {regionName}.{REGION_IDS.some((id) => id !== region && reached(save, id)) && " Toque em outra região para só olhar o mapa dela."}{" "}Os ícones amarelos do mapa mostram de onde se parte para outra região.</p> : <div className="min-w-0 flex-1 basis-64">
          <p>{sealed ? <><strong className="text-white">{REGIONS[sealed].name} ainda é um mistério.</strong> O mapa se abre quando você chegar lá. </> : <>Você está só olhando {REGIONS[abroad].name}. </>}{via === abroad ? "Para ir" : `O caminho passa por ${REGIONS[via].name}. Para sair daqui`}: {ways.map(({ port, from }, i) => <span key={port.name}>{i > 0 && (i === ways.length - 1 ? " ou " : ", ")}{port.name}, em <PlaceLink id={from} onLocate={locate} /></span>)}.</p>
          {wall && <p className="text-amber-200">{wall}</p>}
        </div>}
      </section>}
      {tab === "map" && <CaptureGuide save={save} owned={owned} mascots={mascots} now={now} busy={game.busy} onLocate={locate} onHunt={meet} />}
      {tab === "map" && <BoatBoard save={save} region={viewed} badges={badgesIn(save, viewed)} now={now} testing={game.speed !== 1} onFind={(id, spot) => { setFocus({ id, at: Date.now(), mark: true, spot }); showMap(); }} />}
      <div ref={mapBox} className={tab === "map" ? "grid overflow-hidden rounded-3xl border border-cyan-300/20 shadow-2xl shadow-black/40 lg:grid-cols-[minmax(0,1fr)_380px]" : "hidden"}>
        <MapView key={viewed} region={viewed} onHome={() => look(region)} save={save} now={now} means={means} plan={drawn} selectedId={selectedId} travelers={travelers} me={{ name, trainer, ...spot }} focus={focus} badges={viewed === shown.region ? shown.badges : badgesIn(save, viewed)} challenger={challenger} spotId={spotId} onSpot={openSpot} onPlace={open} onEmpty={clear} onGroup={openGroup} onLocate={locate}>
          {scene && <RevealScene scene={scene} onDark={() => setShown({ region: scene.region, badges: scene.to })} onEnd={() => setScene(null)} />}
          {banner && !save.trip && viewed === region && (
            <div role="status" className="pointer-events-none absolute left-4 top-4 z-10 rounded-xl border-2 border-white/80 bg-slate-950/90 px-5 py-2"><strong className="block text-lg font-black text-white">{nameOf(banner)}</strong>{INFO[banner]?.motto && <span className="text-xs text-cyan-200">{INFO[banner].motto}</span>}</div>
          )}
          {save.trip && status && (
            <section aria-label="Viagem atual" onPointerDown={(event) => event.stopPropagation()} className={`absolute inset-x-3 bottom-3 z-10 mx-auto max-w-md cursor-default rounded-xl border p-4 ${status.ambush ? "border-amber-300 bg-amber-950/95" : "border-emerald-400/50 bg-slate-950/90"}`}>
              {status.ambush ? (
                <>
                  <div className="flex items-end gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={lookUrl(trainerSpot(status.ambush.id)?.look ?? "man")} alt="" className="h-20 w-12 shrink-0 object-contain object-bottom [image-rendering:pixelated]" />
                    <div className="min-w-0 self-center"><p role="alert" className="text-sm font-bold text-white">{status.ambush.name} desafiou você!</p><p className="mt-1 text-xs text-amber-50">“{status.ambush.intro}”</p><p className="mt-1 text-xs text-amber-200">Até {plural(status.ambush.team.length, "mascote", "mascotes")}, vale {status.ambush.coins} moedas{prizeOf(status.ambush) && " e um item"}{status.ambush.tier !== "easy" && ", difícil"}.</p></div>
                  </div>
                  <div className="mt-3 flex gap-2"><button type="button" className={`${MAIN_BUTTON} flex-1`} onClick={() => setRival(status.ambush)}><Swords size={15} /> Aceitar</button><button type="button" className={`${BUTTON} flex-1`} onClick={() => dispatch({ type: "flee" })}>Recusar (-{REFUSE_STAMINA} stamina)</button></div>
                </>
              ) : (
                <>
                  <p className="flex justify-between gap-3 text-xs text-emerald-100"><strong className="text-sm text-white">{vessel ? (spot.aboard ? "Navegando" : "No porto") : leg?.by === "bike" ? "Pedalando" : leg?.by === "sprint" ? "Pedalando rápido" : spot.wet ? "Surfando" : "Viajando"} para {nameOf(destination(save.trip))}</strong> {duration(status.minutesLeft)}</p>
                  {vessel && leg && <p className="mt-1 flex items-center gap-1.5 text-xs text-cyan-200"><Anchor size={13} /> {spot.aboard ? `A bordo: ${vessel}` : `${vessel} sai de ${nameOf(leg.from)} às ${clock(save.trip.startedAt + leg.start * 60_000)}`}</p>}
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-emerald-300" style={{ width: `${status.share * 100}%` }} /></div>
                </>
              )}
            </section>
          )}
        </MapView>

        <aside className={`border-cyan-300/20 bg-[#0a1122] p-4 lg:border-l max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:max-h-[68vh] max-lg:rounded-t-3xl max-lg:border-t lg:h-[calc(100dvh-190px)] lg:min-h-[560px] overflow-y-auto ${sheet ? "" : "max-lg:hidden"}`}>
          <button type="button" aria-label="Fechar painel" className={`${BUTTON} sticky top-0 z-10 float-right lg:hidden`} onClick={() => setSheet(false)}><X size={16} /></button>
          {player ? (
            <><button type="button" className={`${BUTTON} mb-3`} onClick={() => setPlayer(null)}>Voltar</button><PlayerCard player={player} save={save} now={now} onTrade={() => setTrading(true)} /></>
          ) : people.length > 0 ? (
            <div className="text-xs text-slate-300">
              <h2 className="text-base font-bold text-white">{people.length > 1 ? `${people.length} treinadores` : people[0].name}</h2>
              <div className="mt-3"><PlayerList players={people} now={now} onOpen={setPlayer} /></div>
              <button type="button" className={`${BUTTON} mt-4 w-full`} onClick={() => setGroup([])}>Voltar para {nameOf(selectedId)}</button>
            </div>
          ) : <PlacePanel fast={fast} onFast={setFast} game={game} mascots={mascots} selectedId={selectedId} spotId={spotId} onSpot={(id) => { talkTo(id); setSpot(id); const found = id && SPOT_BY_ID.get(id); if (found) setFocus({ id: selectedId, at: Date.now() }); }} route={route} onLocate={locate} onPlayer={setPlayer} travelers={travelers} onSelect={(id) => open(id, true)} onFight={setRival} onHunt={meet} onBag={() => { setTab("bag"); setSheet(false); }} />}
        </aside>
      </div>

      <details className={`${CARD} text-xs text-slate-300`}>
        <summary className="cursor-pointer font-semibold text-slate-100">Ferramentas de teste (hora do modo: {clock(now)})</summary>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2">Velocidade <select value={game.speed} onChange={(event) => { const value = Number(event.target.value); if (value === 1) game.realTime(); else game.setSpeed(value); }} className={FIELD}>{SPEEDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <button type="button" className={BUTTON} onClick={() => game.replace({ ...save, stamina: { value: STAMINA.max, at: now }, coins: save.coins + 500, bag: { ...save.bag, pokebola: 10, grandebola: 5, ultrabola: 5, masterbola: 1 } })}>Encher stamina, +500 moedas e bolas</button>
          <button type="button" disabled={!next} className={BUTTON} onClick={() => next && game.replace({ ...save, badges: [...save.badges, next.id] })}>Ganhar próxima insígnia</button>
          <label className="flex items-center gap-2">Ir para <select value={region} onChange={(event) => { const { start } = REGIONS[event.target.value as RegionId]; game.replace({ ...save, at: start, lastCenter: start, trip: null, wild: null, visited: [...new Set([...save.visited, start])] }); }} className={FIELD}>{REGION_IDS.map((id) => <option key={id} value={id}>{REGIONS[id].name}</option>)}</select></label>
          <button type="button" className={BUTTON} onClick={welcome}>Ver cena de chegada</button>
          <button type="button" className={BUTTON} onClick={() => { if (!window.confirm("Apagar o progresso deste modo na sua conta e começar de novo em Pallet?")) return; try { REGION_IDS.forEach((id) => localStorage.removeItem(`mapa-chegada:${variant}:${id}`)); } catch { /* bloqueado */ } game.restart(); }}>Recomeçar</button>
          <AddItems game={game} />
          <span>Treinadores vencidos em {regionName}: {npcs.filter((npc) => save.beaten.includes(npc.id)).length} de {npcs.length}</span>
        </div>
      </details>

      {rival && <BattleDialog key={rival.id} npc={rival} game={game} mascots={mascots} name={name} onClose={() => setRival(null)} />}
      {hunting && <HuntDialog key={hunting.id} game={game} target={hunting} mascots={mascots} trainer={trainer} name={name} onClose={() => setHunting(null)} />}
      {trading && player && <TradeDialog player={player} game={game} onClose={() => setTrading(false)} />}
    </div>
  );
}

/** Teste: põe qualquer item na mochila, sem respeitar o limite de espaço. */
function AddItems({ game }: { game: Game }) {
  const { save } = game, [choice, setChoice] = useState("pokebola"), [amount, setAmount] = useState(5);
  const ids = Object.keys(ITEMS) as ItemId[], keys = Object.keys(KEYS) as Key[], isKey = choice === "keys" || choice in KEYS;
  const add = () => {
    if (choice === "mats") game.replace({ ...save, mats: Object.fromEntries(Object.keys(MATERIALS).map((type) => [type, (save.mats[type] ?? 0) + amount])) });
    else if (choice === "finds") game.replace({ ...save, finds: FINDS.map((find) => find.id) });
    else if (isKey) game.replace({ ...save, keys: [...new Set([...save.keys, ...(choice === "keys" ? keys : [choice as Key])])] });
    else game.replace({ ...save, bag: { ...save.bag, ...Object.fromEntries((choice === "all" ? ids : [choice as ItemId]).map((id) => [id, (save.bag[id] ?? 0) + amount])) } });
    toast.success(choice === "mats" ? "Materiais adicionados." : choice === "finds" ? "Todos os itens de missão adicionados." : isKey ? (choice === "keys" ? "Todos os itens-chave adicionados." : `${KEYS[choice as Key].name} adicionado.`) : `${amount}x ${choice === "all" ? "de cada item" : ITEMS[choice as ItemId].name} na mochila.`);
  };
  return (
    <form className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 p-2" onSubmit={(event) => { event.preventDefault(); add(); }}>
      <label className="flex items-center gap-2">Adicionar <select value={choice} onChange={(event) => setChoice(event.target.value)} className={FIELD}>
        <optgroup label="Tudo"><option value="all">Um pouco de cada item</option><option value="keys">Todos os itens-chave</option><option value="mats">Materiais de cada elemento</option><option value="finds">Todos os itens de missão</option></optgroup>
        <optgroup label="Bolas">{ids.filter(isBall).map((id) => <option key={id} value={id}>{ITEMS[id].name}</option>)}</optgroup>
        <optgroup label="Itens">{ids.filter((id) => !isBall(id)).map((id) => <option key={id} value={id}>{ITEMS[id].name}</option>)}</optgroup>
        <optgroup label="Itens-chave">{keys.map((id) => <option key={id} value={id}>{KEYS[id].name}</option>)}</optgroup>
      </select></label>
      {!isKey && choice !== "finds" && <input type="number" min={1} max={99} required aria-label="Quantidade" value={amount || ""} onChange={(event) => setAmount(Math.floor(Number(event.target.value)))} className={`${FIELD} w-16`} />}
      <button type="submit" className={BUTTON}>Adicionar</button>
    </form>
  );
}
