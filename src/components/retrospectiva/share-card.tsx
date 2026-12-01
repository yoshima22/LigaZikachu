"use client";

// Card de resumo da retrospectiva: o jogador escolhe um modelo, vê a prévia e salva/compartilha a imagem (PNG 1672×941).
import { useEffect, useRef, useState } from "react";
import { getStaticSpriteUrl } from "@/lib/mascot-data";
import type { Retrospectiva } from "@/lib/retrospectiva";

const W = 1672, H = 941;
type R = [number, number, number, number]; // x, y, largura, altura (px do modelo)
const n = (x: number) => x.toLocaleString("pt-BR");

type Layout = {
  name: string; file: string;
  header: R; headerColor: string;
  avatar: R; mascot: R;
  cells: R[]; // caixas de estatística
  cellStyle: "box" | "pill";
  bottom: R; bottomLines: number; // painel inferior (texto)
};

// Áreas medidas nas próprias imagens (public/retrospectiva/card-N.webp).
const LAYOUTS: Layout[] = [
  {
    name: "Caderno", file: "/retrospectiva/card-1.webp",
    header: [855, 179, 599, 106], headerColor: "#ffffff",
    mascot: [195, 211, 530, 440], avatar: [177, 673, 147, 144],
    cells: [[853, 346, 302, 125], [1178, 345, 307, 126], [852, 508, 305, 126], [1181, 508, 313, 126], [852, 671, 307, 125], [1183, 671, 320, 125]], cellStyle: "box",
    bottom: [0, 0, 0, 0], bottomLines: 0,
  },
  {
    name: "Estádio", file: "/retrospectiva/card-2.webp",
    header: [343, 65, 984, 120], headerColor: "#1b2750",
    avatar: [403, 223, 188, 186], mascot: [1079, 223, 189, 186],
    cells: [[68, 456, 363, 154], [463, 456, 357, 154], [852, 456, 358, 154], [1241, 456, 364, 154]], cellStyle: "box",
    bottom: [90, 748, 1500, 140], bottomLines: 3,
  },
  {
    name: "Prancheta", file: "/retrospectiva/card-3.webp",
    header: [529, 128, 613, 80], headerColor: "#1b2750",
    avatar: [547, 242, 234, 222], mascot: [897, 242, 221, 223],
    cells: [[501, 503, 319, 59], [889, 503, 317, 59], [497, 585, 323, 59], [889, 585, 321, 59], [494, 666, 326, 60], [889, 666, 327, 60]], cellStyle: "pill",
    bottom: [470, 765, 710, 92], bottomLines: 2,
  },
];

function wins(d: Retrospectiva) { return d.weekly.wins + d.rush.wins + d.tournament.wins; }
function battles(d: Retrospectiva) { return wins(d) + d.weekly.losses + d.rush.losses + d.tournament.losses + d.weekly.draws + d.rush.draws + d.tournament.draws; }

/** Seis estatísticas e linhas do rodapé, com texto curto (cabem nas caixas dos modelos). */
function summary(d: Retrospectiva) {
  const a = d.arena;
  const cells: [string, string][] = [
    ["VITÓRIAS", n(wins(d))],
    ["MASCOTES NOVOS", n(d.mascots.acquired)],
    ["CONQUISTAS", n(d.achievements.unlocked)],
    ["TÍTULOS DE LIGA", n(d.weekly.titles + d.rush.titles)],
    d.tournament.best ? ["POSIÇÃO NA 3ª EDIÇÃO", `#${d.tournament.best.position}`] : ["BATALHAS NA ARENA", n(a.pve + a.pvpAttacks + a.pvpDefenses)],
    ["ESPÉCIES NOVAS", n(d.mascots.dexNew)],
  ];
  const m = d.mascots.strongest;
  const lines = [
    m ? `MAIS FORTE: ${m.name.toUpperCase()} · NV ${m.level}${m.power ? ` · ${n(m.power)} DE STATUS` : ""}` : "SEU ANO NA LIGA ZIKACHU",
    `${n(battles(d))} PARTIDAS · ${n(d.money.zcEarned)} ZC GANHOS`,
    `${n(d.player.memberDays)} DIAS DE AVENTURA NA LIGA`,
  ];
  return { cells, lines };
}

function loadImg(src: string, cors: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Menor tamanho de fonte (até `max`) em que o texto cabe na largura `w`. */
function fit(ctx: CanvasRenderingContext2D, text: string, w: number, max: number, min = 10) {
  let size = max;
  ctx.font = `${size}px ${FONT}`;
  while (size > min && ctx.measureText(text).width > w) { size -= 1; ctx.font = `${size}px ${FONT}`; }
  return size;
}
/** Quebra em até `maxLines` linhas por palavras; a última ganha "…" se sobrar texto. */
function wrap(ctx: CanvasRenderingContext2D, text: string, w: number, maxLines: number) {
  const words = text.split(/\s+/), lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const t = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(t).width <= w || !cur) cur = t; else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > w) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

