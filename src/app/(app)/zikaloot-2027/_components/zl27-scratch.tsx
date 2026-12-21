"use client";

import { useEffect, useRef, useState } from "react";
import { DECOY_ICONS } from "@/lib/zikaloot-2027-config";

export type ScratchItems = Record<string, { label: string; icon: string; image: string | null; rewards: string[] }>;

const symbol = (id: string, items: ScratchItems) =>
  items[id] ?? { label: id.startsWith("decoy:") ? id.slice(6) : "?", icon: DECOY_ICONS[id] ?? "❔", image: null, rewards: [] };

/** Imagem original do item; cai no símbolo se não houver ou falhar. */
export function ItemArt({ image, icon, size }: { image: string | null; icon: string; size: number }) {
  const [broken, setBroken] = useState(false);
  if (!image || broken) return <span style={{ fontSize: size * 0.7, lineHeight: 1 }}>{icon}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={image} alt="" width={size} height={size} draggable={false} onError={() => setBroken(true)} className="object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,.5)]" style={{ width: size, height: size }} />;
}

/** Uma célula: camada dourada em canvas que se apaga ao arrastar. */
function Cell({ icon, image, label, revealed, onReveal, highlight }: { icon: string; image: string | null; label: string; revealed: boolean; onReveal: () => void; highlight: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  useEffect(() => {
    const c = ref.current;
    if (!c || revealed) return;
    const ctx = c.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, c.width, c.height);
    g.addColorStop(0, "#fde68a"); g.addColorStop(0.5, "#d97706"); g.addColorStop(1, "#fbbf24");
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "rgba(69,26,3,.55)";
    ctx.font = "bold 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("✦ RASPE ✦", c.width / 2, c.height / 2 + 8);
  }, [revealed]);

  const scratch = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || revealed) return;
    const c = ref.current!;
    const rect = c.getBoundingClientRect();
    const ctx = c.getContext("2d")!;
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(((e.clientX - rect.left) / rect.width) * c.width, ((e.clientY - rect.top) / rect.height) * c.height, 22, 0, Math.PI * 2);
    ctx.fill();
  };

  const check = () => {
    drawing.current = false;
    const c = ref.current;
    if (!c || revealed) return;
    const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let clear = 0;
    for (let i = 3; i < data.length; i += 16) if (data[i] === 0) clear++;
    if (clear / (data.length / 16) > 0.45) onReveal();
  };

  return (
    <div className={`zl27-scratch-cell relative aspect-square overflow-hidden rounded-2xl ${highlight ? "zl27-scratch-win" : ""}`}>
      <div className="flex h-full flex-col items-center justify-center">
        <ItemArt image={image} icon={icon} size={52} />
        <span className="mt-1 line-clamp-2 px-1 text-center text-[11px] font-semibold leading-tight text-indigo-100">{label}</span>
      </div>
      {!revealed && (
        <canvas
          ref={ref}
          width={160}
          height={160}
          aria-label="Raspar célula"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onReveal()}
          onPointerDown={(e) => { drawing.current = true; (e.target as Element).setPointerCapture(e.pointerId); scratch(e); }}
          onPointerMove={scratch}
          onPointerUp={check}
          onPointerCancel={check}
          className="absolute inset-0 h-full w-full cursor-pointer touch-none"
        />
      )}
    </div>
  );
}

export function ScratchCard({ cells, winId, items, storageKey, title }: { cells: string[]; winId: string | null; items: ScratchItems; storageKey: string; title: string }) {
  const [revealed, setRevealed] = useState<boolean[]>(() => cells.map(() => false));
  useEffect(() => {
    if (localStorage.getItem(storageKey) === "1") setRevealed(cells.map(() => true));
  }, [storageKey, cells]);

  const all = revealed.every(Boolean);
  useEffect(() => { if (all) localStorage.setItem(storageKey, "1"); }, [all, storageKey]);

  const win = winId ? symbol(winId, items) : null;
  return (
    <div className="zl27-scratch-card rounded-3xl p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-black tracking-wide text-amber-200">🎫 {title}</h3>
        {!all && <button className="zl27-btn-ghost !py-1 text-xs" onClick={() => setRevealed(cells.map(() => true))}>Raspar tudo</button>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {cells.map((id, i) => {
          const s = symbol(id, items);
          return (
            <Cell
              key={i}
              icon={s.icon}
              image={s.image}
              label={s.label}
              revealed={revealed[i]}
              highlight={all && id === winId}
              onReveal={() => setRevealed((r) => r.map((v, j) => (j === i ? true : v)))}
            />
          );
        })}
      </div>
      <p className="mt-3 min-h-[1.5rem] text-center text-sm">
        {!all ? "Encontre 3 símbolos iguais para ganhar o item!" : win ? (
          <span className="zl27-fade inline-block font-bold text-emerald-300">🎉 3x {win.label}! {win.rewards.join(" + ")} na sua Caixa de Presentes.</span>
        ) : (
          <span className="zl27-fade inline-block text-indigo-200">Não foi dessa vez. Cada sorteio traz uma raspadinha nova!</span>
        )}
      </p>
    </div>
  );
}
