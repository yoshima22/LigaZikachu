"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Crosshair, HeartPulse, Home, Lock as LockIcon, MessageCircle, Minus, Plus, Footprints, Ship, ShoppingBag, Swords, TrainFront, Trophy } from "lucide-react";
import { TrainerCanvas } from "@/components/trainer/trainer-canvas";
import type { Trainer } from "@/lib/trainer-creator/trainer";
import { art, LOCKS, PLACES, PORTS, REGIONS, embarkAt, type BoatId, type Npc, type RegionId } from "@/lib/world-map/content";
import { badgesIn, gymAt, npcsAt, regionNow, type Save } from "@/lib/world-map/game";
import { SPOTS, leaderUrl, lookUrl, trainerSpot, type Spot } from "@/lib/world-map/spots";
import { MAPS, NODES, boatsNow, edgeKey, isRevealed, isUnder, nameOf, regionOf, passage, positionAt, shipAt, type Leg, type Means, type Plan, type Point, type RegionMap } from "@/lib/world-map/map";
import { homeOf, merchantAt, signOf, whoIs } from "@/lib/world-map/story";
import { CloudShadows, Clouds, LiveTiles } from "./scenery";
import type { Mark } from "./boats";
import { LockCard } from "./lock-card";
import { spotOf, type Traveler } from "./travelers";
import { BUTTON, clock, hourAt } from "./ui";

const TILE = 16;
const MAX_ZOOM = 3;
const DETAIL_ZOOM = 0.3; // abaixo disso, basta a imagem reduzida
const LIVE_ZOOM = 0.5; // a partir daqui a água e as flores se mexem
const TYPE_LABEL = { city: "Cidade", route: "Rota", special: "Local especial" };
const SPOT_ZOOM = 0.6; // a partir daqui dá para distinguir prédios e pessoas
const BUILDING = { center: { Icon: HeartPulse, tone: "bg-rose-500", w: 5, h: 4.6 }, market: { Icon: ShoppingBag, tone: "bg-sky-500", w: 5, h: 4.4 }, gym: { Icon: Trophy, tone: "bg-amber-400", w: 6.5, h: 5 }, house: { Icon: Home, tone: "bg-slate-700", w: 5, h: 4.4 } } as const;
/** Cor do céu pela hora do modo (Brasília). */
const skyAt = (now: number) => { const hour = hourAt(now); return hour >= 19 || hour < 5 ? "bg-indigo-950/40" : hour >= 17 || hour < 7 ? "bg-orange-500/15" : ""; };
const center = (value: number) => value * TILE + TILE / 2;
/** Desenho dos segmentos de um caminho que ficam à vista ou, com `under`, dos que passam por dentro de portões e cavernas. */
const line = (points: Point[], under = false) => points.slice(1).flatMap((to, i) => (isUnder(points[i], to) === under ? [`M${center(points[i][0])} ${center(points[i][1])}L${center(to[0])} ${center(to[1])}`] : [])).join("");

type Sign = "!" | "?" | "rival" | "talk";
/** Balão sobre pessoas e prédios: "!" tem um pedido, "?" espera algo de você, espadas para lutar, conversa para o resto. */
function Mark({ sign }: { sign: Sign }) {
  if (sign === "!" || sign === "?") return <span className={`absolute left-1/2 top-0 z-10 grid h-6 w-6 -translate-x-1/2 -translate-y-full place-items-center rounded-full border-2 border-slate-950 text-base font-black leading-none text-slate-950 shadow motion-safe:animate-bounce ${sign === "!" ? "bg-yellow-300" : "bg-emerald-300"}`}>{sign}</span>;
  return <span className={`absolute left-1/2 top-0 grid h-5 w-5 -translate-x-1/2 -translate-y-full place-items-center rounded-full border border-slate-950 ${sign === "rival" ? "bg-red-500 text-white" : "bg-white text-slate-900"}`}>{sign === "rival" ? <Swords size={11} /> : <MessageCircle size={11} />}</span>;
}
/** Pessoa do mapa, do mesmo tamanho dos jogadores. `far`: em outro lugar, o clique só mostra o caminho até lá. */
function Person({ look, label, at, tile, size, active, far, sign, onClick }: { look: string; label: string; at: { left: number; top: number }; tile: number; size: number; active: boolean; far: boolean; sign?: Sign; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} style={{ left: at.left, top: at.top + tile / 2, width: size * 0.5, height: size * 0.76 }} className={`absolute flex -translate-x-1/2 -translate-y-full cursor-pointer items-end justify-center rounded-md transition hover:brightness-125 ${far ? "brightness-75" : ""} ${active ? "bg-yellow-300/40 ring-2 ring-yellow-300" : ""}`}>
      <span aria-hidden className="absolute bottom-0 left-1/2 h-[14%] w-[70%] -translate-x-1/2 translate-y-1/3 rounded-full bg-slate-950/35" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={lookUrl(look)} alt="" draggable={false} style={{ width: (/biker|cycling/.test(look) ? 2 : 1) * size * 0.56 }} className="relative max-w-none drop-shadow [image-rendering:pixelated]" />
      {sign && (!far || sign !== "talk") && <Mark sign={sign} />}
    </button>
  );
}