let FONT = "monospace";

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawContain(ctx: CanvasRenderingContext2D, img: HTMLImageElement, [x, y, w, h]: R, pad = 0) {
  const s = Math.min((w - pad * 2) / img.width, (h - pad * 2) / img.height);
  const dw = img.width * s, dh = img.height * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

async function render(canvas: HTMLCanvasElement, d: Retrospectiva, layoutIndex: number) {
  const L = LAYOUTS[layoutIndex];
  // Fonte pixel do site (a mesma dos slides): lida do CSS para pegar o nome real gerado pelo Next.
  const probe = document.createElement("span");
  probe.className = "font-pixel"; probe.style.position = "absolute"; probe.style.opacity = "0"; probe.textContent = "A";
  document.body.appendChild(probe);
  FONT = getComputedStyle(probe).fontFamily || "monospace";
  probe.remove();
  try { await document.fonts.load(`20px ${FONT}`); } catch { /* sem a fonte, cai no monospace */ }

  const m = d.mascots.strongest;
  const art = m && m.pokemonId <= 1025 ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${m.pokemonId}.png` : null;
  const [bg, avatar, sprite0] = await Promise.all([
    loadImg(L.file, false),
    d.player.avatarUrl ? loadImg(d.player.avatarUrl, true) : Promise.resolve(null),
    art ? loadImg(art, true) : Promise.resolve(null),
  ]);
  const sprite = sprite0 ?? (m ? await loadImg(getStaticSpriteUrl(m.pokemonId), true) : null);

  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx || !bg) return false;
  ctx.drawImage(bg, 0, 0, W, H);
  ctx.textBaseline = "middle"; ctx.textAlign = "center";

  // Cabeçalho
  const [hx, hy, hw, hh] = L.header;
  const title = `${d.player.name.toUpperCase()} · ${d.year}`;
  const hs = fit(ctx, title, hw - 60, 44, 16);
  ctx.fillStyle = L.headerColor;
  if (L.headerColor === "#ffffff") { ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 6; }
  ctx.font = `${hs}px ${FONT}`;
  ctx.fillText(title, hx + hw / 2, hy + hh / 2 - (hh > 90 ? 14 : 0));
  if (hh > 90) { ctx.font = `20px ${FONT}`; ctx.fillText("RETROSPECTIVA LIGA ZIKACHU", hx + hw / 2, hy + hh / 2 + 30); }
  ctx.shadowBlur = 0;

  // Avatar e mascote
  const [ax, ay, aw, ah] = L.avatar;
  ctx.save(); roundRect(ctx, ax + 6, ay + 6, aw - 12, ah - 12, 22); ctx.clip();
  if (avatar) { const s = Math.max((aw - 12) / avatar.width, (ah - 12) / avatar.height); ctx.drawImage(avatar, ax + aw / 2 - (avatar.width * s) / 2, ay + ah / 2 - (avatar.height * s) / 2, avatar.width * s, avatar.height * s); }
  else { ctx.fillStyle = "#e8eefc"; ctx.fillRect(ax, ay, aw, ah); ctx.fillStyle = "#1b2750"; ctx.font = `${Math.round(ah * 0.5)}px ${FONT}`; ctx.fillText(d.player.name.charAt(0).toUpperCase(), ax + aw / 2, ay + ah / 2); }
  ctx.restore();
  if (sprite) drawContain(ctx, sprite, L.mascot, 10);

  // Estatísticas
  const { cells, lines } = summary(d);
  ctx.fillStyle = "#1b2750";
  L.cells.forEach(([x, y, w, h], i) => {
    const [label, value] = cells[i];
    if (L.cellStyle === "box") {
      const ls = fit(ctx, label, w - 70, 21, 11);
      ctx.font = `${ls}px ${FONT}`; ctx.fillStyle = "#3b4a7a"; ctx.fillText(label, x + w / 2, y + h * 0.3);
      const vs = fit(ctx, value, w - 60, 52, 18);
      ctx.font = `${vs}px ${FONT}`; ctx.fillStyle = "#1b2750"; ctx.fillText(value, x + w / 2, y + h * 0.66);
    } else {
      // Pílula: rótulo à esquerda e valor à direita, na mesma linha.
      ctx.textAlign = "left";
      const ls = fit(ctx, label, w * 0.58, 17, 9);
      ctx.font = `${ls}px ${FONT}`; ctx.fillStyle = "#3b4a7a"; ctx.fillText(label, x + 22, y + h / 2 + 1);
      ctx.textAlign = "right";
      const vs = fit(ctx, value, w * 0.34, 26, 12);
      ctx.font = `${vs}px ${FONT}`; ctx.fillStyle = "#1b2750"; ctx.fillText(value, x + w - 20, y + h / 2 + 1);
      ctx.textAlign = "center";
    }
  });

  // Rodapé
  if (L.bottomLines > 0) {
    const [bx, by, bw, bh] = L.bottom;
    const rows = lines.slice(0, L.bottomLines);
    const rowH = bh / rows.length;
    rows.forEach((t, i) => {
      const size = fit(ctx, t, bw, rows.length > 2 ? 30 : 26, 12);
      ctx.font = `${size}px ${FONT}`; ctx.fillStyle = i === 0 ? "#1b2750" : "#3b4a7a";
      const shown = wrap(ctx, t, bw, 1)[0];
      ctx.fillText(shown, bx + bw / 2, by + rowH * i + rowH / 2);
    });
  }
  return true;
}

export function SharePanel({ data }: { data: Retrospectiva }) {
  const [idx, setIdx] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const canvas = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let alive = true;
    setPreview(null); setFailed(false);
    const c = canvas.current ?? (canvas.current = document.createElement("canvas"));
    render(c, data, idx).then((ok) => { if (!alive) return; if (ok) setPreview(c.toDataURL("image/jpeg", 0.88)); else setFailed(true); }).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [data, idx]);

  const blob = () => new Promise<Blob | null>((resolve) => canvas.current?.toBlob((b) => resolve(b), "image/png") ?? resolve(null));
  const fileName = `retrospectiva-${data.year}-${data.player.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "jogador"}.png`;

  const save = async () => {
    setBusy(true); setMsg("");
    const b = await blob();
    setBusy(false);
    if (!b) return setMsg("Não foi possível gerar a imagem. Tente de novo.");
    const url = URL.createObjectURL(b);
    const a = document.createElement("a"); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setMsg("Imagem salva!");
  };
  const share = async () => {
    setBusy(true); setMsg("");
    const b = await blob();
    setBusy(false);
    if (!b) return setMsg("Não foi possível gerar a imagem. Tente de novo.");
    const file = new File([b], fileName, { type: "image/png" });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: `Minha retrospectiva ${data.year}`, text: `Minha retrospectiva ${data.year} na Liga Zikachu!` }); return; }
    } catch (e) { if ((e as Error)?.name === "AbortError") return; }
    await save(); // sem compartilhamento nativo (computador): baixa a imagem
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-3 overflow-y-auto px-1 py-2 text-white">
      <div className="text-center">
        <p className="font-pixel text-[10px] uppercase tracking-widest text-[#FFCB05]">Seu card de resumo</p>
        <p className="mt-1 text-xs text-slate-300">Escolha um modelo, salve a imagem e compartilhe com a galera.</p>
      </div>
      <div className="overflow-hidden rounded-xl border border-white/15 bg-black/40 shadow-2xl" style={{ aspectRatio: `${W} / ${H}`, width: "min(100%, calc((100dvh - 320px) * 1.7766))", minWidth: "min(100%, 280px)" }}>
        {preview
          ? // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Prévia do card de resumo" className="h-full w-full object-contain" />
          : <div className="flex h-full items-center justify-center text-sm text-slate-300">{failed ? "Não foi possível montar a prévia." : "Montando seu card…"}</div>}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {LAYOUTS.map((l, i) => (
          <button key={l.file} type="button" onClick={() => setIdx(i)} aria-pressed={idx === i}
            className={`overflow-hidden rounded-lg border-2 transition ${idx === i ? "border-[#FFCB05] shadow-[0_0_14px_rgba(255,203,5,.5)]" : "border-white/20 opacity-80 hover:opacity-100"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={l.file} alt={`Modelo ${l.name}`} className="h-14 w-24 object-cover" />
            <span className="block bg-black/60 py-0.5 text-center text-[10px] font-semibold">{l.name}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={share} disabled={busy || !preview} className="rounded-xl bg-[#FFCB05] px-5 py-2 text-sm font-extrabold text-[#1A1A2E] shadow hover:brightness-110 disabled:opacity-50">📤 Compartilhar</button>
        <button type="button" onClick={save} disabled={busy || !preview} className="rounded-xl border border-white/30 bg-white/10 px-5 py-2 text-sm font-bold hover:bg-white/20 disabled:opacity-50">💾 Salvar imagem</button>
      </div>
      {msg && <p className="text-xs text-emerald-300" role="status">{msg}</p>}
    </div>
  );
}
