"use client";

import { createPortal } from "react-dom";
import { createContext, useCallback, useContext, useEffect, useMemo, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { getStaticSpriteUrl } from "@/lib/mascot-data";
import { getMascotImageRendering } from "@/lib/sprite-preferences";
import type { RetroMascot, RetroRank, RetroRival, Retrospectiva } from "@/lib/retrospectiva";
import { SharePanel } from "./share-card";

const BASE = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/assets/retrospectiva`;
const asset = (name: string) => `${BASE}/${name}.webp?v=3`; // v=3: templates reenviados em alta qualidade
const MUSIC = "/audio/retrospectiva.mp3";
const n = (x: number) => x.toLocaleString("pt-BR");
const plural = (x: number, one: string, many: string) => `${n(x)} ${x === 1 ? one : many}`;

type Rect = [number, number, number, number]; // x, y, largura, altura em pixels do template

/** Explicação curta de cada estatística, mostrada ao passar o mouse (a chave é o rótulo exibido no slide). */
const TIPS: Record<string, string> = {
  "SEU ANO DE MASCOTES": "Mascotes que chegaram à sua conta no ano: chocados de ovos, ganhos ou comprados.",
  "MAIS FORTE": "O mascote com a maior soma de atributos (Força + Agilidade + Carisma + Instinto + Vitalidade) da sua conta. Em empate, vale o nível.",
  "NÍVEL": "Nível atual do mascote.",
  "VITÓRIAS": "Vitórias no período mostrado (BYE e W/O não contam como vitória).",
  "DERROTAS": "Derrotas no período mostrado.",
  "EMPATES": "Partidas que terminaram empatadas.",
  "POKÉDEX": "Espécies que você registrou na Pokédex pela primeira vez neste ano.",
  "NASCERAM": "Mascotes novos que você obteve no ano.",
  "OVOS": "Ovos que você chocou no ano.",
  "RECICLADOS": "Mascotes que você reciclou (transformou em recompensas) no ano.",
  "EXPEDIÇÕES": "Expedições que você mandou seus mascotes fazerem no ano.",
  "PROTEÍNAS": "Proteínas Zika que você usou para aumentar atributos (Força, Agilidade, Carisma…) dos seus mascotes.",
  "PENAS DE RESET": "Penas Arco-Íris que você usou. Cada uma devolve o mascote ao nível 1 e sorteia de novo personalidade e atributos.",
  "BÔNUS EM BATALHA": "Quantas vezes, nos golpes das suas batalhas, um bônus de personalidade dos seus mascotes entrou em ação (Encorajador, Batedor, Leal…). Cada golpe com bônus conta 1, por isso o número costuma ser grande.",
  "MASCOTE MAIS VITORIOSO": "O mascote com mais vitórias em batalhas no ano.",
  "RANKING DE MASCOTES": "Sua posição no ranking geral de mascotes (entre todos os jogadores).",
  "MASCOTES NO RANKING": "Total de mascotes que participam do ranking.",
  "NO BAZAR VOCÊ FEZ": "Compras e vendas feitas no Bazar entre jogadores no ano.",
  "GASTOU NO BAZAR": "Quanto você gastou comprando de outros jogadores no Bazar neste ano.",
  "ARRECADOU NO BAZAR": "Quanto você recebeu vendendo para outros jogadores no Bazar neste ano.",
  "PARCEIRO": "O jogador com quem você mais negociou no Bazar.",
  "GANHOU": "Tudo que entrou na sua carteira de ZikaCoins no ano: prêmios, conquistas, apostas ganhas, vendas no Bazar e o que mais cair na conta.",
  "GASTOU": "Tudo que saiu da sua carteira no ano: loja, apostas, pacotes de figurinhas, compras no Bazar e o que mais tiver sido pago com ZikaCoins.",
  "SALDO": "ZikaCoins que você tem agora. A conta fecha: saldo do começo do ano + ganhou − gastou = saldo atual (por isso o saldo pode ser bem menor que o total ganho: você gastou muito também).",
  "MAIOR NEGÓCIO NO BAZAR": "O maior valor, em ZikaCoins, de uma única compra ou venda sua no Bazar neste ano.",
  "LUCRO NAS APOSTAS": "Quanto você ganhou menos o que apostou no Zikabet, só nas apostas já encerradas (negativo = prejuízo).",
  "LC COMPRADO": "LigaCash (LC) que você comprou com Pix ou cartão e foi para a sua carteira no ano, já contando o bônus de compra.",
  "BÔNUS DE COMPRA": "LC extra que você ganhou de bônus nas compras (promoções e pacotes).",
  "LC GASTO": "LigaCash que você gastou no ano (loja, bazar, passes e afins).",
  "LC EM PRESENTES": "LC de compras que você fez para presentear outros jogadores.",
  "ZIKABET ACERTOS": "Apostas do Zikabet que você acertou, em relação ao total de apostas já encerradas.",
  "COMPRAS NA LOJA": "Itens que você comprou na loja com ZikaCoins no ano.",
  "LIGACASH GASTO": "LigaCash que você gastou no ano.",
  "VOCÊ COLETOU": "Presentes que você coletou na Caixa de Presentes no ano.",
  "PRESENTES COLETADOS": "Presentes que você coletou na Caixa de Presentes no ano.",
  "PRESENTES DOS MASCOTES": "Presentes que os seus mascotes deram a outros jogadores: quando voltam de uma expedição, mandam um mimo ao dono de cada mascote amigo. Contamos pelas amizades que seus mascotes têm hoje.",
  "FIGURINHAS ENVIADAS": "Figurinhas repetidas que você enviou de presente a outros jogadores.",
  "CÓDIGOS TCG DO SITE": "Códigos de cartas do TCG que você recebeu pelo site desde o início da 3ª Edição.",
  "CÓDIGOS RESGATADOS": "Códigos promocionais que você resgatou no ano.",
  "RAID JOHTO": "Lutas que você fez na Raid dos Líderes de Johto.",
  "DANO NA RAID": "Dano total que você causou na Raid dos Líderes de Johto.",
  "CÓDIGOS TCG": "Códigos de cartas do TCG que você recebeu pelo site desde o início da 3ª Edição.",
  "BATALHAS PVE": "Batalhas da Arena contra o computador no ano inteiro.",
  "BATALHAS PVP": "Batalhas da Arena contra outros jogadores (ataques + defesas) no ano.",
  "ATAQUES PVP": "Vezes em que você atacou outro jogador na Arena.",
  "DEFESAS PVP": "Vezes em que outro jogador atacou você e seu time defendeu na Arena.",
  "TÍTULOS": "Ligas em que você terminou em 1º lugar.",
  "PÓDIOS (TOP 3)": "Ligas em que você terminou entre os 3 primeiros.",
  "MELHOR COLOC.": "Sua melhor colocação final em uma liga encerrada no ano.",
  "PARTIDAS": "Partidas disputadas (sem contar BYE).",
  "POSIÇÃO": "Sua posição final na Liga Zikachu — 3ª Edição, contando a chave final (Top 4: campeão, vice, 3º e 4º).",
  "PONTOS": "Pontos acumulados no ranking.",
  "POSIÇÃO FINAL": "Sua posição final na Liga Zikachu — 3ª Edição, contando a chave final (Top 4: campeão, vice, 3º e 4º).",
  "RANKING GERAL": "Sua posição no ranking geral (todas as temporadas) do torneio de cartas.",
  "PONTOS GERAIS": "Pontos no ranking geral do torneio de cartas.",
  "TEMPORADA": "Sua posição no ranking da temporada do torneio de cartas.",
  "PONTOS TEMPORADA": "Pontos na temporada do torneio de cartas.",
  "PARTIDAS TCG": "Partidas de cartas que você jogou na 3ª Edição.",
  "3ª EDIÇÃO": "Sua posição final na Liga Zikachu — 3ª Edição, contando a chave final.",
  "CONQUISTAS": "Conquistas que você desbloqueou no ano.",
  "MEDALHAS": "Medalhas que você recebeu no ano.",
  "POSIÇÃO NA 3ª EDIÇÃO": "Sua posição final na Liga Zikachu — 3ª Edição, contando a chave final.",
  "PONTOS EM CONQUISTAS": "Pontos ganhos com conquistas no ano.",
  "TÍTULOS DE LIGA": "Soma dos títulos (1º lugar) nas ligas Semanal e Rush.",
  "VOCÊ VENCEU MAIS": "O jogador que você mais derrotou no ano (ligas e torneio).",
  "PERDEU MAIS PARA": "O jogador que mais te derrotou no ano (ligas e torneio).",
  "SEU ANO EM NÚMEROS": "Soma de todas as partidas das ligas Semanal e Rush e do torneio de cartas (3ª Edição). A Arena não entra.",
  "PACOTES ABERTOS": "Pacotes de figurinhas que você abriu no ano.",
  "ÁLBUM": "Figurinhas diferentes que você tem, do total do álbum.",
  "REPETIDAS": "Figurinhas repetidas que foram convertidas automaticamente em ZikaCoins.",
  "ENVIADAS": "Figurinhas repetidas que você enviou de presente a outros jogadores.",
};
const tipKey = (text: string) => (TIPS[text.trim()] ? text.trim() : TIPS[text.split(":")[0].trim()] ? text.split(":")[0].trim() : undefined);
const tipFor = (text: string) => { const k = tipKey(text); return k ? TIPS[k] : undefined; };

/** Nome em MAIÚSCULAS quebrado em até `max` linhas de ~`per` letras (palavra grande ou sobra vira "…"), para nomes longos não encolherem o texto. */
function nameLines(name: string, per = 14, max = 2): string[] {
  const cut = (t: string) => (t.length > per ? `${t.slice(0, per - 1)}…` : t);
  const lines: string[] = [];
  let cur = "";
  for (const w of name.trim().toUpperCase().split(/\s+/)) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= per) cur += ` ${w}`;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  const out = lines.slice(0, max).map(cut);
  if (lines.length > max && !out[max - 1].endsWith("…")) out[max - 1] = out[max - 1].length >= per ? `${out[max - 1].slice(0, per - 1)}…` : `${out[max - 1]}…`;
  return out.length ? out : ["—"];
}
const NameLines = ({ name, per, max }: { name: string; per?: number; max?: number }) => <>{nameLines(name, per, max).map((l, i) => <div key={i}>{l}</div>)}</>;
/** Uma linha só, cortada com "…" quando passa de `max` letras. */
const clip = (name: string, max: number) => { const t = name.toUpperCase(); return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t; };

/** Ordem de aparição dos textos de um slide (cada Slot pega o próximo número). */
const SlideCtx = createContext({ n: 0 });
const NUM = /#?\d{1,3}(?:\.\d{3})+|#?\d+/g;

/** Conta os números do texto de 0 até o valor final (ignora "#3" e anos). Devolve a função que encerra/pinta o valor final. */
function countUp(root: HTMLElement, delay: number, ms: number) {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return () => {};
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const items: { node: Text; text: string; parts: { start: number; end: number; value: number }[] }[] = [];
  for (let nd = walker.nextNode(); nd; nd = walker.nextNode()) {
    const text = nd.nodeValue ?? "";
    const parts = [...text.matchAll(NUM)]
      .filter((m) => !m[0].startsWith("#"))
      .map((m) => ({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length, value: Number(m[0].replace(/\./g, "")), dotted: m[0].includes(".") }))
      .filter((q) => q.value >= 10 && !(q.value >= 1990 && q.value <= 2100 && !q.dotted));
    if (parts.length) items.push({ node: nd as Text, text, parts });
  }
  if (!items.length) return () => {};
  const paint = (k: number) => {
    for (const it of items) {
      let out = "", last = 0;
      for (const q of it.parts) { out += it.text.slice(last, q.start) + Math.round(q.value * k).toLocaleString("pt-BR"); last = q.end; }
      it.node.nodeValue = out + it.text.slice(last);
    }
  };
  paint(0);
  const t0 = performance.now() + delay;
  let raf = 0;
  const tick = (now: number) => {
    const k = Math.min(1, Math.max(0, (now - t0) / ms));
    paint(1 - Math.pow(1 - k, 3));
    if (k < 1) raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(raf); paint(1); };
}

/** Texto que encolhe sozinho para caber na área do template (a fonte é larga), entra com um "pop" e conta os números. */
function Slot({ r, W, H, fs, tone = "dark", align = "center", tip, label, wrap = false, children }: { r: Rect; W: number; H: number; fs: number; tone?: "dark" | "light"; align?: "center" | "left"; tip?: string; /** nome da estatística na lista do botão "?" */ label?: string; /** quebra em linhas em vez de encolher o texto (rótulos longos) */ wrap?: boolean; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  const [auto, setAuto] = useState<{ key: string; tip: string }>();
  const ctx = useContext(SlideCtx);
  const [idx] = useState(() => ctx.n++);
  const delay = 280 + idx * 110;
  const fit = useCallback(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    i.style.transform = "none";
    // wrap: quebra só entre palavras; palavra comprida demais encolhe (scrollWidth) em vez de partir no meio.
    const s = wrap ? Math.min(1, o.clientHeight / i.offsetHeight, o.clientWidth / Math.max(i.scrollWidth, 1)) : Math.min(1, o.clientWidth / i.offsetWidth, o.clientHeight / i.offsetHeight);
    i.style.transform = `scale(${s})`;
  }, []);
  useLayoutEffect(() => {
    fit();
    document.fonts?.ready.then(fit);
    const ro = new ResizeObserver(fit);
    if (outer.current) ro.observe(outer.current);
    return () => ro.disconnect();
  }, [fit, children]);
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const txt = (el.firstElementChild ?? el).textContent ?? "", key = tipKey(txt);
    if (key) setAuto({ key, tip: TIPS[key] });
    // Trava a largura do texto final: contando de 0 o texto fica mais estreito e a escala calculada deixaria de servir.
    el.style.minWidth = `${el.offsetWidth}px`;
    const stop = countUp(el, delay + 150, 1100);
    const t = setTimeout(() => { el.style.minWidth = ""; fit(); }, delay + 150 + 1200);
    return () => { clearTimeout(t); stop(); el.style.minWidth = ""; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style: CSSProperties = {
    left: `${(r[0] / W) * 100}%`, top: `${(r[1] / H) * 100}%`, width: `${(r[2] / W) * 100}%`, height: `${(r[3] / H) * 100}%`,
    fontSize: `${(fs / W) * 100}cqw`, justifyContent: align === "center" ? "center" : "flex-start",
    color: tone === "dark" ? "#1b2750" : "#fff", animationDelay: `${delay}ms`,
    textShadow: tone === "light" ? "0 .08em 0 rgba(10,20,60,.75), 0 0 .2em rgba(10,20,60,.6)" : "none",
  };
  return (
    <div ref={outer} title={tip ?? auto?.tip} data-help={tip ?? auto?.tip} data-help-label={label ?? auto?.key} className="rt-pop absolute flex items-center font-pixel leading-tight" style={style}>
      <div ref={inner} className={wrap ? "block w-full" : "inline-block whitespace-nowrap"} style={{ textAlign: align, transformOrigin: align === "center" ? "center" : "left center", ...(wrap ? { overflowWrap: "normal" as const, wordBreak: "normal" as const } : {}) }}>{children}</div>
    </div>
  );
}

/** Brilhos que piscam (todos os slides) e, nos slides de comemoração, confete caindo. */
const CONFETTI = ["#FFCB05", "#ef4444", "#3b82f6", "#ffffff", "#22c55e"];
function Fx({ confetti }: { confetti?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {Array.from({ length: 14 }, (_, k) => (
        <span key={k} className="rt-spark" style={{ left: `${(k * 37 + 11) % 97}%`, top: `${(k * 53 + 7) % 88}%`, animationDelay: `${(k % 7) * 0.45}s`, fontSize: `${1.4 + (k % 3) * 0.7}cqw` }}>✦</span>
      ))}
      {confetti && Array.from({ length: 46 }, (_, k) => (
        <i key={k} className="rt-conf" style={{ left: `${(k * 23 + 5) % 100}%`, background: CONFETTI[k % 5], animationDelay: `${(k % 12) * 0.2}s`, animationDuration: `${2.8 + (k % 5) * 0.5}s` }} />
      ))}
    </div>
  );
}

const Lbl = ({ children }: { children: ReactNode }) => <div style={{ fontSize: ".58em", opacity: 0.78, marginBottom: ".35em" }}>{children}</div>;
const Big = ({ children }: { children: ReactNode }) => <div style={{ fontSize: "1.25em" }}>{children}</div>;

/** Arte oficial (alta resolução) para espécies base; formas customizadas caem no sprite pixelado. */
function SpriteBox({ r, W, H, m }: { r: Rect; W: number; H: number; m: RetroMascot }) {
  const [fallback, setFallback] = useState(false);
  if (!m) return null;
  const art = m.pokemonId <= 1025 && !fallback;
  const src = art ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${m.pokemonId}.png` : getStaticSpriteUrl(m.pokemonId); // sprite estático (as megas animadas em 3D ficavam estranhas)
  return (
    <div className="rt-sprite absolute flex items-center justify-center p-[3%]" style={{ left: `${(r[0] / W) * 100}%`, top: `${(r[1] / H) * 100}%`, width: `${(r[2] / W) * 100}%`, height: `${(r[3] / H) * 100}%` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={m.name} onError={() => setFallback(true)} className="rt-bob h-full w-full object-contain" style={{ imageRendering: art ? "auto" : getMascotImageRendering(m.pokemonId), filter: "drop-shadow(0 .6cqw .5cqw rgba(10,20,60,.35))" }} />
    </div>
  );
}

/** Placa de título (creme com borda dourada, como as dos outros slides) para textos que a arte não prevê. */
function Plaque({ r, W, H, children }: { r: Rect; W: number; H: number; children: ReactNode }) {
  const cut = "polygon(6% 0,94% 0,100% 28%,100% 72%,94% 100%,6% 100%,0 72%,0 28%)";
  const box = (inset: string): CSSProperties => ({ position: "absolute", inset, clipPath: cut });
  return (
    <>
      <div className="rt-pop absolute" style={{ left: `${(r[0] / W) * 100}%`, top: `${(r[1] / H) * 100}%`, width: `${(r[2] / W) * 100}%`, height: `${(r[3] / H) * 100}%`, filter: "drop-shadow(0 .4cqw .4cqw rgba(10,20,60,.35))" }} aria-hidden>
        <div style={{ ...box("0"), background: "#1e3a8a" }} />
        <div style={{ ...box("3%"), background: "#f2b705" }} />
        <div style={{ ...box("9%"), background: "#fff4d6" }} />
      </div>
      <Slot W={W} H={H} r={[r[0] + r[2] * 0.1, r[1] + r[3] * 0.12, r[2] * 0.8, r[3] * 0.76]} fs={9.5}>{children}</Slot>
    </>
  );
}

type Tpl = { tpl: string; W: number; H: number; show?: (d: Retrospectiva) => boolean; render: (d: Retrospectiva, c: { W: number; H: number }) => ReactNode; /** tela própria (sem imagem de fundo do template) */ custom?: boolean };
const hasTcg = (d: Retrospectiva) => d.tournament.participated;
const CELEBRATE = new Set(["tpl-28", "tpl-31", "tpl-03"]); // confete nos slides de comemoração
const rivalText = (r: RetroRival, one: string, many: string) => (r ? plural(r.count, one, many) : "—");
const mName = (m: RetroMascot) => m?.name ?? "—";
const pos = (r: RetroRank | null) => (r ? `#${r.position}` : "—");

/** Foto redonda centrada em (cx, cy), com aro dourado, para caber nas telas dos templates. */
function Circle({ cx, cy, d, W, H, url }: { cx: number; cy: number; d: number; W: number; H: number; url: string | null }) {
  return (
    <div className="rt-avatar absolute flex items-center justify-center overflow-hidden rounded-full bg-white" style={{ left: `${((cx - d / 2) / W) * 100}%`, top: `${((cy - d / 2) / H) * 100}%`, width: `${(d / W) * 100}%`, height: `${(d / H) * 100}%`, border: `${(d / W) * 100 * 0.045}cqw solid #FFCB05`, boxSizing: "border-box" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <span style={{ fontSize: `${(d / W) * 100 * 0.5}cqw` }}>🎒</span>}
    </div>
  );
}

function totals(d: Retrospectiva) {
  const wins = d.weekly.wins + d.rush.wins + d.tournament.wins;
  const losses = d.weekly.losses + d.rush.losses + d.tournament.losses;
  const draws = d.weekly.draws + d.rush.draws + d.tournament.draws;
  return { wins, losses, draws, battles: wins + losses + draws };
}

// ── Slides: cada um usa um dos templates enviados; as áreas de texto foram medidas na própria imagem. ──
function buildSlides(): Tpl[] {
  const leagueSlide = (key: "weekly" | "rush", title: string): Tpl => ({
    tpl: "tpl-27", W: 2000, H: 667, show: (d) => d[key].leagues > 0,
    render: (d, { W, H }) => {
      const l = d[key];
      const cards: [string, string, number][] = [["TÍTULOS", n(l.titles), 490], ["PÓDIOS (TOP 3)", n(l.podiums), 869], ["MELHOR COLOC.", l.bestRank ? `${l.bestRank}º` : "—", 1248]];
      const foot: [string, string, number][] = [["VITÓRIAS", n(l.wins), 470], ["DERROTAS", n(l.losses), 850], ["EMPATES", n(l.draws), 1230]];
      return (
        <>
          <Slot W={W} H={H} r={[620, 116, 760, 48]} fs={26}>{title} · {plural(l.leagues, "LIGA DISPUTADA", "LIGAS DISPUTADAS")}</Slot>
          {cards.map(([t, v, x]) => <Slot key={t} W={W} H={H} r={[x + 10, 250, 246, 215]} fs={30}>{card(t, v)}</Slot>)}
          {foot.map(([t, v, x]) => <Slot key={t} W={W} H={H} r={[x + 14, 556, 272, 62]} fs={24}><Lbl>{t}</Lbl><div style={{ fontSize: "1.3em" }}>{v}</div></Slot>)}
        </>
      );
    },
  });
  const card = (l: string, v: string) => <><Lbl>{l}</Lbl><div style={{ fontSize: "1.7em" }}>{v}</div></>;
  return [
    { tpl: "tpl-01", W: 1672, H: 941, render: (d, { W, H }) => (
      <>
        <Slot W={W} H={H} r={[130, 218, 970, 175]} fs={40}>
          <Lbl>RETROSPECTIVA {d.year}</Lbl>
          <Big>{clip(d.player.name, 24)}</Big>
          <div style={{ fontSize: ".42em", marginTop: ".7em", opacity: 0.85 }}>{plural(d.player.memberDays, "dia", "dias")} de aventura na Liga</div>
        </Slot>
        <Circle W={W} H={H} cx={1402} cy={457} d={235} url={d.player.avatarUrl} />
      </>
    ) },
    { tpl: "tpl-19", W: 1672, H: 941, render: (d, { W, H }) => (
      <>
        <SpriteBox W={W} H={H} r={[135, 330, 305, 280]} m={d.mascots.first} />
        <Slot W={W} H={H} r={[600, 290, 700, 270]} fs={46}>
          <Lbl>SEU ANO DE MASCOTES</Lbl>
          <Big>{plural(d.mascots.acquired, "mascote novo", "mascotes novos")}</Big>
          <div style={{ fontSize: ".42em", marginTop: ".8em" }}>{plural(d.mascots.hatched, "ovo chocado", "ovos chocados")}</div>
        </Slot>
        <Slot W={W} H={H} r={[640, 590, 590, 56]} fs={28}>{d.mascots.first ? `PRIMEIRO: ${d.mascots.first.name.toUpperCase()}` : "NENHUM NASCIMENTO"}</Slot>
        <Slot W={W} H={H} r={[690, 700, 480, 52]} fs={26}>{plural(d.mascots.recycled, "reciclado", "reciclados")}</Slot>
      </>
    ) },
    { tpl: "tpl-05", W: 1672, H: 941, render: (d, { W, H }) => {
      const m = d.mascots.strongest;
      return (
        <>
          <SpriteBox W={W} H={H} r={[625, 245, 350, 340]} m={m} />
          {([["MAIS FORTE", mName(m)], ["NÍVEL", m ? String(m.level) : "—"], ["VITÓRIAS", m ? n(m.wins) : "—"]] as const).map(([l, v], i) => (
            <div key={l}>
              <Slot W={W} H={H} r={[1050, 255 + i * 121, 185, 55]} fs={22}>{l}</Slot>
              <Slot W={W} H={H} r={[1262, 255 + i * 121, 265, 55]} fs={28} tip={i === 0 && m?.power ? `Mascote com a maior soma de atributos da sua conta: ${n(m.power)} pontos (Força + Agilidade + Carisma + Instinto + Vitalidade). Em empate, vale o nível.` : tipFor(l)} label={l}>{i === 0 ? <NameLines name={v} per={11} max={2} /> : v.toUpperCase()}</Slot>
            </div>
          ))}
        </>
      );
    } },
    { tpl: "tpl-15", W: 836, H: 470, render: (d, { W, H }) => (
      <>
        <SpriteBox W={W} H={H} r={[92, 140, 194, 128]} m={d.mascots.dexLatest} />
        <Slot W={W} H={H} r={[335, 226, 440, 72]} fs={17}>
          <Lbl>POKÉDEX</Lbl>
          <div>{d.mascots.dexNew > 0 ? `+${plural(d.mascots.dexNew, "espécie nova", "espécies novas")}` : "NENHUMA ESPÉCIE NOVA"}</div>
          <div style={{ fontSize: ".6em", marginTop: ".5em" }}>{d.mascots.dexLatest ? `ÚLTIMA: ${d.mascots.dexLatest.name.toUpperCase()} · ` : ""}{n(d.mascots.dexTotal)} NO TOTAL</div>
        </Slot>
      </>
    ) },
    { tpl: "tpl-16", W: 836, H: 470, render: (d, { W, H }) => (
      <Rows W={W} H={H} vx={[513, 492, 478, 465]} vy={[92, 170, 249, 329]} vh={54} vw={[227, 240, 244, 246]} lx={165} fs={15} rows={[
        ["NASCERAM", n(d.mascots.acquired)], ["OVOS", n(d.mascots.hatched)], ["RECICLADOS", n(d.mascots.recycled)], ["EXPEDIÇÕES", n(d.mascots.expeditions)],
      ]} />
    ) },
    { tpl: "tpl-17", W: 836, H: 470, render: (d, { W, H }) => (
      <>
        <Circle W={W} H={H} cx={176} cy={203} d={150} url={d.player.avatarUrl} />
        <Rows W={W} H={H} vx={[506, 496, 493]} vy={[121, 195, 270]} vh={50} vw={[224, 224, 218]} lx={170} fs={12} rows={[
          ["PROTEÍNAS", n(d.mascots.proteins)], ["PENAS DE RESET", n(d.mascots.feathers)], ["BÔNUS EM BATALHA", n(d.mascots.buffs)],
        ]} />
        <Plaque W={W} H={H} r={[298, 18, 222, 48]}>SEU TREINO EM {d.year}</Plaque>
      </>
    ) },
    { tpl: "tpl-18", W: 836, H: 470, render: (d, { W, H }) => {
      const m = d.mascots.champion;
      return (
        <>
          <SpriteBox W={W} H={H} r={[183, 140, 200, 185]} m={m} />
          <Slot W={W} H={H} r={[222, 71, 126, 31]} fs={10}><div style={{ fontSize: ".6em", marginBottom: ".3em" }}>MASCOTE MAIS VITORIOSO</div><div>{m ? clip(m.name, 16) : ""}</div></Slot>
          <Rows W={W} H={H} vx={[592, 592, 592]} vy={[156, 221, 286]} vh={45} vw={[183, 185, 183]} lx={140} fs={13} rows={[
            ["VITÓRIAS", m ? n(m.wins) : "—"], ["DERROTAS", m ? n(m.losses) : "—"], ["NÍVEL", m ? String(m.level) : "—"],
          ]} />
        </>
      );
    } },
    { tpl: "tpl-07", W: 887, H: 443, render: (d, { W, H }) => {
      const k = d.mascotRanks, m = k.mascot;
      const rk = (x: number | null) => (x ? `#${n(x)}` : "—");
      const say = (where: string, pos: number | null) => (m && pos ? `${m.name} (seu mascote mais forte) está em ${rk(pos)} no ranking de ${where}, entre ${n(k.total)} mascotes do site. Quanto menor o número, melhor: #1 é o melhor do site.` : "Seu mascote não aparece neste ranking.");
      const cells: [string, number | null, Rect, string][] = [
        ["POSIÇÃO EM NÍVEL", k.level, [564, 265, 117, 62], say("nível", k.level)],
        ["POSIÇÃO EM VITÓRIAS", k.wins, [729, 265, 118, 62], say("vitórias em batalha", k.wins)],
        ["POSIÇÃO EM STATUS", k.power, [564, 349, 117, 66], say("status totais (soma dos 5 atributos)", k.power)],
        [k.stat ? `POSIÇÃO EM ${k.stat.label}` : "POSIÇÃO EM ATRIBUTO", k.stat?.rank ?? null, [729, 349, 118, 66], say(k.stat ? `${k.stat.label.toLowerCase()} (o atributo em que ele vai melhor)` : "atributo", k.stat?.rank ?? null)],
      ];
      return (
        <>
          <Slot W={W} H={H} r={[158, 40, 420, 60]} fs={22} tip={m ? `Todas as posições desta tela são do ${m.name}, o seu mascote com a maior soma de atributos. Cada número mostra onde ele está nos rankings de mascotes do site.` : undefined} label="RANKING DE MASCOTES">
            <Lbl>RANKING DO SEU MASCOTE</Lbl>
            <div style={{ fontSize: ".6em" }}>{m ? `${clip(m.name, 18)} · O MAIS FORTE` : "SEM MASCOTES NO RANKING"}</div>
          </Slot>
          {cells.map(([l, v, r, t]) => (
            <Slot key={l} W={W} H={H} r={r} fs={15} tip={t} label={l}><Lbl>{l}</Lbl><div style={{ fontSize: "1.3em" }}>{rk(v)}</div>{v ? <div style={{ fontSize: ".5em", marginTop: ".3em", opacity: 0.75 }}>DE {n(k.total)}</div> : null}</Slot>
          ))}
        </>
      );
    } },
    { tpl: "tpl-02", W: 1672, H: 941, render: (d, { W, H }) => (
      <>
        <Slot W={W} H={H} r={[450, 118, 780, 120]} fs={46}>
          <Lbl>NO BAZAR VOCÊ FEZ</Lbl>
          <Big>{plural(d.bazaar.purchases, "compra", "compras")}</Big>
          <div style={{ fontSize: ".4em", marginTop: ".6em" }}>E {plural(d.bazaar.sales, "venda", "vendas")}</div>
        </Slot>
        {([
          ["GASTOU NO BAZAR", `${n(d.bazaar.spent)} ZC`],
          ["ARRECADOU NO BAZAR", `${n(d.bazaar.earned)} ZC`],
          ["PARCEIRO", d.bazaar.partner ? `${clip(d.bazaar.partner.name, 14)} (${d.bazaar.partner.count}x)` : "—"],
        ] as const).map(([l, v], i) => (
          <div key={l}>
            <Slot W={W} H={H} r={[345, 397 + i * 162, 300, 70]} fs={30} tone="light">{l}</Slot>
            <Slot W={W} H={H} r={[810, 397 + i * 162, 480, 70]} fs={32} tip={tipFor(l)} label={l}>{v.toUpperCase()}</Slot>
          </div>
        ))}
      </>
    ) },
    { tpl: "tpl-29", W: 1672, H: 941, render: (d, { W, H }) => (
      <>
        <Slot W={W} H={H} r={[470, 142, 730, 76]} fs={36}><Lbl>PRESENTES E CÓDIGOS</Lbl><Big>{clip(d.player.name, 24)}</Big></Slot>
        <Slot W={W} H={H} r={[170, 425, 560, 190]} fs={32}>
          <Lbl>VOCÊ COLETOU</Lbl>
          <Big>{plural(d.fun.giftsReceived, "presente", "presentes")}</Big>
          <div style={{ fontSize: ".42em", marginTop: ".8em" }}>SEUS MASCOTES DERAM {plural(d.fun.mascotGifts, "PRESENTE", "PRESENTES")} A OUTROS JOGADORES</div>
          <div style={{ fontSize: ".42em", marginTop: ".3em" }}>E VOCÊ ENVIOU {plural(d.stickers.sent, "FIGURINHA", "FIGURINHAS")}</div>
        </Slot>
        {([
          ["PRESENTES COLETADOS", n(d.fun.giftsReceived)], ["PRESENTES DOS MASCOTES", n(d.fun.mascotGifts)],
          ["FIGURINHAS ENVIADAS", n(d.stickers.sent)], ["CÓDIGOS RESGATADOS", n(d.fun.codes)],
        ] as const).map(([l, v], i) => (
          <div key={l}>
            <Slot W={W} H={H} r={[868, 398 + i * 113, 305, 50]} fs={19}>{l}</Slot>
            <Slot W={W} H={H} r={[1262, 398 + i * 113, 262, 50]} fs={26} tip={tipFor(l)} label={l}>{v}</Slot>
          </div>
        ))}
      </>
    ) },
    // Diário (4 páginas)
    { tpl: "tpl-11", W: 836, H: 470, render: (d, { W, H }) => (
      <Journal W={W} H={H} y={[196, 264, 334]} h={44} title="DINHEIRO" sub={`Começou o ano com ${n(d.money.zcStart)} ZC`} rows={[
        ["GANHOU", `${n(d.money.zcEarned)} ZC`], ["GASTOU", `${n(d.money.zcSpent)} ZC`], ["SALDO", `${n(d.money.zcBalance)} ZC`],
      ]} />
    ) },
    { tpl: "tpl-12", W: 836, H: 470, render: (d, { W, H }) => (
      <Journal W={W} H={H} y={[180, 234, 289, 346]} h={38} title="SORTE E COMPRAS" sub="Apostas, bazar e loja" rows={[
        ["ZIKABET ACERTOS", `${d.fun.betsWon}/${d.fun.bets}`], ["LUCRO NAS APOSTAS", `${d.fun.betProfit > 0 ? "+" : ""}${n(d.fun.betProfit)} ZC`],
        ["COMPRAS NA LOJA", n(d.fun.shopPurchases)], ["MAIOR NEGÓCIO NO BAZAR", `${n(d.bazaar.biggest)} ZC`],
      ]} />
    ) },
    { tpl: "tpl-12", W: 836, H: 470, show: (d) => d.ligaCash.orders > 0 || d.ligaCash.spent > 0 || d.ligaCash.giftOrders > 0, render: (d, { W, H }) => (
      <Journal W={W} H={H} y={[180, 234, 289, 346]} h={38} title="LIGACASH" sub={plural(d.ligaCash.orders, "compra no ano", "compras no ano")} rows={[
        ["LC COMPRADO", n(d.ligaCash.bought)], ["BÔNUS DE COMPRA", n(d.ligaCash.bonus)],
        ["LC GASTO", n(d.ligaCash.spent)], ["LC EM PRESENTES", n(d.ligaCash.giftLc)],
      ]} />
    ) },
    { tpl: "tpl-13", W: 836, H: 470, show: hasTcg, render: (d, { W, H }) => (
      <Journal W={W} H={H} y={[197, 265, 335]} h={44} title="RANKING TCG" sub={d.tournament.name ?? "Torneio de cartas"} rows={[
        ["POSIÇÃO", d.tournament.best ? `${pos(d.tournament.best)} de ${d.tournament.best.total}` : "—"],
        ["PONTOS", d.tournament.best ? n(Math.round(d.tournament.best.points)) : "—"], ["PARTIDAS", n(d.tournament.played)],
      ]} />
    ) },
    { tpl: "tpl-14", W: 836, H: 470, render: (d, { W, H }) => (
      <Journal W={W} H={H} y={[181, 236, 291, 347]} h={38} title="AVENTURAS" sub="Expedições e raids" rows={[
        ["EXPEDIÇÕES", n(d.mascots.expeditions)], ["RAID JOHTO", plural(d.adventures.raidAttempts, "luta", "lutas")],
        ["DANO NA RAID", n(d.adventures.raidDamage)], ["CÓDIGOS TCG", `${n(d.fun.tcgCodes)} recebidos`],
      ]} />
    ) },
    { tpl: "tpl-12", W: 836, H: 470, show: (d) => d.stickers.packs > 0 || d.stickers.unique > 0, render: (d, { W, H }) => {
      const k = d.stickers;
      return (
        <Journal W={W} H={H} y={[180, 234, 289, 346]} h={38} title="FIGURINHAS" sub={`Álbum de ${d.year}`} rows={[
          ["PACOTES ABERTOS", n(k.packs)],
          ["ÁLBUM", `${n(k.unique)}/${n(k.total)}`, `Você tem ${n(k.unique)} figurinhas diferentes de ${n(k.total)} (${n(k.newInYear)} novas em ${d.year}) e ${n(k.copies)} cópias no total.`],
          ["REPETIDAS", n(k.converted), `${n(k.converted)} repetidas foram convertidas em ZikaCoins (+${n(k.convertedZc)} ZC).`],
          ["ENVIADAS", n(k.sent)],
        ]} />
      );
    } },
    { tpl: "tpl-04", W: 1672, H: 941, render: (d, { W, H }) => {
      const a = d.arena, r = a.recent;
      const since = r.since ? new Date(r.since).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }) : null;
      const cells: [string, number, number, number][] = [
        ["BATALHAS PVE", a.pve, 0, 0], ["BATALHAS PVP", a.pvpAttacks + a.pvpDefenses, 0, 1],
        ["ATAQUES PVP", a.pvpAttacks, 1, 0], ["DEFESAS PVP", a.pvpDefenses, 1, 1],
      ];
      return (
        <>
          <Slot W={W} H={H} r={[380, 98, 880, 115]} fs={44}>
            <Lbl>ARENA · TOTAIS DE {d.year}</Lbl>
            <div style={{ fontSize: ".42em" }}>RESULTADOS{since ? ` DESDE ${since}` : ""}: PVE {n(r.pveWins)}V {n(r.pveLosses)}D · PVP {n(r.pvpWins)}V {n(r.pvpLosses)}D</div>
          </Slot>
          {cells.map(([l, v, col, row]) => (
            <div key={l}>
              <Slot W={W} H={H} r={[col ? 955 : 105, 632 + row * 164, 410, 60]} fs={26}>{l}</Slot>
              <Slot W={W} H={H} r={[col ? 1412 : 566, 622 + row * 163, 195, 48]} fs={30} tip={tipFor(l)} label={l}>{n(v)}</Slot>
            </div>
          ))}
        </>
      );
    } },
    leagueSlide("weekly", "LIGA SEMANAL"),
    leagueSlide("rush", "LIGA RUSH"),
    { tpl: "tpl-30", W: 1672, H: 941, show: hasTcg, render: (d, { W, H }) => {
      const t = d.tournament;
      const cells: [string, string, Rect][] = [
        ["PARTIDAS", n(t.played), [250, 315, 430, 113]], ["VITÓRIAS", n(t.wins), [1005, 315, 450, 112]],
        ["DERROTAS", n(t.losses), [180, 478, 480, 100]], ["EMPATES", n(t.draws), [1020, 478, 480, 100]],
        ["POSIÇÃO FINAL", t.best ? `${pos(t.best)} DE ${t.best.total}` : "—", [160, 628, 530, 106]], ["PONTOS", t.best ? n(Math.round(t.best.points)) : "—", [990, 628, 460, 106]],
      ];
      return (
        <>
          <Slot W={W} H={H} r={[390, 104, 900, 120]} fs={44}><Lbl>TORNEIO DE CARTAS</Lbl><div style={{ fontSize: ".5em" }}>{(t.name ?? "").toUpperCase()}</div></Slot>
          {cells.map(([l, v, r]) => <Slot key={l} W={W} H={H} r={r} fs={30}><Lbl>{l}</Lbl><div style={{ fontSize: "1.3em" }}>{v}</div></Slot>)}
        </>
      );
    } },
    { tpl: "tpl-10", W: 887, H: 443, show: hasTcg, render: (d, { W, H }) => {
      const t = d.tournament;
      const se = t.seasons[0] ?? null;
      const of = (r: RetroRank | null) => (r ? `#${n(r.position)} DE ${n(r.total)}` : "—");
      const cells: [string, string, Rect][] = [
        ["RANKING GERAL", of(t.global), [581, 124, 123, 64]], ["PONTOS GERAIS", t.global ? n(Math.round(t.global.points)) : "—", [738, 124, 123, 64]],
        ["TEMPORADA", of(se), [581, 209, 123, 64]], ["PONTOS TEMPORADA", se ? n(Math.round(se.points)) : "—", [738, 209, 123, 64]],
        ["PARTIDAS TCG", n(t.played), [581, 296, 123, 64]], ["3ª EDIÇÃO", of(t.best), [738, 296, 123, 64]],
      ];
      return (
        <>
          <Slot W={W} H={H} r={[110, 28, 610, 54]} fs={22}><Lbl>RANKING DE TEMPORADA</Lbl><div style={{ fontSize: ".6em" }}>{se ? se.name.toUpperCase() : "SEM RANKING NO ANO"}</div></Slot>
          {cells.map(([l, v, r]) => (
            <Slot key={l} W={W} H={H} r={r} fs={14}><Lbl>{l}</Lbl><div style={{ fontSize: "1.05em" }}>{v}</div></Slot>
          ))}
          <Slot W={W} H={H} r={[290, 382, 225, 34]} fs={10}>{(t.name ?? "TORNEIO DE CARTAS").toUpperCase()}</Slot>
        </>
      );
    } },
    { tpl: "tpl-03", W: 1672, H: 941, render: (d, { W, H }) => {
      const a = d.achievements, t = d.tournament;
      const cells: [string, string, Rect][] = [
        ["CONQUISTAS", n(a.unlocked), [215, 395, 415, 140]], ["MEDALHAS", n(a.badges), [1040, 395, 415, 140]],
        t.best ? ["POSIÇÃO NA 3ª EDIÇÃO", `${pos(t.best)} DE ${t.best.total}`, [215, 618, 415, 140]] : ["PONTOS EM CONQUISTAS", n(a.points), [215, 618, 415, 140]],
        ["TÍTULOS DE LIGA", n(d.weekly.titles + d.rush.titles), [1040, 618, 415, 140]],
      ];
      return (
        <>
          <Slot W={W} H={H} r={[450, 115, 760, 112]} fs={44}><Lbl>SALA DE TROFÉUS</Lbl><Big>{clip(d.player.name, 24)}</Big><div style={{ fontSize: ".4em", marginTop: ".6em" }}>{a.highlight ? `CONQUISTA EM DESTAQUE: ${a.highlight.toUpperCase()}` : `${plural(a.points, "ponto", "pontos")} EM CONQUISTAS`}</div></Slot>
          {cells.map(([l, v, r]) => (
            <Slot key={l} W={W} H={H} r={r} fs={30}><Lbl>{l}</Lbl><div>{v.toUpperCase()}</div></Slot>
          ))}
        </>
      );
    } },
    { tpl: "tpl-08", W: 887, H: 443, render: (d, { W, H }) => {
      const r = d.rivals;
      return (
        <>
          <Slot W={W} H={H} r={[120, 18, 620, 54]} fs={24}><Lbl>RIVAIS DE {d.year}</Lbl><div style={{ fontSize: ".6em" }}>QUEM MARCOU SEU ANO</div></Slot>
          <Circle W={W} H={H} cx={283} cy={321} d={64} url={r.victim?.avatarUrl ?? null} />
          <Slot W={W} H={H} r={[322, 284, 148, 72]} fs={14}><div style={{ fontSize: ".46em", opacity: 0.78, marginBottom: ".3em" }}>VOCÊ VENCEU MAIS</div><NameLines name={r.victim?.name ?? "—"} per={12} /><div style={{ fontSize: ".65em", marginTop: ".4em" }}>{rivalText(r.victim, "vez", "vezes")}</div></Slot>
          <Circle W={W} H={H} cx={640} cy={321} d={64} url={r.nemesis?.avatarUrl ?? null} />
          <Slot W={W} H={H} r={[679, 284, 176, 72]} fs={14}><div style={{ fontSize: ".46em", opacity: 0.78, marginBottom: ".3em" }}>PERDEU MAIS PARA</div><NameLines name={r.nemesis?.name ?? "—"} per={14} /><div style={{ fontSize: ".65em", marginTop: ".4em" }}>{rivalText(r.nemesis, "vez", "vezes")}</div></Slot>
          <Slot W={W} H={H} r={[505, 298, 71, 50]} fs={18}>VS</Slot>
          <Slot W={W} H={H} r={[266, 387, 153, 31]} fs={9}>{plural(r.totalWins, "VITÓRIA", "VITÓRIAS")}</Slot>
          <Slot W={W} H={H} r={[457, 387, 165, 31]} fs={9}>{plural(r.totalLosses, "DERROTA", "DERROTAS")}</Slot>
          <Slot W={W} H={H} r={[659, 387, 163, 31]} fs={9}>SALDO {r.totalWins - r.totalLosses >= 0 ? "+" : ""}{n(r.totalWins - r.totalLosses)}</Slot>
        </>
      );
    } },
    { tpl: "tpl-31", W: 1672, H: 941, render: (d, { W, H }) => {
      const t = totals(d);
      return (
        <>
          <Slot W={W} H={H} r={[290, 310, 1090, 210]} fs={52}>
            <Lbl>SEU ANO EM NÚMEROS</Lbl>
            <Big>{plural(t.wins, "VITÓRIA", "VITÓRIAS")}</Big>
            <div style={{ fontSize: ".4em", marginTop: ".8em" }}>EM {n(t.battles)} PARTIDAS NAS LIGAS E NO TORNEIO DE CARTAS</div>
          </Slot>
          <Slot W={W} H={H} r={[540, 594, 590, 70]} fs={26}>{plural(t.losses, "DERROTA", "DERROTAS")} · {plural(t.draws, "EMPATE", "EMPATES")}</Slot>
        </>
      );
    } },
    { tpl: "tpl-28", W: 1672, H: 941, render: (d, { W, H }) => (
      <>
        <Slot W={W} H={H} r={[340, 108, 990, 92]} fs={52}>{clip(d.player.name, 24)}</Slot>
        <Circle W={W} H={H} cx={547} cy={405} d={250} url={d.player.avatarUrl} />
        <SpriteBox W={W} H={H} r={[985, 281, 270, 247]} m={d.mascots.champion ?? d.mascots.strongest} />
        <Slot W={W} H={H} r={[230, 640, 1180, 210]} fs={42}>
          <Lbl>OBRIGADO POR {d.year}</Lbl>
          <Big>NOS VEMOS EM {d.year + 1}!</Big>
          <div style={{ fontSize: ".42em", marginTop: ".9em" }}>{plural(d.player.memberDays, "dia", "dias")} DE AVENTURA NA LIGA ZIKACHU</div>
        </Slot>
      </>
    ) },
    // Última tela: card de resumo para salvar/compartilhar (componente próprio, sem template de fundo).
    { tpl: "summary", W: 1672, H: 941, custom: true, render: () => null },
  ];
}

/** Linhas rótulo (azul, à esquerda) + valor (claro, à direita) das telas de Pokédex/rota. */
function Rows({ W, H, vx, vy, vh, vw, lx, fs, rows }: { W: number; H: number; vx: number[]; vy: number[]; vh: number; vw: number[]; lx: number; fs: number; rows: [string, string, string?][] }) {
  return (
    <>
      {rows.map(([l, v, t], i) => (
        <div key={l}>
          <Slot W={W} H={H} r={[vx[i] - lx + 22, vy[i] + 4, lx - 46, vh - 8]} fs={fs} tone="light" wrap tip={t ?? tipFor(l)} label={l}>{l}</Slot>
          <Slot W={W} H={H} r={[vx[i] + 12, vy[i] + 4, vw[i] - 24, vh - 8]} fs={fs + 2} tip={t ?? tipFor(l)} label={l}>{v.toUpperCase()}</Slot>
        </div>
      ))}
    </>
  );
}

/** Página do diário: título no cabeçalho + barras rótulo/valor. */
function Journal({ W, H, y, h, title, sub, rows }: { W: number; H: number; y: number[]; h: number; title: string; sub: string; rows: [string, string, string?][] }) {
  return (
    <>
      <Slot W={W} H={H} r={[498, 68, 270, 62]} fs={17}><div>{title}</div><div style={{ fontSize: ".5em", marginTop: ".6em", opacity: 0.8 }}>{sub.toUpperCase()}</div></Slot>
      {rows.map(([l, v, t], i) => (
        <div key={l}>
          <Slot W={W} H={H} r={[516, y[i] + 3, 124, h - 6]} fs={9} align="left" wrap tip={t ?? tipFor(l)} label={l}>{l}</Slot>
          <Slot W={W} H={H} r={[656, y[i] + 3, 104, h - 6]} fs={9} tip={t ?? tipFor(l)} label={l}>{v.toUpperCase()}</Slot>
        </div>
      ))}
    </>
  );
}

export function RetrospectivaViewer({ data, onClose }: { data: Retrospectiva; onClose: () => void }) {
  // Páginas sem dado (ex.: TCG para quem não jogou a 3ª edição) ficam de fora.
  const slides = useMemo(() => buildSlides().filter((t) => !t.show || t.show(data)), [data]);
  const [i, setI] = useState(0);
  const [volume, setVolume] = useState(0.1);
  const audio = useRef<HTMLAudioElement>(null);
  const touchX = useRef<number | null>(null);
  const dir = useRef(1);
  const stage = useRef<HTMLDivElement>(null);
  const [help, setHelp] = useState<[string, string][]>([]);
  const [helpHover, setHelpHover] = useState(false);
  const [helpPinned, setHelpPinned] = useState(false);
  const [hint, setHint] = useState(true); // aviso sobre o "?" e sobre parar o mouse nas estatísticas
  const s = slides[i];

  const go = useCallback((d: number) => { dir.current = d; setI((v) => Math.min(slides.length - 1, Math.max(0, v + d))); }, [slides.length]);

  useEffect(() => { [0, 1, 2].forEach((k) => { const t = slides[i + k]; if (t && !t.custom) new Image().src = asset(t.tpl); }); }, [slides, i]); // pré-carrega os próximos para a troca não piscar
  useEffect(() => { const a = audio.current; if (a) a.volume = volume; }, [volume]);
  // Botão "?": junta as explicações das estatísticas que estão na tela agora (cada Slot publica data-help / data-help-label).
  // O aviso aparece na primeira tela que tem estatísticas e some sozinho (ou ao tocar/passar o mouse no "?").
  useEffect(() => {
    if (!hint || help.length === 0) return;
    const t = setTimeout(() => setHint(false), 14000);
    return () => clearTimeout(t);
  }, [hint, help.length]);
  useEffect(() => {
    setHelp([]); setHelpPinned(false); setHelpHover(false);
    const t = setTimeout(() => {
      const map = new Map<string, string>();
      stage.current?.querySelectorAll<HTMLElement>("[data-help]").forEach((el) => {
        const l = el.dataset.helpLabel, h = el.dataset.help;
        if (l && h && !map.has(l)) map.set(l, h);
      });
      setHelp([...map]);
    }, 500);
    return () => clearTimeout(t);
  }, [i]);
  useEffect(() => {
    const a = audio.current;
    a?.play().catch(() => { /* autoplay bloqueado: o primeiro toque na tela inicia a música */ });
    return () => a?.pause();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); else if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);


  if (typeof document === "undefined") return null; // SSR: o portal só existe no navegador
  return createPortal(
    <div
      className="fixed inset-0 z-[10001] flex flex-col items-center justify-center gap-3 bg-[#050b1c]/95 px-3"
      onPointerDown={() => { const a = audio.current; if (a?.paused && a.volume > 0) a.play().catch(() => {}); }}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (touchX.current === null) return; const dx = e.changedTouches[0].clientX - touchX.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touchX.current = null; }}
    >
      <audio ref={audio} src={MUSIC} loop preload="auto" />
      <button type="button" onClick={onClose} className="absolute right-3 top-3 z-10 rounded-full border border-white/20 bg-black/50 px-3 py-1 text-sm text-white hover:bg-black/70">✕ Fechar</button>

      {hint && help.length > 0 && !s.custom && (
        <div role="note" className="absolute left-1/2 top-3 z-20 flex w-[min(94vw,560px)] -translate-x-1/2 items-start gap-2 rounded-xl border border-[#FFCB05]/50 bg-[#0b1230]/95 px-3 py-2 text-xs leading-snug text-slate-100 shadow-xl">
          <span aria-hidden className="text-base">💡</span>
          <p className="flex-1">Toque no <b className="rounded-full bg-[#1e3a8a] px-1.5 text-white">?</b> no canto da tela para ver o que significa cada número. No computador, você também pode <b>parar o mouse em cima de qualquer estatística</b> para ler mais detalhes.</p>
          <button type="button" onClick={() => setHint(false)} aria-label="Fechar aviso" className="shrink-0 rounded px-1 text-slate-300 hover:text-white">✕</button>
        </div>
      )}

      {s.custom ? (
        <div className="flex w-full justify-center overflow-y-auto" style={{ maxHeight: "calc(100dvh - 130px)" }}>
          <SharePanel data={data} />
        </div>
      ) : (
      <div className="flex w-full items-center justify-center" style={{ height: "min(calc(100dvh - 130px), calc((100vw - 24px) * 0.5625))" }}>
      <div ref={stage} key={i} className={`relative overflow-hidden rounded-xl shadow-2xl ${dir.current > 0 ? "rt-in-next" : "rt-in-prev"}`} style={{ aspectRatio: `${s.W} / ${s.H}`, width: `min(calc(100vw - 24px), calc((100dvh - 130px) * ${s.W / s.H}))`, containerType: "inline-size" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={asset(s.tpl)} alt="" className="rt-ken absolute inset-0 h-full w-full select-none" draggable={false} />
        <Fx confetti={CELEBRATE.has(s.tpl)} />
        <SlideCtx.Provider value={{ n: 0 }}>{s.render(data, { W: s.W, H: s.H })}</SlideCtx.Provider>
        {help.length > 0 && (
          <div className="absolute left-[1.5%] top-[2%] z-30" onMouseEnter={() => { setHelpHover(true); setHint(false); }} onMouseLeave={() => setHelpHover(false)}>
            <button type="button" aria-label="O que significam os números desta tela?" aria-expanded={helpPinned || helpHover} onClick={() => { setHelpPinned((v) => !v); setHint(false); }}
              className={`flex items-center justify-center rounded-full border-2 border-white/80 bg-[#1e3a8a]/90 font-pixel text-white shadow-lg transition hover:scale-110 hover:bg-[#2748b8] ${hint ? "animate-pulse ring-4 ring-[#FFCB05]/70" : ""}`}
              style={{ width: "clamp(26px, 3.4cqw, 42px)", height: "clamp(26px, 3.4cqw, 42px)", fontSize: "clamp(12px, 1.8cqw, 22px)" }}>?</button>
            {(helpPinned || helpHover) && (
              <div className="mt-2 max-h-[62cqw] w-[min(88cqw,360px)] overflow-y-auto rounded-xl border border-white/20 bg-[#08102c]/95 p-3 text-left font-sans text-xs leading-snug text-slate-100 shadow-2xl backdrop-blur">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#FFCB05]">O que significa cada número?</p>
                <ul className="space-y-2">
                  {help.map(([l, h]) => <li key={l}><b className="text-white">{l}</b><br /><span className="text-slate-300">{h}</span></li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
      </div>
      )}

      <div className="flex w-full max-w-3xl items-center justify-between gap-3 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <button type="button" onClick={() => go(-1)} disabled={i === 0} aria-label="Anterior" className="h-11 shrink-0 disabled:opacity-30"><img src={asset("arrow-left")} alt="" className="h-full" /></button>
        <div className="flex flex-1 flex-col items-center gap-2">
          <div className="font-pixel text-[10px] text-slate-300">{i + 1} / {slides.length}</div>
          <div className="h-1.5 w-40 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[#FFCB05] transition-all duration-500" style={{ width: `${((i + 1) / slides.length) * 100}%` }} /></div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <button type="button" onClick={() => setVolume((v) => (v > 0 ? 0 : 0.1))} aria-label="Silenciar">{volume === 0 ? "🔇" : volume < 0.5 ? "🔉" : "🔊"}</button>
            <input type="range" min={0} max={100} value={Math.round(volume * 100)} onChange={(e) => setVolume(Number(e.target.value) / 100)} className="w-40 accent-[#FFCB05]" aria-label="Volume da música" />
            <span className="w-9 font-pixel text-[10px]">{Math.round(volume * 100)}%</span>
          </label>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <button type="button" onClick={() => go(1)} disabled={i === slides.length - 1} aria-label="Próximo" className="h-11 shrink-0 disabled:opacity-30"><img src={asset("arrow-right")} alt="" className="h-full" /></button>
      </div>
      <style>{`
.rt-in-next{animation:rtInN .55s cubic-bezier(.2,.8,.2,1) both}
.rt-in-prev{animation:rtInP .55s cubic-bezier(.2,.8,.2,1) both}
@keyframes rtInN{from{opacity:0;transform:translateX(6%) scale(.96)}to{opacity:1;transform:none}}
@keyframes rtInP{from{opacity:0;transform:translateX(-6%) scale(.96)}to{opacity:1;transform:none}}
.rt-ken{animation:rtKen 18s ease-out both}
@keyframes rtKen{from{transform:scale(1.08)}to{transform:scale(1)}}
.rt-pop{animation:rtPop .6s cubic-bezier(.2,.9,.25,1.25) both}
@keyframes rtPop{from{opacity:0;transform:translateY(.9em) scale(.88)}to{opacity:1;transform:none}}
.rt-sprite{animation:rtSprite .85s cubic-bezier(.2,1.2,.3,1) .25s both}
@keyframes rtSprite{from{opacity:0;transform:scale(.35) rotate(-10deg)}to{opacity:1;transform:none}}
.rt-bob{animation:rtBob 3.2s ease-in-out 1.1s infinite alternate}
@keyframes rtBob{from{transform:translateY(0)}to{transform:translateY(-4%)}}
.rt-avatar{animation:rtSprite .85s cubic-bezier(.2,1.2,.3,1) .2s both,rtGlow 2.6s ease-in-out 1.1s infinite}
@keyframes rtGlow{0%,100%{box-shadow:0 0 0 0 rgba(255,203,5,0)}50%{box-shadow:0 0 2.2cqw .5cqw rgba(255,203,5,.6)}}
.rt-spark{position:absolute;color:#fff6b0;opacity:0;text-shadow:0 0 .8cqw #ffd84a;animation:rtTw 3.4s ease-in-out infinite}
@keyframes rtTw{0%,100%{opacity:0;transform:scale(.3) rotate(0)}50%{opacity:.9;transform:scale(1) rotate(45deg)}}
.rt-conf{position:absolute;top:-6%;width:1cqw;height:1.7cqw;opacity:0;border-radius:.2cqw;animation:rtFall linear infinite}
@keyframes rtFall{0%{top:-6%;opacity:0;transform:rotate(0)}8%{opacity:1}100%{top:104%;opacity:1;transform:rotate(540deg) translateX(3cqw)}}
@media (prefers-reduced-motion:reduce){.rt-in-next,.rt-in-prev,.rt-ken,.rt-pop,.rt-sprite,.rt-bob,.rt-avatar,.rt-spark,.rt-conf{animation:none!important}.rt-spark,.rt-conf{display:none}}
`}</style>
    </div>,
    document.body,
  );
}
