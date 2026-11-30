"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { getSpriteUrl } from "@/lib/mascot-data";
import { getMascotImageRendering } from "@/lib/sprite-preferences";
import type { RetroMascot, RetroRival, Retrospectiva } from "@/lib/retrospectiva";

const BASE = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/assets/retrospectiva`;
const asset = (name: string) => `${BASE}/${name}.webp`;
const MUSIC = "/audio/retrospectiva.mp3";
const n = (x: number) => x.toLocaleString("pt-BR");
const plural = (x: number, one: string, many: string) => `${n(x)} ${x === 1 ? one : many}`;

type Rect = [number, number, number, number]; // x, y, largura, altura em pixels do template

/** Texto que encolhe sozinho para caber na área do template (a fonte é larga). */
function Slot({ r, W, H, fs, tone = "dark", align = "center", children }: { r: Rect; W: number; H: number; fs: number; tone?: "dark" | "light"; align?: "center" | "left"; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  const fit = useCallback(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    i.style.transform = "none";
    const s = Math.min(1, o.clientWidth / i.offsetWidth, o.clientHeight / i.offsetHeight);
    i.style.transform = `scale(${s})`;
  }, []);
  useLayoutEffect(() => {
    fit();
    document.fonts?.ready.then(fit);
    const ro = new ResizeObserver(fit);
    if (outer.current) ro.observe(outer.current);
    return () => ro.disconnect();
  }, [fit, children]);
  const style: CSSProperties = {
    left: `${(r[0] / W) * 100}%`, top: `${(r[1] / H) * 100}%`, width: `${(r[2] / W) * 100}%`, height: `${(r[3] / H) * 100}%`,
    fontSize: `${(fs / W) * 100}cqw`, justifyContent: align === "center" ? "center" : "flex-start",
    color: tone === "dark" ? "#1b2750" : "#fff",
    textShadow: tone === "light" ? "0 .08em 0 rgba(10,20,60,.75), 0 0 .2em rgba(10,20,60,.6)" : "none",
  };
  return (
    <div ref={outer} className="absolute flex items-center font-pixel leading-tight" style={style}>
      <div ref={inner} className="inline-block whitespace-nowrap" style={{ textAlign: align, transformOrigin: align === "center" ? "center" : "left center" }}>{children}</div>
    </div>
  );
}

const Lbl = ({ children }: { children: ReactNode }) => <div style={{ fontSize: ".58em", opacity: 0.78, marginBottom: ".35em" }}>{children}</div>;
const Big = ({ children }: { children: ReactNode }) => <div style={{ fontSize: "1.25em" }}>{children}</div>;

function SpriteBox({ r, W, H, m }: { r: Rect; W: number; H: number; m: RetroMascot }) {
  if (!m) return null;
  return (
    <div className="absolute flex items-center justify-center" style={{ left: `${(r[0] / W) * 100}%`, top: `${(r[1] / H) * 100}%`, width: `${(r[2] / W) * 100}%`, height: `${(r[3] / H) * 100}%` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={getSpriteUrl(m.pokemonId, true)} alt={m.name} className="max-h-full max-w-full object-contain" style={{ imageRendering: getMascotImageRendering(m.pokemonId), minHeight: "70%" }} />
    </div>
  );
}

type Tpl = { tpl: string; W: number; H: number; arrows?: [Rect, Rect]; render: (d: Retrospectiva, c: { W: number; H: number }) => ReactNode };
const JOURNAL_ARROWS: [Rect, Rect] = [[8, 205, 55, 60], [775, 205, 55, 60]];
const DEX_ARROWS: [Rect, Rect] = [[5, 412, 60, 55], [772, 412, 60, 55]];
const rivalText = (r: RetroRival, one: string, many: string) => (r ? plural(r.count, one, many) : "—");
const mName = (m: RetroMascot) => m?.name ?? "—";

// ── Slides: cada um usa um dos templates enviados; as áreas de texto foram medidas na própria imagem. ──
function buildSlides(): Tpl[] {
  const intro = (closing: boolean): Tpl => ({
    tpl: "tpl-01", W: 1672, H: 941,
    render: (d, { W, H }) => (
      <>
        <Slot W={W} H={H} r={[130, 218, 970, 175]} fs={40}>
          <Lbl>{closing ? `OBRIGADO POR 2026` : `RETROSPECTIVA ${d.year}`}</Lbl>
          <Big>{d.player.name.toUpperCase()}</Big>
          <div style={{ fontSize: ".42em", marginTop: ".7em", opacity: 0.85 }}>{closing ? "NOS VEMOS EM 2027!" : `${plural(d.player.memberDays, "dia", "dias")} de aventura na Liga`}</div>
        </Slot>
        <div className="absolute flex items-center justify-center overflow-hidden" style={{ left: `${(1250 / W) * 100}%`, top: `${(325 / H) * 100}%`, width: `${(305 / W) * 100}%`, height: `${(262 / H) * 100}%` }}>
          {d.player.avatarUrl
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={d.player.avatarUrl} alt="" className="h-full w-full object-cover" />
            : <span className="text-[8cqw]">🎒</span>}
        </div>
      </>
    ),
  });
  return [
    intro(false),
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
          {([["MASCOTE", mName(m)], ["NÍVEL", m ? String(m.level) : "—"], ["VITÓRIAS", m ? n(m.wins) : "—"]] as const).map(([l, v], i) => (
            <div key={l}>
              <Slot W={W} H={H} r={[1050, 255 + i * 121, 185, 55]} fs={22}>{l}</Slot>
              <Slot W={W} H={H} r={[1262, 255 + i * 121, 265, 55]} fs={28}>{v.toUpperCase()}</Slot>
            </div>
          ))}
        </>
      );
    } },
    { tpl: "tpl-15", W: 836, H: 470, arrows: DEX_ARROWS, render: (d, { W, H }) => (
      <>
        <SpriteBox W={W} H={H} r={[92, 140, 194, 128]} m={d.mascots.dexLatest} />
        <Slot W={W} H={H} r={[335, 226, 440, 72]} fs={17}>
          <Lbl>POKÉDEX</Lbl>
          <div>{d.mascots.dexNew > 0 ? `+${plural(d.mascots.dexNew, "espécie nova", "espécies novas")}` : "NENHUMA ESPÉCIE NOVA"}</div>
          <div style={{ fontSize: ".6em", marginTop: ".5em" }}>{n(d.mascots.dexTotal)} NO TOTAL</div>
        </Slot>
      </>
    ) },
    { tpl: "tpl-16", W: 836, H: 470, arrows: DEX_ARROWS, render: (d, { W, H }) => (
      <Rows W={W} H={H} vx={[513, 492, 478, 465]} vy={[92, 170, 249, 329]} vh={54} vw={[227, 240, 244, 246]} lx={165} fs={15} rows={[
        ["NASCERAM", n(d.mascots.acquired)], ["OVOS", n(d.mascots.hatched)], ["RECICLADOS", n(d.mascots.recycled)], ["EXPEDIÇÕES", n(d.mascots.expeditions)],
      ]} />
    ) },
    { tpl: "tpl-17", W: 836, H: 470, arrows: DEX_ARROWS, render: (d, { W, H }) => (
      <>
        <SpriteBox W={W} H={H} r={[78, 112, 196, 176]} m={d.mascots.strongest} />
        <Rows W={W} H={H} vx={[506, 496, 493]} vy={[121, 195, 270]} vh={50} vw={[224, 224, 218]} lx={170} fs={14} rows={[
          ["PROTEÍNAS", n(d.mascots.proteins)], ["PENAS", n(d.mascots.feathers)], ["BUFFS", n(d.mascots.buffs)],
        ]} />
      </>
    ) },
    { tpl: "tpl-18", W: 836, H: 470, arrows: DEX_ARROWS, render: (d, { W, H }) => {
      const m = d.mascots.champion;
      return (
        <>
          <SpriteBox W={W} H={H} r={[183, 140, 200, 185]} m={m} />
          <Slot W={W} H={H} r={[215, 92, 170, 30]} fs={14}>{m ? m.name.toUpperCase() : ""}</Slot>
          <Rows W={W} H={H} vx={[592, 592, 592]} vy={[156, 221, 286]} vh={45} vw={[183, 185, 183]} lx={140} fs={13} rows={[
            ["VITÓRIAS", m ? n(m.wins) : "—"], ["DERROTAS", m ? n(m.losses) : "—"], ["NÍVEL", m ? String(m.level) : "—"],
          ]} />
        </>
      );
    } },
    { tpl: "tpl-02", W: 1672, H: 941, render: (d, { W, H }) => (
      <>
        <Slot W={W} H={H} r={[450, 118, 780, 120]} fs={46}>
          <Lbl>NO BAZAR</Lbl>
          <Big>{plural(d.bazaar.purchases + d.bazaar.sales, "negócio", "negócios")}</Big>
        </Slot>
        {([
          ["COMPRAS", `${n(d.bazaar.purchases)} · ${n(d.bazaar.spent)} ZC`],
          ["VENDAS", `${n(d.bazaar.sales)} · ${n(d.bazaar.earned)} ZC`],
          ["PARCEIRO", d.bazaar.partner ? `${d.bazaar.partner.name} (${d.bazaar.partner.count}x)` : "—"],
        ] as const).map(([l, v], i) => (
          <div key={l}>
            <Slot W={W} H={H} r={[345, 397 + i * 162, 300, 70]} fs={30} tone="light">{l}</Slot>
            <Slot W={W} H={H} r={[810, 397 + i * 162, 480, 70]} fs={32}>{v.toUpperCase()}</Slot>
          </div>
        ))}
      </>
    ) },
    // Diário (4 páginas)
    { tpl: "tpl-11", W: 836, H: 470, arrows: JOURNAL_ARROWS, render: (d, { W, H }) => (
      <Journal W={W} H={H} y={[196, 264, 334]} h={44} title="DINHEIRO" sub="Moedas do ano" rows={[
        ["GANHOU", `${n(d.money.zcEarned)} ZC`], ["GASTOU", `${n(d.money.zcSpent)} ZC`], ["SALDO", `${n(d.money.zcBalance)} ZC`],
      ]} />
    ) },
    { tpl: "tpl-12", W: 836, H: 470, arrows: JOURNAL_ARROWS, render: (d, { W, H }) => (
      <Journal W={W} H={H} y={[180, 234, 289, 346]} h={38} title="DIVERSÃO" sub="Sorte e presentes" rows={[
        ["GACHA", plural(d.fun.gachaPulls, "puxada", "puxadas")], ["APOSTAS", `${d.fun.betsWon}/${d.fun.bets} ganhas`],
        ["CONCHAS", `${d.fun.shellWins}/${d.fun.shellGames} vitórias`], ["PRESENTES", n(d.fun.gifts)],
      ]} />
    ) },
    { tpl: "tpl-13", W: 836, H: 470, arrows: JOURNAL_ARROWS, render: (d, { W, H }) => (
      <Journal W={W} H={H} y={[197, 265, 335]} h={44} title="RANKING" sub="Torneio de cartas" rows={[
        ["MELHOR", d.tournament.bestPosition ? `#${d.tournament.bestPosition}` : "—"],
        ["ATUAL", d.tournament.lastPosition ? `#${d.tournament.lastPosition}` : "—"],
        ["PONTOS", d.tournament.points !== null ? n(Math.round(d.tournament.points)) : "—"],
      ]} />
    ) },
    { tpl: "tpl-14", W: 836, H: 470, arrows: JOURNAL_ARROWS, render: (d, { W, H }) => (
      <Journal W={W} H={H} y={[181, 236, 291, 347]} h={38} title="AVENTURAS" sub="Expedições e raids" rows={[
        ["EXPEDIÇÕES", n(d.mascots.expeditions)], ["RAID JOHTO", plural(d.adventures.raidAttempts, "luta", "lutas")],
        ["DANO RAID", n(d.adventures.raidDamage)], ["CÓDIGOS", n(d.fun.codes)],
      ]} />
    ) },
    { tpl: "tpl-04", W: 1672, H: 941, render: (d, { W, H }) => {
      const cells: [string, number, number, number][] = [
        ["BATALHAS PVE", d.arena.pve, 0, 0], ["ATAQUES PVP", d.arena.pvpAttacks, 0, 1],
        ["DEFESAS PVP", d.arena.pvpDefenses, 1, 0], ["VITÓRIAS PVP", d.arena.pvpWins, 1, 1],
      ];
      return (
        <>
          <Slot W={W} H={H} r={[380, 98, 880, 115]} fs={44}>
            <Lbl>ARENA</Lbl>
            <div style={{ fontSize: ".5em" }}>CAUSOU {n(d.arena.damageDealt)} · SOFREU {n(d.arena.damageTaken)}</div>
          </Slot>
          {cells.map(([l, v, col, row]) => (
            <div key={l}>
              <Slot W={W} H={H} r={[col ? 955 : 105, 632 + row * 164, 410, 60]} fs={26} tone="light">{l}</Slot>
              <Slot W={W} H={H} r={[col ? 1412 : 566, 622 + row * 163, 195, 48]} fs={30}>{n(v)}</Slot>
            </div>
          ))}
        </>
      );
    } },
    { tpl: "tpl-07", W: 887, H: 443, render: (d, { W, H }) => {
      const cells: [string, string, Rect][] = [
        ["LIGAS", n(d.leagues.leagues), [547, 261, 149, 69]], ["VITÓRIAS", n(d.leagues.wins), [712, 261, 148, 70]],
        ["DERROTAS", n(d.leagues.losses), [547, 347, 149, 70]], ["EMPATES", n(d.leagues.draws), [712, 347, 148, 70]],
      ];
      return (
        <>
          <Slot W={W} H={H} r={[130, 36, 500, 66]} fs={22}>
            <Lbl>LIGAS DE MASCOTES</Lbl>
            <div style={{ fontSize: ".6em" }}>CAUSOU {n(d.leagues.damageDealt)} DE DANO</div>
          </Slot>
          {cells.map(([l, v, r]) => (
            <Slot key={l} W={W} H={H} r={[r[0] + 6, r[1] + 4, r[2] - 12, r[3] - 8]} fs={15}><Lbl>{l}</Lbl><div style={{ fontSize: "1.3em" }}>{v}</div></Slot>
          ))}
        </>
      );
    } },
    { tpl: "tpl-10", W: 887, H: 443, render: (d, { W, H }) => {
      const t = d.tournament;
      const cells: [string, string, Rect][] = [
        ["PARTIDAS", n(t.played), [572, 124, 138, 67]], ["VITÓRIAS", n(t.wins), [726, 124, 140, 67]],
        ["DERROTAS", n(t.losses), [573, 206, 137, 70]], ["EMPATES", n(t.draws), [727, 206, 138, 71]],
        ["MELHOR POS.", t.bestPosition ? `#${t.bestPosition}` : "—", [573, 294, 138, 76]], ["PONTOS", t.points !== null ? n(Math.round(t.points)) : "—", [727, 294, 138, 76]],
      ];
      return (
        <>
          <Slot W={W} H={H} r={[110, 28, 610, 54]} fs={22}><Lbl>TORNEIO DE CARTAS</Lbl><div style={{ fontSize: ".6em" }}>{t.played ? `${plural(t.played, "partida disputada", "partidas disputadas")}` : "SEM PARTIDAS CONFIRMADAS"}</div></Slot>
          {cells.map(([l, v, r]) => (
            <Slot key={l} W={W} H={H} r={[r[0] + 6, r[1] + 5, r[2] - 12, r[3] - 10]} fs={15}><Lbl>{l}</Lbl><div style={{ fontSize: "1.3em" }}>{v}</div></Slot>
          ))}
          <Slot W={W} H={H} r={[280, 379, 230, 34]} fs={10}>{t.lastPosition ? `POSIÇÃO ATUAL #${t.lastPosition}` : "SEM RANKING AINDA"}</Slot>
        </>
      );
    } },
    { tpl: "tpl-03", W: 1672, H: 941, render: (d, { W, H }) => {
      const a = d.achievements;
      const cells: [string, string, Rect][] = [
        ["CONQUISTAS", n(a.unlocked), [215, 395, 415, 140]], ["PONTOS", n(a.points), [1040, 395, 415, 140]],
        ["MEDALHAS", n(a.badges), [215, 618, 415, 140]], ["DESTAQUE", a.highlight ?? "—", [1040, 618, 415, 140]],
      ];
      return (
        <>
          <Slot W={W} H={H} r={[450, 115, 760, 112]} fs={46}><Lbl>SALA DE TROFÉUS</Lbl><Big>{d.player.name.toUpperCase()}</Big></Slot>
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
          <Slot W={W} H={H} r={[252, 284, 215, 72]} fs={14}><Lbl>VOCÊ VENCEU MAIS</Lbl><div>{(r.victim?.name ?? "—").toUpperCase()}</div><div style={{ fontSize: ".65em", marginTop: ".4em" }}>{rivalText(r.victim, "vez", "vezes")}</div></Slot>
          <Slot W={W} H={H} r={[622, 284, 230, 72]} fs={14}><Lbl>PERDEU MAIS PARA</Lbl><div>{(r.nemesis?.name ?? "—").toUpperCase()}</div><div style={{ fontSize: ".65em", marginTop: ".4em" }}>{rivalText(r.nemesis, "vez", "vezes")}</div></Slot>
          <Slot W={W} H={H} r={[505, 298, 71, 50]} fs={18}>VS</Slot>
          <Slot W={W} H={H} r={[266, 387, 153, 31]} fs={9}>{plural(r.totalWins, "VITÓRIA", "VITÓRIAS")}</Slot>
          <Slot W={W} H={H} r={[457, 387, 165, 31]} fs={9}>{plural(r.totalLosses, "DERROTA", "DERROTAS")}</Slot>
          <Slot W={W} H={H} r={[659, 387, 163, 31]} fs={9}>SALDO {r.totalWins - r.totalLosses >= 0 ? "+" : ""}{n(r.totalWins - r.totalLosses)}</Slot>
        </>
      );
    } },
    intro(true),
  ];
}

