"use client";

import { Fragment, useState, type ReactNode } from "react";
import { BALL_SIZE, ITEMS, KEYS, iconUrl, isBall, type ItemId, type Key } from "@/lib/world-map/content";
import { TEAM_SIZE, ballCount, bagCount, bagSize, hasCenter, huntSpots, looseOf, hpOf, teamOf, type Mascot } from "@/lib/world-map/game";
import { nameOf } from "@/lib/world-map/map";
import { TypeBadges } from "@/components/mascot/type-badges";
import { ROLES, typeLabel } from "@/lib/world-map/battle";
import { MATERIALS, materialIcon, type Boost } from "@/lib/world-map/content";
import { STATUS_INFO } from "@/lib/abilities/status";
import { worldModeAsset } from "@/world-data/assets";
import { MascotCard, Sprite } from "./mascot-card";
import type { Game } from "./use-game";
import { BUTTON, CARD, FIELD, PlaceLink } from "./ui";

const entries = (box: Partial<Record<ItemId, number>>) => Object.entries(box) as [ItemId, number][];
const PER_PAGE = 12;
/** O efeito que está à espera de ser usado. */
export const boostText = (boost: Boost) => boost.kind === "scent" ? `Próxima busca: ${typeLabel(boost.type)}` : boost.kind === "ticket" ? "Próximo barco de graça" : boost.kind === "luck" ? "Próxima vitória paga em dobro" : boost.kind === "aim" ? "Próxima bola: +50% de chance" : boost.kind === "ward" ? `Próxima luta sem ${boost.only.map((kind) => STATUS_INFO[kind].label.toLowerCase()).join(" nem ")}` : `${typeLabel(boost.type)}: +20% de Força por ${boost.left} luta${boost.left > 1 ? "s" : ""}`;

