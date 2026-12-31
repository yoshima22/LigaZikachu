import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { GYMS, ITEMS, KEYS, MATERIALS } from "@/lib/world-map/content";
import { nameOf } from "@/lib/world-map/map";
import { VARIANTS, isVariant } from "@/lib/world-map/play";
import { listGames, loadContent, loadGame, loadHistory } from "@/lib/world-map/store";
import { ContentEditor } from "./content-editor";
import { INPUT, PLAIN } from "./styles";
import { PlayerEditor } from "./player-editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Painel do World Mode" };

const PATH = "/admin/mundo", TABS = { jogadores: "Jogadores", conteudo: "Textos, mercado e chances", historico: "Histórico" } as const;
const when = (time: number) => new Date(time).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const LABELS: Record<string, string> = { at: "lugar", coins: "moedas", badges: "insígnias", keys: "itens-chave", bag: "mochila", chest: "baú", mats: "materiais", stamina: "stamina" };
const known = (id: string) => (ITEMS as Record<string, { name: string }>)[id]?.name ?? (KEYS as Record<string, { name: string }>)[id]?.name ?? MATERIALS[id] ?? GYMS.find((gym) => gym.id === id)?.name ?? nameOf(id);
/** Um valor do histórico em palavras. */
function say(value: unknown): string {
  if (Array.isArray(value)) return value.map((id) => known(String(id))).join(", ") || "nada";
  if (value && typeof value === "object") return Object.entries(value).map(([id, amount]) => `${known(id)} x${amount}`).join(", ") || "nada";
  return typeof value === "string" ? known(value) : typeof value === "number" ? value.toLocaleString("pt-BR") : "nada";
}

export default async function WorldPanelPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdmin();
  const params = await searchParams, one = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : "");
  const tab = Object.hasOwn(TABS, one("aba")) ? (one("aba") as keyof typeof TABS) : "jogadores", search = one("busca").trim().slice(0, 60), playerId = one("jogador"), variant = one("modo");
  const content = await loadContent();
  const chosen = tab === "jogadores" && playerId && isVariant(variant) ? await Promise.all([prisma.player.findUnique({ where: { id: playerId }, select: { displayName: true } }), loadGame(playerId, variant)]) : null;
  const [games, history] = await Promise.all([tab === "jogadores" && !chosen ? listGames(search) : [], tab === "historico" ? loadHistory() : []]);
  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6">
      <div>
        <Link href="/admin" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"><ArrowLeft size={14} /> Admin</Link>
        <h1 className="mt-2 text-xl font-bold text-white">Painel do World Mode</h1>
        <p className="mt-1 text-sm text-slate-400">Tudo que você muda aqui fica no histórico, com quem mudou e o valor de antes. <Link href="/mundo" className="text-cyan-200 underline">Abrir o mapa</Link></p>
      </div>
      <nav aria-label="Partes do painel" className="flex flex-wrap gap-2">{(Object.keys(TABS) as (keyof typeof TABS)[]).map((id) => <Link key={id} href={`${PATH}?aba=${id}`} aria-current={tab === id ? "page" : undefined} className={`${PLAIN} ${tab === id ? "!border-[#FFCB05] !bg-[#FFCB05]/10 !text-[#FFCB05]" : ""}`}>{TABS[id]}</Link>)}</nav>

      {chosen && isVariant(variant) && (chosen[0] && chosen[1].save ? <>
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold text-white">{chosen[0].displayName}, modo {VARIANTS[variant].name}</h2><Link href={PATH} className={PLAIN}>Todos os jogadores</Link></div>
        <PlayerEditor key={JSON.stringify(chosen[1].save)} playerId={playerId} variant={variant} save={chosen[1].save} now={chosen[1].now} />
      </> : <p className="text-sm text-slate-400">Este jogador ainda não começou neste modo. <Link href={PATH} className="text-cyan-200 underline">Ver todos</Link></p>)}

      {tab === "jogadores" && !chosen && <>
        <form className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 text-xs text-slate-400">Procurar jogador<input name="busca" type="search" defaultValue={search} maxLength={60} className={`${INPUT} mt-1 block w-full`} /></label><button type="submit" className={PLAIN}>Procurar</button></form>
        {games.length ? <ul className="space-y-2">{games.map((game) => <li key={game.playerId + game.variant}><Link href={`${PATH}?jogador=${game.playerId}&modo=${game.variant}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl border border-slate-700 bg-slate-950/60 px-4 py-3 text-sm text-slate-300 hover:border-slate-500"><strong className="text-white">{game.name} <span className="font-normal text-slate-400">({VARIANTS[game.variant]?.name ?? game.variant})</span></strong><span>{game.travelling ? "Saiu de" : "Em"} {nameOf(game.at)}, {game.coins} moedas, {game.badges} {game.badges === 1 ? "insígnia" : "insígnias"}</span><span className="text-xs text-slate-500">{when(game.updatedAt)}</span></Link></li>)}</ul> : <p className="text-sm text-slate-400">{search ? "Ninguém com esse nome começou o modo." : "Ninguém começou o modo ainda. Por enquanto ele só abre para admin."}</p>}
      </>}

      {tab === "conteudo" && <ContentEditor saved={content} />}

      {tab === "historico" && (history.length ? <ul className="space-y-2">{history.map((row) => { const before = (row.before ?? {}) as Record<string, unknown>, after = (row.after ?? {}) as Record<string, unknown>; return (
        <li key={row.id} className="rounded-2xl border border-slate-700 bg-slate-950/60 px-4 py-3 text-sm text-slate-300">
          <p className="flex flex-wrap justify-between gap-2"><strong className="text-white">{row.what}{row.variant && isVariant(row.variant) && ` (${VARIANTS[row.variant].name})`}</strong><span className="text-xs text-slate-500">{row.who}, {when(row.when)}</span></p>
          {row.content ? <p className="mt-1 break-words text-xs"><span className="text-slate-500">{say(row.before)}</span> → {say(row.after)}</p> : <ul className="mt-1 text-xs">{Object.keys(after).map((key) => <li key={key} className="break-words">{LABELS[key] ?? key}: <span className="text-slate-500">{say(before[key])}</span> → {say(after[key])}</li>)}</ul>}
        </li>); })}</ul> : <p className="text-sm text-slate-400">Nenhuma mudança ainda.</p>)}
    </div>
  );
}