/** Linhas rótulo (azul, à esquerda) + valor (claro, à direita) das telas de Pokédex/rota. */
function Rows({ W, H, vx, vy, vh, vw, lx, fs, rows }: { W: number; H: number; vx: number[]; vy: number[]; vh: number; vw: number[]; lx: number; fs: number; rows: [string, string][] }) {
  return (
    <>
      {rows.map(([l, v], i) => (
        <div key={l}>
          <Slot W={W} H={H} r={[vx[i] - lx + 22, vy[i] + 4, lx - 46, vh - 8]} fs={fs} tone="light">{l}</Slot>
          <Slot W={W} H={H} r={[vx[i] + 12, vy[i] + 4, vw[i] - 24, vh - 8]} fs={fs + 2}>{v.toUpperCase()}</Slot>
        </div>
      ))}
    </>
  );
}

/** Página do diário: título no cabeçalho + barras rótulo/valor. */
function Journal({ W, H, y, h, title, sub, rows }: { W: number; H: number; y: number[]; h: number; title: string; sub: string; rows: [string, string][] }) {
  return (
    <>
      <Slot W={W} H={H} r={[498, 68, 270, 62]} fs={17}><div>{title}</div><div style={{ fontSize: ".5em", marginTop: ".6em", opacity: 0.8 }}>{sub.toUpperCase()}</div></Slot>
      {rows.map(([l, v], i) => (
        <div key={l}>
          <Slot W={W} H={H} r={[500, y[i] + 3, 140, h - 6]} fs={9} align="left">{l}</Slot>
          <Slot W={W} H={H} r={[652, y[i] + 3, 116, h - 6]} fs={9}>{v.toUpperCase()}</Slot>
        </div>
      ))}
    </>
  );
}