function Box({ image, title, text, tone, children }: { image: string; title: string; text: ReactNode; tone: string; children: ReactNode }) {
  return (
    <section className={`rounded-3xl border p-4 ${tone}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div className="flex items-center gap-3"><img src={worldModeAsset(image)} alt="" className="h-20 w-24 object-contain" /><div className="min-w-0 flex-1"><h2 className="text-xl font-black text-white">{title}</h2>{text}</div></div>
      <ul className="mt-3 space-y-2 text-xs text-slate-300">{children}</ul>
    </section>
  );
}

function Icon({ id }: { id: ItemId | Key }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={iconUrl(id)} alt="" loading="lazy" className="h-10 w-10 shrink-0 object-contain [image-rendering:pixelated]" />;
}

const Where = ({ places, onLocate }: { places: string[]; onLocate: (id: string) => void }) => <span className="mt-1 block">{places.length ? <>Procure em {places.map((id, i) => <Fragment key={id}>{i > 0 && " ou "}<PlaceLink id={id} onLocate={onLocate} /></Fragment>)}</> : "Nenhuma área aberta desta região tem este nível."}</span>;
/** Mascotes do jogador que ainda não foram capturados neste modo. */
function Loose({ game, owned, onLocate }: { game: Game; owned: Mascot[]; onLocate: (id: string) => void }) {
  const [wanted, setPage] = useState(0), free = looseOf(game.save, owned, game.now), resting = owned.filter((mascot) => !game.save.caught.includes(mascot.id)).length - free.length;
  const pages = Math.max(1, Math.ceil(free.length / (PER_PAGE * 2))), page = Math.min(wanted, pages - 1);
  return (
    <section className={`${CARD} lg:col-span-2`}>
      <h2 className="text-base font-bold text-white">Soltos pelas rotas ({free.length})</h2>
      <p className="mt-1 text-xs text-slate-400">Pare fora de uma cidade e procure mascotes. Cada lugar mostra os níveis e os elementos que aparecem ali; quanto mais raro o ovo e maior o nível, mais difícil a captura.{resting > 0 && ` ${resting} ferido${resting > 1 ? "s" : ""} ou descansando.`}{free.some((mascot) => mascot.sample) && " Os de exemplo existem só neste teste."}</p>
      <ul className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-300 sm:grid-cols-4 xl:grid-cols-6">{free.slice(page * PER_PAGE * 2, (page + 1) * PER_PAGE * 2).map((mascot) => <li key={mascot.id} className="rounded-xl border border-slate-800 bg-slate-900/50 p-2 text-center"><Sprite mascot={mascot} className="mx-auto h-14 w-14 opacity-60" /><strong className="block truncate text-slate-100">{mascot.name}</strong>Nv. {mascot.level}<span className="mt-1 flex justify-center gap-1"><TypeBadges types={mascot.types} /></span><span className="mt-1 block truncate text-slate-400" title={mascot.originLabel}>{mascot.originLabel}</span><Where places={huntSpots(game.save, mascot)} onLocate={onLocate} /></li>)}</ul>
      {!free.length && <p className="mt-3 text-sm text-slate-400">Todos os que podem aparecer já estão com você.</p>}
      {pages > 1 && <div className="mt-3 flex items-center justify-center gap-3 text-xs text-slate-300"><button type="button" className={BUTTON} disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>{page + 1} de {pages}<button type="button" className={BUTTON} disabled={page === pages - 1} onClick={() => setPage(page + 1)}>Próxima</button></div>}
    </section>
  );
}

export function BagPanel({ game, mascots, owned, rule, onLocate }: { onLocate: (id: string) => void; game: Game; mascots: Mascot[]; owned: Mascot[]; rule: string }) {
  const { save, dispatch } = game, [target, setTarget] = useState<ItemId | null>(null), [search, setSearch] = useState(""), [wanted, setPage] = useState(0);
  const center = hasCenter(save), team = teamOf(save, mascots), used = bagCount(save), size = bagSize(save), balls = ballCount(save);
  const use = (item: ItemId) => (["heal", "revive", "cure"].includes(ITEMS[item].effect.kind) ? setTarget(target === item ? null : item) : dispatch({ type: "use", item }));
  const toggle = (id: string) => dispatch({ type: "team", ids: save.team.includes(id) ? save.team.filter((item) => item !== id) : [...save.team, id] });
  const query = search.trim().toLowerCase(), rest = mascots.filter((mascot) => !save.team.includes(mascot.id) && (!query || mascot.name.toLowerCase().includes(query) || mascot.types.some((type) => typeLabel(type).toLowerCase().includes(query))));
  const pages = Math.max(1, Math.ceil(rest.length / PER_PAGE)), page = Math.min(wanted, pages - 1);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <p className={`lg:col-span-2 rounded-lg border px-4 py-3 text-sm ${center ? "border-emerald-400/40 bg-emerald-950/40 text-emerald-100" : "border-amber-300/40 bg-amber-950/30 text-amber-100"}`}>
        {center ? `Você está em ${nameOf(save.at)}: pode mexer no baú e trocar o time.` : "Longe de um baú, você só usa o que está na mochila. Para trocar o time ou guardar itens, pare em um ponto com Centro Pokémon."}
      </p>
      <Box image="backpack-small.webp" title="Mochila" tone="border-amber-300/20 bg-[#141008]" text={<><p className="text-xs text-amber-200">{used} de {size} espaços, mais {balls} de {BALL_SIZE} bolas numa bolsa à parte</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><span className="block h-full bg-gradient-to-r from-amber-300 to-orange-400" style={{ width: `${Math.min(100, (used / size) * 100)}%` }} /></div></>}>
        {balls > 0 && <li><ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">{entries(save.bag).filter(([id]) => isBall(id)).map(([id, amount]) => <li key={id} title={ITEMS[id].text} className="flex items-center gap-2 rounded-xl bg-slate-950/70 p-2"><Icon id={id} /><span className="min-w-0 flex-1"><strong className="block text-slate-100">{ITEMS[id].name}</strong><span className="text-amber-200">x{amount}</span></span></li>)}</ul></li>}
        {entries(save.bag).filter(([id]) => !isBall(id)).map(([id, amount]) => (
          <li key={id} className="rounded-xl bg-slate-950/70 p-3">
            <div className="flex items-center gap-2"><Icon id={id} /><span className="min-w-0 flex-1"><strong className="text-sm text-slate-100">{ITEMS[id].name} <span className="text-amber-200">x{amount}</span></strong><br />{ITEMS[id].text}</span>
              <span className="flex shrink-0 gap-1.5"><button type="button" className={BUTTON} aria-expanded={target === id} onClick={() => use(id)}>Usar</button>{center && <button type="button" className={BUTTON} onClick={() => dispatch({ type: "store", item: id })}>Guardar</button>}</span></div>
            {target === id && <div className="mt-2 flex flex-wrap gap-1.5">{team.map((mascot) => <button key={mascot.id} type="button" className={BUTTON} onClick={async () => { if (await dispatch({ type: "use", item: id, mascot: mascot.id })) setTarget(null); }}>{mascot.name} ({Math.ceil(hpOf(save, mascot.id) * 100)}%{save.status[mascot.id] && `, ${STATUS_INFO[save.status[mascot.id]].label}`})</button>)}</div>}
          </li>
        ))}
        {!used && <li className="text-slate-400">Mochila vazia. Compre nos mercados ou vasculhe os locais.</li>}
        {save.boost && <li className="flex items-center gap-2 rounded-xl border border-fuchsia-300/40 bg-fuchsia-950/30 p-3"><span className="flex-1"><strong className="block text-fuchsia-100">Efeito ativo</strong>{boostText(save.boost)}</span><button type="button" className={BUTTON} onClick={() => dispatch({ type: "dropBoost" })}>Encerrar</button></li>}
        <li className="pt-1"><strong className="text-slate-100">Materiais</strong>{Object.keys(save.mats).length ? <ul className="mt-1 flex flex-wrap gap-2">{Object.entries(save.mats).map(([type, amount]) => <li key={type} className="flex items-center gap-1.5 rounded-xl border border-white/10 px-2 py-1">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={materialIcon(type)} alt="" className="h-7 w-7 [image-rendering:pixelated]" />{MATERIALS[type]} <strong className="text-amber-200">x{amount}</strong></li>)}</ul> : ": nenhum. Vasculhe fora das cidades. Não ocupam espaço."}</li>
        <li className="pt-1"><strong className="text-slate-100">Itens-chave</strong>{save.keys.length ? <ul className="mt-1 grid gap-2 sm:grid-cols-2">{save.keys.map((key) => <li key={key} className="flex items-center gap-2 rounded-xl border border-cyan-300/20 p-2"><Icon id={key} /><span><strong className="block text-cyan-200">{KEYS[key].name}</strong>{KEYS[key].text}</span></li>)}</ul> : ": nenhum ainda. Eles abrem caminhos e não ocupam espaço."}</li>
      </Box>
      <Box image={`storage-chest-${center ? "open" : "closed"}.webp`} title="Baú" tone="border-cyan-300/20 bg-[#07131c]" text={<p className="text-xs text-cyan-200">{center ? "Aberto aqui. O mesmo baú aparece em todos os pontos." : "Fechado: só abre em pontos com Centro Pokémon."}</p>}>
        {entries(save.chest).map(([id, amount]) => <li key={id} className="flex items-center gap-2 rounded-xl bg-slate-950/70 p-3"><Icon id={id} /><strong className="flex-1 text-sm text-slate-100">{ITEMS[id].name} <span className="text-cyan-200">x{amount}</span></strong><button type="button" disabled={!center} className={BUTTON} onClick={() => dispatch({ type: "take", item: id })}>Pôr na mochila</button></li>)}
        {!entries(save.chest).length && <li className="text-slate-400">Nada guardado.</li>}
      </Box>
      <section className={`${CARD} lg:col-span-2`}>
        <h2 className="text-base font-bold text-white">Seu time <span className="text-sm font-normal text-slate-400">{team.length} de {TEAM_SIZE}</span></h2>
        <p className="text-xs text-slate-400">A vida e os estados ficam como a última luta deixou. Só itens do modo ou o Centro Pokémon recuperam.</p>
        <div className="mt-3 grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {team.map((mascot) => (
            <MascotCard key={mascot.id} mascot={mascot} save={save} active>
              <select aria-label={`Postura de ${mascot.name}`} value={save.roles[mascot.id] ?? mascot.role} onChange={(event) => dispatch({ type: "role", mascot: mascot.id, role: event.target.value })} className={`${FIELD} flex-1`}>{ROLES.map((role) => <option key={role.id} value={role.id}>{role.label}</option>)}</select>
              {center && <button type="button" className={BUTTON} onClick={() => toggle(mascot.id)}>Tirar do time</button>}
            </MascotCard>
          ))}
          {!team.length && <p className="text-sm text-slate-400">Ninguém no time. Escolha até {TEAM_SIZE} mascotes abaixo.</p>}
        </div>
      </section>
      <section className={`${CARD} lg:col-span-2`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-base font-bold text-white">Capturados fora do time ({rest.length})</h2><p className="mt-1 text-xs text-slate-400">{rule}</p></div>
          <input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} placeholder="Nome ou tipo" aria-label="Buscar mascote" className={`${FIELD} text-sm`} />
        </div>
        <div className="mt-3 grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {rest.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map((mascot) => <MascotCard key={mascot.id} mascot={mascot} save={save}><button type="button" disabled={!center || team.length >= TEAM_SIZE} className={`${BUTTON} w-full`} onClick={() => toggle(mascot.id)}>{team.length >= TEAM_SIZE ? "Time completo" : "Pôr no time"}</button></MascotCard>)}
          {!rest.length && <p className="text-sm text-slate-400">{query ? "Nenhum mascote encontrado." : "Nenhum capturado esperando vaga."}</p>}
        </div>
        {pages > 1 && <div className="mt-3 flex items-center justify-center gap-3 text-xs text-slate-300"><button type="button" className={BUTTON} disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>{page + 1} de {pages}<button type="button" className={BUTTON} disabled={page === pages - 1} onClick={() => setPage(page + 1)}>Próxima</button></div>}
      </section>
      <Loose game={game} owned={owned} onLocate={onLocate} />
    </div>
  );
}
