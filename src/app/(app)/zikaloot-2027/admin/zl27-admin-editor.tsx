"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveZl27ConfigAction } from "../actions";
import { DEFAULT_ZL27_CONFIG, normalizeZl27Config, rewardDisplay, zl27ConfigSchema, type RewardCatalog, type Zl27Config, type Zl27Reward } from "@/lib/zikaloot-2027-config";
import { ItemArt } from "../_components/zl27-scratch";

type Catalog = RewardCatalog;
const DRAFT_KEY = "zl27-admin-draft";

const EGGS = ["COMMON", "RARE", "SPECIAL", "LAB", "EVENT", "CELESTIAL", "EGG_GEN1", "EGG_GEN2", "EGG_GEN3", "EGG_GEN4", "EGG_GEN5", "EGG_GEN6", "EGG_GEN7", "EGG_GEN8", "EGG_GEN9", "EGG_GEN6PLUS"] as const;
const KINDS: { kind: Zl27Reward["kind"]; label: string }[] = [
  { kind: "ZC", label: "🪙 ZikaCoins" },
  { kind: "LC", label: "💎 LigaCash" },
  { kind: "ITEM", label: "🛒 Item da loja (título, banner, moldura, buff, pedra…)" },
  { kind: "EGG", label: "🥚 Ovo" },
  { kind: "FOOD", label: "🍖 Comida / Doce" },
  { kind: "STICKER", label: "🃏 Figurinha" },
  { kind: "STICKER_PACK", label: "📦 Pacote de figurinhas" },
  { kind: "RANDOM_MEGA", label: "🔮 Pedra de mega aleatória" },
];

function label(r: Zl27Reward) {
  switch (r.kind) {
    case "ZC": return `🪙 ${r.amount} ZC`;
    case "LC": return `💎 ${r.amount} LC`;
    case "ITEM": return `🛒 ${r.name}${r.qty > 1 ? ` x${r.qty}` : ""}`;
    case "EGG": return `🥚 Ovo ${r.eggType}${r.qty > 1 ? ` x${r.qty}` : ""}`;
    case "FOOD": return `🍖 ${r.foodType} x${r.qty}`;
    case "STICKER": return `🃏 ${r.name}`;
    case "STICKER_PACK": return `📦 ${r.packName}`;
    case "RANDOM_MEGA": return `🔮 Pedra de mega aleatória${r.qty > 1 ? ` x${r.qty}` : ""}`;
  }
}

/** Campo numérico vazio/inválido vira 0 em vez de NaN. */
const num = (v: string) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);

const input = "rounded-lg border border-white/15 bg-black/30 px-2 py-1.5 text-sm text-white";