/** Mascote que leva quem está na água. */
const Surf = ({ direction }: { direction: 0 | 1 | 2 | 3 }) => <span aria-hidden className="absolute bottom-0 left-1/2 h-1/2 w-1/2 -translate-x-1/2 [image-rendering:pixelated]" style={{ backgroundImage: `url(${art("barcos/surf.png")})`, backgroundSize: "600% 100%", backgroundPosition: `${[0, 4, 4, 2][direction] * 20}% 0`, transform: direction === 2 ? "translateX(-50%) scaleX(-1)" : undefined }} />;

/** Tamanho em quadros e, no barco pequeno, o desenho de cada direção (baixo, esquerda, direita, cima). */
const BOATS: Record<BoatId, { w: number; h: number; frames?: [number, number, number, number]; count?: number }> = { seagallop: { w: 4, h: 4, frames: [0, 2, 2, 1], count: 3 }, "ss-tidal": { w: 6, h: 6, frames: [0, 2, 2, 1], count: 3 }, "ss-anne": { w: 8, h: 4 }, briney: { w: 2, h: 2, frames: [0, 2, 2, 1], count: 3 } };
/** Barco no mapa. Os desenhos de lado olham para a esquerda. */
function Vessel({ boat, at, tile, direction, faded = 0, moving, label, mine }: { boat: BoatId; at: { left: number; top: number }; tile: number; direction: 0 | 1 | 2 | 3; faded?: number; moving?: boolean; label?: string; mine?: string }) {
  const { w, h, frames, count = 1 } = BOATS[boat], size = Math.max(tile, 9);
  return (
    <div style={{ ...at, width: w * size, height: h * size, opacity: 1 - faded, zIndex: mine ? 3 : 1 }} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2">
      {moving && <span aria-hidden className="boat-wake absolute left-1/2 top-1/2 h-[38%] w-[95%] origin-left opacity-60" style={{ background: "linear-gradient(90deg, rgb(255 255 255 / 0.85), transparent)", clipPath: "polygon(0 35%, 100% 0, 78% 50%, 100% 100%, 0 65%)", transform: `translateY(-50%) rotate(${[-90, 0, 180, 90][direction]}deg)` }} />}
      <span aria-hidden className="boat-bob relative block h-full w-full drop-shadow-lg [image-rendering:pixelated]" style={{ backgroundImage: `url(${art(`barcos/${boat}.png`)})`, backgroundSize: `${count * 100}% 100%`, backgroundPosition: count > 1 ? `${((frames?.[direction] ?? 0) / (count - 1)) * 100}% 0` : undefined, transform: direction === 2 ? "scaleX(-1)" : undefined }} />
      {(label || mine) && <span className="absolute bottom-full left-1/2 flex -translate-x-1/2 flex-col items-center gap-0.5 whitespace-nowrap text-[10px] font-bold">{mine && <span className="rounded bg-emerald-300 px-1.5 text-slate-950">{mine}</span>}{label && <span className="rounded bg-cyan-950/90 px-1.5 py-0.5 text-cyan-100">{label}</span>}</span>}
    </div>
  );
}