export function RetrospectivaViewer({ data, onClose }: { data: Retrospectiva; onClose: () => void }) {
  const slides = useRef(buildSlides()).current;
  const [i, setI] = useState(0);
  const [volume, setVolume] = useState(0.3);
  const audio = useRef<HTMLAudioElement>(null);
  const touchX = useRef<number | null>(null);
  const s = slides[i];

  const go = useCallback((d: number) => setI((v) => Math.min(slides.length - 1, Math.max(0, v + d))), [slides.length]);

  useEffect(() => { slides.forEach((t) => { new Image().src = asset(t.tpl); }); }, [slides]); // pré-carrega para a troca de slide não piscar
  useEffect(() => { const a = audio.current; if (a) a.volume = volume; }, [volume]);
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

  const hot = (r: Rect): CSSProperties => ({ left: `${(r[0] / s.W) * 100}%`, top: `${(r[1] / s.H) * 100}%`, width: `${(r[2] / s.W) * 100}%`, height: `${(r[3] / s.H) * 100}%` });

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-[#050b1c]/95 px-3"
      onPointerDown={() => { const a = audio.current; if (a?.paused && a.volume > 0) a.play().catch(() => {}); }}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (touchX.current === null) return; const dx = e.changedTouches[0].clientX - touchX.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touchX.current = null; }}
    >
      <audio ref={audio} src={MUSIC} loop preload="auto" />
      <button type="button" onClick={onClose} className="absolute right-3 top-3 z-10 rounded-full border border-white/20 bg-black/50 px-3 py-1 text-sm text-white hover:bg-black/70">✕ Fechar</button>

      <div key={i} className="rt-slide relative overflow-hidden rounded-xl shadow-2xl" style={{ aspectRatio: `${s.W} / ${s.H}`, width: `min(calc(100vw - 24px), calc((100dvh - 120px) * ${s.W / s.H}))`, containerType: "inline-size" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={asset(s.tpl)} alt="" className="absolute inset-0 h-full w-full select-none" draggable={false} />
        {s.render(data, { W: s.W, H: s.H })}
        {s.arrows && (
          <>
            <button type="button" aria-label="Anterior" onClick={() => go(-1)} className="absolute" style={hot(s.arrows[0])} />
            <button type="button" aria-label="Próximo" onClick={() => go(1)} className="absolute" style={hot(s.arrows[1])} />
          </>
        )}
      </div>

      <div className="flex w-full max-w-3xl items-center justify-between gap-3 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <button type="button" onClick={() => go(-1)} disabled={i === 0} aria-label="Anterior" className="h-11 shrink-0 disabled:opacity-30"><img src={asset("arrow-left")} alt="" className="h-full" /></button>
        <div className="flex flex-1 flex-col items-center gap-2">
          <div className="font-pixel text-[10px] text-slate-300">{i + 1} / {slides.length}</div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <button type="button" onClick={() => setVolume((v) => (v > 0 ? 0 : 0.3))} aria-label="Silenciar">{volume === 0 ? "🔇" : volume < 0.5 ? "🔉" : "🔊"}</button>
            <input type="range" min={0} max={100} value={Math.round(volume * 100)} onChange={(e) => setVolume(Number(e.target.value) / 100)} className="w-40 accent-[#FFCB05]" aria-label="Volume da música" />
            <span className="w-9 font-pixel text-[10px]">{Math.round(volume * 100)}%</span>
          </label>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <button type="button" onClick={() => go(1)} disabled={i === slides.length - 1} aria-label="Próximo" className="h-11 shrink-0 disabled:opacity-30"><img src={asset("arrow-right")} alt="" className="h-full" /></button>
      </div>
      <style>{`.rt-slide{animation:rtIn .35s ease both}@keyframes rtIn{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}