function RewardEditor({ rewards, onChange, catalog }: { rewards: Zl27Reward[]; onChange: (r: Zl27Reward[]) => void; catalog: Catalog }) {
  const [kind, setKind] = useState<Zl27Reward["kind"]>("ZC");
  const [amount, setAmount] = useState(100);
  const [qty, setQty] = useState(1);
  const [egg, setEgg] = useState<(typeof EGGS)[number]>("RARE");
  const [food, setFood] = useState<"FOOD" | "SWEET" | "RARE_SWEET">("FOOD");
  const [itemType, setItemType] = useState("ALL");
  const [itemQuery, setItemQuery] = useState("");
  const [itemId, setItemId] = useState("");
  const [card, setCard] = useState("");
  const [pack, setPack] = useState(catalog.packs[0]?.name ?? "");

  const types = useMemo(() => ["ALL", ...new Set(catalog.shopItems.map((i) => i.type))], [catalog.shopItems]);
  const filtered = catalog.shopItems.filter((i) => (itemType === "ALL" || i.type === itemType) && i.name.toLowerCase().includes(itemQuery.toLowerCase())).slice(0, 200);

  const add = () => {
    let r: Zl27Reward | null = null;
    if (kind === "ZC" || kind === "LC") r = { kind, amount };
    else if (kind === "EGG") r = { kind, eggType: egg, qty };
    else if (kind === "FOOD") r = { kind, foodType: food, qty };
    else if (kind === "STICKER_PACK" && pack) r = { kind, packName: pack };
    else if (kind === "RANDOM_MEGA") r = { kind, qty: Math.min(5, qty) };
    else if (kind === "ITEM") {
      const it = catalog.shopItems.find((i) => i.id === itemId);
      if (it) r = { kind, shopItemId: it.id, name: it.name, qty };
    } else if (kind === "STICKER") {
      const c = catalog.cards.find((x) => x.name.toLowerCase() === card.trim().toLowerCase());
      if (c) r = { kind, cardId: c.id, name: c.name };
    }
    if (!r) return toast.error("Preencha o prêmio corretamente (escolha um item/carta válido).");
    onChange([...rewards, r]);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {rewards.length === 0 && <span className="text-xs text-white/50">Sem prêmios</span>}
        {rewards.map((r, i) => (
          <span key={i} className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-1 text-xs text-amber-100">
            {label(r)}
            <button aria-label="Remover" className="text-rose-300 hover:text-rose-200" onClick={() => onChange(rewards.filter((_, j) => j !== i))}>✕</button>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white/5 p-2">
        <select className={input} value={kind} onChange={(e) => setKind(e.target.value as Zl27Reward["kind"])}>
          {KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
        </select>
        {(kind === "ZC" || kind === "LC") && <input className={`${input} w-24`} type="number" min={1} value={amount} onChange={(e) => setAmount(num(e.target.value))} />}
        {kind === "EGG" && <select className={input} value={egg} onChange={(e) => setEgg(e.target.value as typeof egg)}>{EGGS.map((g) => <option key={g}>{g}</option>)}</select>}
        {kind === "FOOD" && (
          <select className={input} value={food} onChange={(e) => setFood(e.target.value as typeof food)}>
            <option value="FOOD">Comida</option><option value="SWEET">Doce</option><option value="RARE_SWEET">Doce Raro</option>
          </select>
        )}
        {kind === "ITEM" && (
          <>
            <select className={input} value={itemType} onChange={(e) => setItemType(e.target.value)}>
              {types.map((t) => <option key={t} value={t}>{t === "ALL" ? "Todos os tipos" : t}</option>)}
            </select>
            <input className={`${input} w-36`} placeholder="Buscar nome…" value={itemQuery} onChange={(e) => setItemQuery(e.target.value)} />
            <select className={`${input} max-w-[16rem]`} value={itemId} onChange={(e) => setItemId(e.target.value)}>
              <option value="">— escolha ({filtered.length}) —</option>
              {filtered.map((i) => <option key={i.id} value={i.id}>{i.name} · {i.type}</option>)}
            </select>
          </>
        )}
        {kind === "STICKER" && (
          <>
            <input className={`${input} w-48`} list="zl27-cards" placeholder="Nome da carta" value={card} onChange={(e) => setCard(e.target.value)} />
            <datalist id="zl27-cards">{catalog.cards.map((c) => <option key={c.id} value={c.name} />)}</datalist>
          </>
        )}
        {kind === "STICKER_PACK" && <select className={input} value={pack} onChange={(e) => setPack(e.target.value)}>{catalog.packs.map((p) => <option key={p.name}>{p.name}</option>)}</select>}
        {(kind === "ITEM" || kind === "EGG" || kind === "FOOD" || kind === "RANDOM_MEGA") && <input className={`${input} w-16`} type="number" min={1} value={qty} onChange={(e) => setQty(num(e.target.value))} title="Quantidade" />}
        <button className="rounded-lg bg-amber-400 px-3 py-1.5 text-sm font-bold text-amber-950" onClick={add}>+ Adicionar</button>
      </div>
    </div>
  );
}

export function Zl27AdminEditor({ initial, odds, ...catalog }: { initial: Zl27Config; odds: number[] } & Catalog) {
  const [cfg, setCfg] = useState(initial);
  const [pending, start] = useTransition();
  const set = (patch: Partial<Zl27Config>) => setCfg((c) => ({ ...c, ...patch }));

  // Rascunho local: cada mudança é guardada no navegador, então um erro ou
  // recarregamento não apaga a edição. Some ao salvar com sucesso.
  const [draftFound, setDraftFound] = useState<Zl27Config | null>(null);
  const savedJson = useRef(JSON.stringify(initial));
  const dirty = JSON.stringify(cfg) !== savedJson.current;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = normalizeZl27Config(JSON.parse(raw));
      if (JSON.stringify(draft) !== savedJson.current) setDraftFound(draft);
      else localStorage.removeItem(DRAFT_KEY);
    } catch { localStorage.removeItem(DRAFT_KEY); }
  }, []);
  useEffect(() => {
    if (dirty && !draftFound) localStorage.setItem(DRAFT_KEY, JSON.stringify(cfg));
  }, [cfg, dirty, draftFound]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const totalWeight = cfg.scratch.items.reduce((s, i) => s + i.weight, 0) || 1;

  const save = () => start(async () => {
    const r = await saveZl27ConfigAction(cfg).catch(() => ({ error: "Falha de conexão com o servidor. Tente de novo." }));
    if (r.error !== undefined) toast.error(r.error);
    else {
      savedJson.current = JSON.stringify(cfg);
      localStorage.removeItem(DRAFT_KEY);
      toast.success("Configuração salva!");
    }
  });

  const invalid = zl27ConfigSchema.safeParse(cfg).success ? null : "Há campos inválidos (ex.: item da raspadinha sem prêmio).";

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24 text-white">
      {draftFound && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-400/50 bg-amber-400/10 p-3 text-sm">
          <span className="flex-1">📝 Encontrei uma edição que não foi salva. Quer continuar de onde parou?</span>
          <button className="rounded-full bg-amber-400 px-3 py-1 font-bold text-amber-950" onClick={() => { setCfg(draftFound); setDraftFound(null); }}>Restaurar rascunho</button>
          <button className="rounded-full border border-white/25 px-3 py-1" onClick={() => { localStorage.removeItem(DRAFT_KEY); setDraftFound(null); }}>Descartar</button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/zikaloot-2027" className="text-sm text-amber-300 hover:underline">← Voltar ao evento</Link>
          <h1 className="text-2xl font-black">⚙️ Configuração · {cfg.eventName}</h1>
          <p className="text-sm text-white/60">Mudanças valem para os próximos sorteios e raspadinhas. Prêmios já entregues não mudam.</p>
        </div>
        <div className="flex gap-2">
          <button className="rounded-full border border-white/25 px-4 py-2 text-sm" onClick={() => confirm("Voltar tudo para o padrão (sem salvar)?") && setCfg(DEFAULT_ZL27_CONFIG)}>Restaurar padrão</button>
          <button className="rounded-full bg-amber-400 px-5 py-2 font-black text-amber-950 disabled:opacity-50" disabled={pending || !!invalid} title={invalid ?? undefined} onClick={save}>{pending ? "Salvando…" : dirty ? "💾 Salvar alterações" : "💾 Salvo"}</button>
        </div>
      </div>

      <section className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
        <h2 className="font-bold">Identidade</h2>
        <div className="grid gap-2 sm:grid-cols-4">
          <label className="text-xs">Nome do evento<input className={`${input} mt-1 w-full`} value={cfg.eventName} onChange={(e) => set({ eventName: e.target.value })} /></label>
          <label className="text-xs">Nome do item<input className={`${input} mt-1 w-full`} value={cfg.ticketName} onChange={(e) => set({ ticketName: e.target.value })} /></label>
          <label className="text-xs">Plural<input className={`${input} mt-1 w-full`} value={cfg.ticketNamePlural} onChange={(e) => set({ ticketNamePlural: e.target.value })} /></label>
          <label className="text-xs">Ícone<input className={`${input} mt-1 w-full`} value={cfg.ticketIcon} onChange={(e) => set({ ticketIcon: e.target.value })} /></label>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
        <h2 className="font-bold">Prêmios por acertos</h2>
        {cfg.tiers.map((tier, i) => (
          <div key={i} className={`space-y-2 rounded-xl p-3 ${i === 5 ? "bg-amber-400/10 ring-1 ring-amber-400/40" : "bg-black/20"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <b className="w-24">{i + 1} acerto{i ? "s" : ""}</b>
              <input className={`${input} flex-1`} value={tier.name} onChange={(e) => set({ tiers: cfg.tiers.map((t, j) => (j === i ? { ...t, name: e.target.value } : t)) })} />
              <span className="text-xs text-white/50">1 em {odds[i].toLocaleString("pt-BR")}</span>
            </div>
            <RewardEditor catalog={catalog} rewards={tier.rewards} onChange={(rewards) => set({ tiers: cfg.tiers.map((t, j) => (j === i ? { ...t, rewards } : t)) })} />
          </div>
        ))}
      </section>

      <section className="space-y-2 rounded-2xl border border-white/10 bg-white/5 p-4">
        <h2 className="font-bold">🌟 Consolação</h2>
        <input className={`${input} w-full`} value={cfg.consolation.name} onChange={(e) => set({ consolation: { ...cfg.consolation, name: e.target.value } })} />
        <RewardEditor catalog={catalog} rewards={cfg.consolation.rewards} onChange={(rewards) => set({ consolation: { ...cfg.consolation, rewards } })} />
      </section>

      <section className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">🎫 Raspadinha</h2>
          <label className="flex items-center gap-2 text-sm">
            Chance de ganhar por aposta
            <input className={`${input} w-20`} type="number" min={0} max={100} step={0.5} value={cfg.scratch.winChancePct} onChange={(e) => set({ scratch: { ...cfg.scratch, winChancePct: Math.min(100, num(e.target.value)) } })} />%
          </label>
        </div>
        <p className="text-xs text-white/60">Quando a aposta ganha, o item é sorteado pelo peso. Peso 0 = item desligado (não cai). Precisa de ao menos 1 item com peso para haver vitórias.</p>
        {cfg.scratch.items.map((it, i) => {
          const upd = (patch: Partial<typeof it>) => set({ scratch: { ...cfg.scratch, items: cfg.scratch.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) } });
          return (
            <div key={it.id} className="space-y-2 rounded-xl bg-black/20 p-3">
              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const d = it.rewards[0] ? rewardDisplay(it.rewards[0], catalog) : { label: "Sem prêmio: adicione um abaixo", image: null, icon: "⚠️" };
                  return (
                    <span className="flex flex-1 items-center gap-2">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-black/30"><ItemArt image={d.image} icon={d.icon} size={34} /></span>
                      <b className="text-sm">{d.label}</b>
                      <span className="text-[11px] text-white/40">(nome e imagem vêm do 1º prêmio)</span>
                    </span>
                  );
                })()}
                <label className="text-xs">Peso <input className={`${input} w-20`} type="number" min={0} value={it.weight} onChange={(e) => upd({ weight: num(e.target.value) })} /></label>
                <span className="w-28 text-right text-xs text-white/50">{((cfg.scratch.winChancePct * it.weight) / totalWeight).toFixed(2)}% por aposta</span>
                <button className="text-sm text-rose-300" onClick={() => set({ scratch: { ...cfg.scratch, items: cfg.scratch.items.filter((_, j) => j !== i) } })}>Remover</button>
              </div>
              <RewardEditor catalog={catalog} rewards={it.rewards} onChange={(rewards) => upd({ rewards })} />
            </div>
          );
        })}
        <button
          className="rounded-lg border border-dashed border-white/30 px-3 py-2 text-sm"
          onClick={() => set({ scratch: { ...cfg.scratch, items: [...cfg.scratch.items, { id: crypto.randomUUID().slice(0, 8), weight: 10, rewards: [{ kind: "ZC", amount: 50 }] }] } })}
        >
          + Item da raspadinha
        </button>
      </section>
    </div>
  );
}