export type Focus = { id: string; at: number; mark?: boolean; spot?: Mark };
const PORT_ICON = { ship: Ship, train: TrainFront, trail: Footprints };
type Props = {
  save: Save; now: number; means: Means; plan: Pick<Plan, "points" | "blocked"> | null; selectedId: string; travelers: Traveler[];
  region: RegionId; onHome: () => void; // `region` pode ser outra, só para olhar; `onHome` volta para a do jogador
  me: { name: string; trainer: Trainer; x: number; y: number; direction: 0 | 1 | 2 | 3; moving: boolean; by?: Leg["by"]; line?: string; aboard: boolean; wet: boolean; under?: boolean }; // `aboard`: dentro de um barco, que é desenhado no lugar
  badges: number; // insígnias que o mapa já mostra; as recém-ganhas esperam a cena das nuvens
  challenger: Npc | null; // quem parou o jogador na estrada
  onLocate: (id: string) => void;
  focus: Focus | null; // `mark` pisca o local; `spot` é um ponto fora dos locais, como um barco; pedido para levar a câmera até um local
  spotId: string | null; onSpot: (spot: Pick<Spot, "id" | "place">) => void; onPlace: (id: string) => void; onEmpty: () => void; onGroup: (ids: string[]) => void; children?: ReactNode;
};

export function MapView({ save, region, onHome, now, means: own, plan: route, selectedId, travelers, me, badges, challenger, focus, spotId, onSpot, onPlace, onEmpty, onGroup, onLocate, children }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  // Quem usa monta um MapView por região (key), então o mapa não muda durante a vida do componente.
  const map = MAPS[region], WIDTH = map.width * TILE, HEIGHT = map.height * TILE, means = { ...own, badges };
  const present = regionNow(save) === region, plan = present ? route : null; // de fora, nem o jogador nem o caminho dele aparecem
  const spots = useMemo(() => SPOTS.filter((item) => regionOf(item.place) === region), [region]);

  const signs = useMemo(() => new Map(spots.flatMap((item) => { const sign = signOf(save, whoIs(item)); return sign ? [[whoIs(item), sign] as const] : []; })), [save, spots]), asked = useMemo(() => new Map([...signs].sort(([, a], [, b]) => Number(a === "?") - Number(b === "?")).map(([who, sign]) => [homeOf(who), sign])), [signs]);
  const merchant = NODES.get(merchantAt(region, now).place)!, away = (place: string) => Boolean(save.trip) || save.at !== place;

  // ---------- câmera
  const clamp = ({ x, y, zoom }: typeof view, box = size) => {
    const least = Math.max(box.width / WIDTH, box.height / HEIGHT, 0.05), z = Math.min(MAX_ZOOM, Math.max(least, zoom));
    return { zoom: z, x: Math.min(0, Math.max(box.width - WIDTH * z, x)), y: Math.min(0, Math.max(box.height - HEIGHT * z, y)) };
  };
  const zoomBy = (factor: number, at = { x: size.width / 2, y: size.height / 2 }) => setView((old) => {
    const { zoom } = clamp({ ...old, zoom: old.zoom * factor }), k = zoom / old.zoom;
    return clamp({ zoom, x: at.x - (at.x - old.x) * k, y: at.y - (at.y - old.y) * k });
  });
  const goTo = (x: number, y: number, box = size) => setView(({ zoom }) => { const z = Math.max(zoom, 0.6); return clamp({ zoom: z, x: box.width / 2 - center(x) * z, y: box.height / 2 - center(y) * z }, box); });
  const latest = useRef({ zoomBy, goTo, clamp, me, focus });
  latest.current = { zoomBy, goTo, clamp, me, focus };

  useLayoutEffect(() => {
    const element = frame.current!;
    let first = true;
    const observer = new ResizeObserver(() => {
      const box = { width: element.clientWidth, height: element.clientHeight };
      if (!box.width) return; // aba escondida
      setSize(box);
      const { focus: target, me: self } = latest.current, start = (target && regionOf(target.id) === region && NODES.get(target.id)) || (regionNow(save) === region ? self : NODES.get(REGIONS[region].start)!);
      if (first) latest.current.goTo(start.x, start.y, box); else setView((old) => latest.current.clamp(old, box));
      first = false;
    });
    observer.observe(element);
    // O React registra a roda como passiva; aqui ela precisa impedir a página de rolar.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if ((event.target as Element).closest("[data-scene]")) return; // durante a cena, a câmera do jogador não muda
      const box = element.getBoundingClientRect();
      latest.current.zoomBy(Math.exp(-event.deltaY * 0.0015), { x: event.clientX - box.left, y: event.clientY - box.top });
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => { observer.disconnect(); element.removeEventListener("wheel", wheel); };
  }, []);
  const [mark, setMark] = useState<Focus | null>(null), [gate, setGate] = useState<string | null>(null); // `gate`: cadeado com a ficha aberta
  useEffect(() => {
    const node = focus && (focus.spot ?? NODES.get(focus.id));
    if (!node || regionOf(focus.id) !== region) return;
    // Mede a tela agora: logo depois de trocar de região, o tamanho guardado ainda é zero.
    const { clientWidth: width, clientHeight: height } = frame.current!;
    if (width) latest.current.goTo(node.x, node.y, { width, height });
    if (!focus.mark) return;
    setMark(focus);
    const timer = window.setTimeout(() => setMark(null), 6000);
    return () => window.clearTimeout(timer);
  }, [focus, region]);
  const marked = mark ? mark.spot ?? NODES.get(mark.id) : undefined;

  const pointerDown = (event: ReactPointerEvent) => {
    if (!pointers.current.size) dragged.current = 0;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };
  const pointerMove = (event: ReactPointerEvent) => {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const after = { x: event.clientX, y: event.clientY }, dx = after.x - before.x, dy = after.y - before.y;
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, after);
    dragged.current += Math.abs(dx) + Math.abs(dy);
    // Só captura depois de arrastar de verdade; antes disso o toque ainda pode ser um clique num ponto.
    if (dragged.current > 6 && !frame.current!.hasPointerCapture(event.pointerId)) frame.current!.setPointerCapture(event.pointerId);
    if (other) {
      const box = frame.current!.getBoundingClientRect(), gap = (point: { x: number; y: number }) => Math.max(1, Math.hypot(point.x - other.x, point.y - other.y));
      zoomBy(gap(after) / gap(before), { x: (after.x + other.x) / 2 - box.left, y: (after.y + other.y) / 2 - box.top });
    }
    const share = other ? 0.5 : 1;
    setView((old) => clamp({ ...old, x: old.x + dx * share, y: old.y + dy * share }));
  };
  const pointerEnd = (event: ReactPointerEvent) => { pointers.current.delete(event.pointerId); };
  const click = (action: () => void) => () => { if (dragged.current <= 6) action(); };

  // ---------- o que está na tela
  // De 8 em 8 quadros, para não refazer a tela da água a cada passo da câmera.
  const reach = (offset: number, length: number, limit: number) => { const from = Math.max(0, Math.floor(-offset / view.zoom / TILE / 8) * 8); return [from, Math.min(limit - from, Math.ceil(length / view.zoom / TILE / 8) * 8 + 8)]; };
  const [x, w] = reach(view.x, size.width, map.width), [y, h] = reach(view.y, size.height, map.height), tilesOn = { x, y, w, h };
  const screen = (x: number, y: number) => ({ left: center(x) * view.zoom + view.x, top: center(y) * view.zoom + view.y });
  const visible = ({ left, top }: { left: number; top: number }, margin = 80) => left > -margin && top > -margin && left < size.width + margin && top < size.height + margin;
  const px = (value: number) => value / view.zoom; // traço com a mesma espessura em qualquer zoom
  const actor = Math.min(112, Math.max(44, 64 * view.zoom));
  const slice = { width: WIDTH / map.slices, height: HEIGHT / map.slices };
  const edges = useMemo(() => map.edges.filter((edge) => isRevealed(edge.a, badges) && isRevealed(edge.b, badges)), [map, badges]);
  const nodes = useMemo(() => map.nodes.filter((node) => isRevealed(node.id, badges)), [map, badges]);

  // Quem ficaria em cima de outro na tela vira um grupo só, com a contagem. Os parados vêm primeiro para o grupo não pular.
  const groups: { spot: { left: number; top: number }; first: Traveler; look: ReturnType<typeof spotOf>; ids: string[] }[] = [];
  const mine = screen(me.x, me.y);
  for (const traveler of [...travelers].sort((a, b) => Number(Boolean(a.trip)) - Number(Boolean(b.trip)))) {
    if (regionOf(traveler.at) !== region) continue; // sobra de um instante, na troca de região
    if (!isRevealed(traveler.trip?.to ?? traveler.at, badges) || !isRevealed(traveler.at, badges)) continue;
    const look = spotOf(traveler, now), spot = screen(look.x, look.y);
    if (!visible(spot)) continue;
    const near = groups.find((group) => Math.hypot(group.spot.left - spot.left, group.spot.top - spot.top) < actor * 0.8);
    if (near) near.ids.push(traveler.id); else groups.push({ spot, first: traveler, look, ids: [traveler.id] });
  }

  return (
    <div
      ref={frame} role="group" aria-label={`Mapa de ${REGIONS[region].name}. Arraste para mover e use a roda ou dois dedos para aproximar.`}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onPointerLeave={pointerEnd}
      onClick={(event) => { if (dragged.current <= 6 && !(event.target as Element).closest("button, a")) { setGate(null); onEmpty(); } }}
      className="relative isolate h-[62vh] min-h-[380px] cursor-grab touch-none select-none overflow-clip bg-[#0a1022] active:cursor-grabbing lg:h-[calc(100dvh-190px)] lg:min-h-[560px]"
    >
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: WIDTH, height: HEIGHT, transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={art(`${region}/geral.webp`)} alt="" draggable={false} className="absolute inset-0 h-full w-full max-w-none" />
        {view.zoom >= DETAIL_ZOOM && Array.from({ length: map.slices ** 2 }, (_, i) => {
          const row = Math.floor(i / map.slices), column = i % map.slices, left = column * slice.width, top = row * slice.height;
          const shown = left * view.zoom + view.x < size.width && (left + slice.width) * view.zoom + view.x > 0 && top * view.zoom + view.y < size.height && (top + slice.height) * view.zoom + view.y > 0;
          // eslint-disable-next-line @next/next/no-img-element
          return shown && <img key={i} src={art(`${region}/${row}-${column}.webp`)} alt="" draggable={false} className={`absolute max-w-none ${view.zoom >= 1 ? "[image-rendering:pixelated]" : ""}`} style={{ left, top, width: slice.width, height: slice.height }} />;
        })}
        {view.zoom >= LIVE_ZOOM && size.width > 0 && <LiveTiles region={region} map={map} {...tilesOn} />}
        <CloudShadows />
        <Clouds map={map} badges={badges} />
        <svg aria-hidden viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="absolute inset-0 h-full w-full" fill="none" strokeLinejoin="round" strokeLinecap="round">
          {edges.map((edge) => {
            const locked = passage(edge.a, edge.b, means)?.by === null;
            return <g key={`${edge.a}~${edge.b}`} stroke={locked ? "#ef4444" : "#ffffff"} strokeOpacity={locked ? 0.9 : 0.55} strokeWidth={px(3)}><path d={line(edge.path)} strokeDasharray={locked ? `${px(8)} ${px(7)}` : undefined} /><path d={line(edge.path, true)} strokeDasharray={`${px(1)} ${px(8)}`} /></g>;
          })}
          {plan && <path d={line(plan.points)} stroke="#0f172a" strokeWidth={px(9)} />}
          {plan && <g stroke={plan.blocked.length ? "#f87171" : "#fde047"} strokeWidth={px(5)}><path d={line(plan.points)} /><path d={line(plan.points, true)} strokeOpacity={0.8} strokeDasharray={`${px(1)} ${px(10)}`} /></g>}
        </svg>
      </div>

      <div aria-hidden className={`pointer-events-none absolute inset-0 transition-colors duration-1000 ${skyAt(now)}`} />

      {view.zoom >= SPOT_ZOOM && spots.map((item) => {
        const at = screen(item.x, item.y), tile = TILE * view.zoom, active = item.id === spotId;
        if (!isRevealed(item.place, badges) || !visible(at, 120)) return null;
        if (item.kind === "person" || item.kind === "trainer") return <Person key={item.id} look={item.look!} label={away(item.place) ? `${item.name}: vá até ${nameOf(item.place)} para conversar` : item.name} at={at} tile={tile} size={actor} far={away(item.place)} sign={signs.get(whoIs(item)) ?? "talk"} active={active} onClick={click(() => onSpot(item))} />;
        const { Icon, tone, w, h } = BUILDING[item.kind], leader = item.kind === "gym" ? gymAt(save, item.place) : null, far = away(item.place), sign = signs.get(whoIs(item));
        return (
          <button key={item.id} type="button" aria-label={`${item.name}, ${NODES.get(item.place)!.name}`} title={`${leader ? `Ginásio de ${leader.gym.name}` : item.name}${far ? `: vá até ${nameOf(item.place)} para entrar` : ""}`} onClick={click(() => onSpot(item))} style={{ left: at.left, top: at.top + tile / 2, width: w * tile, height: h * tile }} className={`group absolute -translate-x-1/2 -translate-y-full cursor-pointer rounded-lg border-2 transition ${active ? "border-yellow-300 bg-yellow-300/20" : far ? "border-transparent brightness-75" : "border-transparent hover:border-white/80 hover:bg-white/20"}`}>
            {sign && <span className="absolute left-1/2 top-0 z-10 -translate-y-2"><Mark sign={sign} /></span>}
            {leader ? (
              // eslint-disable-next-line @next/next/no-img-element
              <span className={`absolute left-1/2 top-0 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center overflow-hidden rounded-full border-2 bg-slate-950 ${leader.state === "open" ? "border-yellow-300" : leader.state === "beaten" ? "border-emerald-300" : "border-slate-500"}`}><img src={leaderUrl(leader.gym.id)} alt="" draggable={false} className={`h-14 w-14 max-w-none translate-y-2 object-contain [image-rendering:pixelated] ${leader.state === "waiting" ? "brightness-75" : ""}`} /></span>
            ) : <span className={`absolute left-1/2 top-0 grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-slate-950 text-white shadow ${tone}`}><Icon size={13} /></span>}
          </button>
        );
      })}
      {view.zoom >= SPOT_ZOOM && nodes.flatMap((node) => npcsAt(save, node.id)).map((npc) => {
        const found = trainerSpot(npc.id), at = found && screen(found.x, found.y);
        return found && at && visible(at) && <Person key={npc.id} look={found.look} label={`${npc.name}, treinador`} at={at} tile={TILE * view.zoom} size={actor} far={away(npc.place)} sign="rival" active={npc.id === spotId} onClick={click(() => onSpot(npc))} />;
      })}

      {view.zoom >= SPOT_ZOOM && isRevealed(merchant.id, badges) && visible(screen(merchant.x, merchant.y)) && <Person look="gentleman" label="Mercador viajante" at={screen(merchant.x + 2.5, merchant.y)} tile={TILE * view.zoom} size={actor} far={away(merchant.id)} sign="talk" active={false} onClick={click(() => onPlace(merchant.id))} />}

      {edges.map((edge) => {
        if (passage(edge.a, edge.b, means)?.by !== null) return null;
        const middle = positionAt(edge.path, 0.5), spot = screen(middle.x, middle.y);
        const id = edgeKey(edge.a, edge.b);
        return visible(spot) && <button key={id} type="button" aria-expanded={gate === id} aria-label={`Caminho fechado entre ${nameOf(edge.a)} e ${nameOf(edge.b)}: ver como abrir`} title={`${LOCKS[id].reason} Toque para ver como abrir.`} style={spot} onClick={click(() => setGate(gate === id ? null : id))} className={`absolute z-[5] grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-2 bg-red-950 text-red-100 shadow-lg shadow-black/50 hover:scale-110 hover:border-white ${gate === id ? "border-white" : "border-red-300"}`}><LockIcon size={14} /></button>;
      })}

      {nodes.map((node) => {
        const spot = screen(node.x, node.y);
        if (!visible(spot)) return null;
        const city = node.type === "city", active = node.id === selectedId, rivals = npcsAt(save, node.id).length, gym = gymAt(save, node.id)?.state === "open", sign = asked.get(node.id);
        return (
          <button key={node.id} type="button" style={spot} aria-pressed={active} aria-label={`${node.name}, ${TYPE_LABEL[node.type]}${gym ? ", líder disponível" : ""}`} onClick={click(() => onPlace(node.id))} className="absolute grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center">
            <span className={`rounded-full border-2 border-slate-950 shadow ${city ? "h-5 w-5" : "h-3.5 w-3.5"} ${active ? "bg-yellow-300 ring-2 ring-yellow-300" : gym ? "bg-emerald-300 ring-2 ring-emerald-300" : city ? "bg-orange-400" : node.type === "special" ? "bg-fuchsia-400" : "bg-white"}`} />
            {(city || active || view.zoom >= 0.45) && (
              <span className={`absolute top-8 flex cursor-pointer items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${active ? "bg-yellow-300 text-slate-950" : "bg-slate-950/85 text-white"}`}>
                {sign && <span aria-label={sign === "!" ? "alguém tem um pedido" : "alguém espera algo de você"} className={`grid h-4 w-4 place-items-center rounded-full font-black text-slate-950 ${sign === "!" ? "bg-yellow-300 ring-1 ring-slate-950" : "bg-emerald-300 ring-1 ring-slate-950"}`}>{sign}</span>}{node.name}{gym && <Trophy size={11} />}{view.zoom >= 0.45 && PLACES[node.id]?.market && <ShoppingBag size={11} />}{rivals > 0 && view.zoom >= 0.45 && <><Swords size={11} />{rivals}</>}
              </span>
            )}
          </button>
        );
      })}

      {marked && (
        <span aria-hidden style={{ ...screen(marked.x, marked.y), zIndex: 4 }} className="pointer-events-none absolute grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center">
          <span className="absolute inset-0 rounded-full border-4 border-cyan-300 motion-safe:animate-ping" /><span className="absolute inset-2 rounded-full border-2 border-cyan-200" />
          {mark && !mark.spot && !isRevealed(mark.id, badges) && <span className="absolute top-full whitespace-nowrap rounded bg-cyan-300 px-2 py-0.5 text-[11px] font-bold text-slate-950">{marked.name}, ainda na névoa</span>}
        </span>
      )}

      {groups.map(({ spot, first, look, ids }) => {
        // Abre espaço quando o meu personagem está no mesmo ponto.
        const beside = present && Math.hypot(spot.left - mine.left, spot.top - mine.top) < actor * 0.5 ? actor * 0.55 : 0;
        return (
          <button key={first.id} type="button" aria-label={ids.length > 1 ? `Grupo de ${ids.length} treinadores` : `Treinador ${first.name}`} onClick={click(() => onGroup(ids))} style={{ left: spot.left + beside, top: spot.top, width: actor * 0.55, height: actor * 0.75, zIndex: 2 }} className="absolute -translate-x-1/2 -translate-y-[88%] cursor-pointer">
            <span className="pointer-events-none absolute left-1/2 top-1/2 block -translate-x-1/2 -translate-y-1/2" style={{ width: actor, height: actor }}>{look.wet && <Surf direction={look.direction} />}<TrainerCanvas trainer={first.trainer} direction={look.direction} animated={look.moving && !look.wet} className="h-full w-full" /></span>
            {ids.length > 1 ? <span className="pointer-events-none absolute -right-2 -top-1 grid h-5 min-w-5 place-items-center rounded-full border border-slate-950 bg-cyan-300 px-1 text-[11px] font-bold text-slate-950">{ids.length}</span>
              : view.zoom >= 0.45 && <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-950/75 px-1.5 text-[10px] font-bold text-slate-100">{first.name}</span>}
          </button>
        );
      })}

      {boatsNow(region, now).map(({ line, x, y, direction, side, sailing, to, left }) => {
        const at = screen(x, y), own = present && me.line === line.id;
        if (!line.via.every((id) => isRevealed(id, badges)) || !visible(at, 160)) return null;
        return <Vessel key={line.id} boat={line.boat} at={at} tile={TILE * view.zoom} direction={BOATS[line.boat].frames ? direction : side} moving={sailing} mine={own ? me.name : undefined} label={view.zoom >= 0.35 ? `${line.name}: ${sailing ? "chega" : "sai"} ${sailing ? "a" : "para"} ${nameOf(to)} às ${clock(now + left * 60_000)}` : undefined} />;
      })}
      {PORTS.flatMap((port) => Object.entries(port.ship?.docks ?? {}).map(([place, [x, y, out]]) => {
        const seen = regionOf(place) === region && isRevealed(place, badges) ? shipAt(port, place, now) : null, at = seen && screen(x + seen.away * 14 * out, y + seen.away * 5);
        return seen && at && visible(at, 200) && <Vessel key={port.name + place} boat="ss-anne" at={at} tile={TILE * view.zoom} direction={seen.leaving === (out > 0) ? 2 : 1} faded={seen.away} moving={seen.away > 0} label={view.zoom >= 0.35 ? port.name : undefined} />;
      }))}

      {present && challenger && visible(mine) && (
        <div style={{ left: mine.left + actor * 0.55, top: mine.top, zIndex: 3 }} className="pointer-events-none absolute -translate-x-1/2 -translate-y-[88%]">
          <span className="absolute bottom-full left-1/2 grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full border-2 border-slate-950 bg-white text-base font-black leading-none text-red-600 motion-safe:animate-bounce">!</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lookUrl(trainerSpot(challenger.id)?.look ?? "man")} alt={challenger.name} style={{ height: actor * 0.62 }} className="max-w-none drop-shadow [image-rendering:pixelated]" />
        </div>
      )}

      {present && visible(mine) && !me.aboard && (
        <div style={{ ...mine, width: actor, height: actor, zIndex: 3 }} className={`pointer-events-none absolute -translate-x-1/2 -translate-y-[78%] ${me.under ? "opacity-40" : ""}`}>
          <span aria-hidden className="absolute bottom-[14%] left-1/2 h-[16%] w-[48%] -translate-x-1/2 rounded-full border-2 border-emerald-300 bg-emerald-300/25" />
          {me.wet && <Surf direction={me.direction} />}
          <TrainerCanvas trainer={me.trainer} view={me.by === "bike" || me.by === "sprint" ? "k" : "w"} direction={me.direction} animated={me.moving && !me.wet} label={`Você, ${me.name}`} className="h-full w-full" />
          <span className="absolute left-1/2 top-0 -translate-x-1/2 whitespace-nowrap rounded bg-emerald-300 px-1.5 text-[10px] font-bold text-slate-950">{me.name}</span>
        </div>
      )}

      {PORTS.flatMap((port) => port.ends.map((from) => {
        const at = screen(...embarkAt(port, from)), target = regionOf(port.ends.find((id) => id !== from)!), Icon = PORT_ICON[port.by];
        if (regionOf(from) !== region || !isRevealed(from, badges) || !visible(at)) return null;
        return (
          <button key={port.name + from} type="button" style={at} onClick={click(() => onPlace(from))} aria-label={`Embarque para ${REGIONS[target].name}: ${port.name}, em ${nameOf(from)}`} title={`${port.name}: sai de ${nameOf(from)} para ${REGIONS[target].name}`} className={`absolute z-[4] flex -translate-x-1/2 cursor-pointer flex-col items-center gap-0.5 hover:scale-110 ${port.by === "ship" ? "-translate-y-[130%]" : "-translate-y-1/2"}`}>
            <span className="grid h-9 w-9 place-items-center rounded-xl border-2 border-amber-200 bg-amber-400 text-slate-950 shadow-lg shadow-black/50"><Icon size={19} /></span>
            {view.zoom >= 0.3 && <span className="whitespace-nowrap rounded bg-amber-300 px-1.5 text-[11px] font-black text-slate-950">Para {REGIONS[target].name}</span>}
          </button>
        );
      }))}

      {(() => {
        const edge = gate ? edges.find((item) => edgeKey(item.a, item.b) === gate) : undefined, middle = edge && positionAt(edge.path, 0.5), at = middle && screen(middle.x, middle.y);
        if (!edge || !at || !visible(at) || passage(edge.a, edge.b, means)?.by !== null) return null;
        // Abre para o lado que tem espaço, sem sair da janela.
        const left = Math.min(size.width - 296, Math.max(8, at.left - 144)), below = at.top < size.height / 2;
        return <LockCard lock={LOCKS[gate!]} ends={[edge.a, edge.b]} region={region} save={save} style={{ left, ...(below ? { top: at.top + 24 } : { bottom: size.height - at.top + 24 }) }} onLocate={onLocate} onClose={() => setGate(null)} />;
      })()}

      <div className="absolute right-3 top-3 z-10 flex flex-col gap-2" onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" aria-label="Aproximar" className={BUTTON} onClick={() => zoomBy(1.4)}><Plus size={16} /></button>
        <button type="button" aria-label="Afastar" className={BUTTON} onClick={() => zoomBy(1 / 1.4)}><Minus size={16} /></button>
        <button type="button" aria-label="Ir até o meu personagem" className={BUTTON} onClick={() => (present ? goTo(me.x, me.y) : onHome())}><Crosshair size={16} /></button>
      </div>
      {children}
    </div>
  );
}
