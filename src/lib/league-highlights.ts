// Destaques dos mascotes da Liga Semanal e da Liga Rush. Puro (sem banco): lê os replays já gravados.
const ZERO = { damageDealt: 0, damageTaken: 0, kosDealt: 0, heals: 0, healed: 0, attackActions: 0, matches: 0, wins: 0, survived: 0, crits: 0, maxHit: 0, guarded: 0 };

type HighlightStat = typeof ZERO & { id: string; name: string; pokemonId: number; ownerId: string; role: string };
export type HighlightEntry = HighlightStat & { ownerName: string };

export function tallyHighlights(matches: Array<{ replayJson: unknown; resultJson: unknown; winnerId: string | null }>): HighlightStat[] {
    const mascotStats = new Map<string, HighlightStat>();
    for (const match of matches as any[]) {
        if (!match.replayJson || !Array.isArray(match.replayJson))
            continue;
        const hpTracker = new Map<string, number>();
        const maxHpOf = new Map<string, number>();
        const guardianByKey = new Map<string, string>(); // "dono|nome" -> id (o log só cita o Guardião pelo nome)
        const seen = new Map<string, {
            name: string;
            pokemonId?: number;
            ownerId?: string;
            role?: string;
        }>();
        // Inicializa o HP de cada mascote pelo maxHp do lineup — sem isso os KOs
        // nunca eram detectados (o placeholder anterior começava em 9999).
        const rj = (match.resultJson as any) ?? {};
        for (const f of [...(Array.isArray(rj.lineupA) ? rj.lineupA : []), ...(Array.isArray(rj.lineupB) ? rj.lineupB : [])]) {
            if (f?.id) {
                hpTracker.set(f.id, Number(f.maxHp) || Number(f.hp) || 0);
                maxHpOf.set(f.id, Number(f.maxHp) || Number(f.hp) || 0);
                guardianByKey.set(`${f.ownerId}|${f.name}`, f.id);
                // Todo escalado lutou, mesmo quem não agiu nem foi atacado (não aparece no log).
                seen.set(f.id, { name: f.name, pokemonId: f.pokemonId, ownerId: f.ownerId, role: f.role });
                if (!mascotStats.has(f.id))
                    mascotStats.set(f.id, { id: f.id, name: f.name, pokemonId: f.pokemonId ?? 0, ownerId: f.ownerId ?? "", role: f.role ?? "Atacante", ...ZERO });
            }
        }
        for (const t of match.replayJson as any[]) {
            if (!seen.has(t.actorId))
                seen.set(t.actorId, { name: t.actorName, pokemonId: t.actorPokemonId, ownerId: t.actorOwnerId, role: t.actorRole });
            if (!seen.has(t.targetId))
                seen.set(t.targetId, { name: t.targetName, pokemonId: t.targetPokemonId, ownerId: t.targetOwnerId, role: t.targetRole });
            if (t.action === "ATTACK") {
                const attackerStat = mascotStats.get(t.actorId) ?? { id: t.actorId, name: t.actorName, pokemonId: t.actorPokemonId ?? 0, ownerId: t.actorOwnerId ?? "", role: t.actorRole ?? "Atacante", ...ZERO };
                attackerStat.attackActions++;
                if (t.critical)
                    attackerStat.crits++;
                mascotStats.set(t.actorId, attackerStat);
            }
            // Cura devolve HP (senão o mascote curado era contado como derrotado de novo a cada golpe).
            if (t.action === "HEAL" && t.damage > 0) {
                const cap = maxHpOf.get(t.targetId) ?? Infinity;
                hpTracker.set(t.targetId, Math.min(cap, (hpTracker.get(t.targetId) ?? 0) + t.damage));
            }
            // Com habilidades o motor grava o HP certo: veneno, espinhos e cura própria não passam por `damage`.
            if (t.action !== "ATTACK" && typeof t.targetHpAfter === "number") hpTracker.set(t.targetId, t.targetHpAfter);
            if (t.action === "ATTACK" && (t.damage > 0 || t.guardianIntercept?.damage > 0)) {
                const prev = hpTracker.get(t.targetId) ?? 9999;
                const newHp = t.targetHpAfter ?? prev - t.damage;
                hpTracker.set(t.targetId, newHp);
                // O Guardião absorve parte do golpe: o dano dele não aparece em `damage`. Lutas antigas só têm o texto.
                const guard = /Guardião (.+?) absorveu (\d+) de dano/.exec(t.effect ?? "");
                const guardId = t.guardianIntercept?.mascotId ?? (guard ? guardianByKey.get(`${t.targetOwnerId}|${guard[1]}`) : undefined);
                let guardKo = false;
                const absorbed: number = guardId ? t.guardianIntercept?.damage ?? Number(guard![2]) : 0;
                if (guardId) {
                    const gPrev = hpTracker.get(guardId) ?? 0;
                    hpTracker.set(guardId, gPrev - absorbed);
                    guardKo = gPrev > 0 && gPrev - absorbed <= 0;
                }
                const key = t.actorId;
                const stat = mascotStats.get(key) ?? { id: t.actorId, name: t.actorName, pokemonId: t.actorPokemonId ?? 0, ownerId: t.actorOwnerId ?? "", role: t.actorRole ?? "Atacante", ...ZERO };
                stat.damageDealt += t.damage + absorbed; // inclui o que o Guardião absorveu
                stat.maxHit = Math.max(stat.maxHit, t.damage + absorbed);
                // Só conta o K.O. na queda de HP > 0 para <= 0 (golpes seguintes não repetem).
                if ((prev > 0 && newHp <= 0) || guardKo)
                    stat.kosDealt += (prev > 0 && newHp <= 0 ? 1 : 0) + (guardKo ? 1 : 0);
                mascotStats.set(key, stat);
                const tgtStat = mascotStats.get(t.targetId) ?? { id: t.targetId, name: t.targetName, pokemonId: t.targetPokemonId ?? 0, ownerId: t.targetOwnerId ?? "", role: t.targetRole ?? "Atacante", ...ZERO };
                tgtStat.damageTaken += t.damage;
                mascotStats.set(t.targetId, tgtStat);
                if (absorbed > 0 && guardId) {
                    const gStat = mascotStats.get(guardId) ?? { id: guardId, name: guard?.[1] ?? "", pokemonId: 0, ownerId: t.targetOwnerId ?? "", role: "Guardião", ...ZERO };
                    gStat.damageTaken += absorbed;
                    gStat.guarded += absorbed;
                    mascotStats.set(guardId, gStat);
                }
            }
            // Cura em aliado, pela postura ou por habilidade. Cura própria (roubo de vida) não conta.
            if ((t.action === "HEAL" || t.action === "ABILITY") && t.damage > 0 && t.actorId !== t.targetId && t.actorOwnerId === t.targetOwnerId) {
                const stat = mascotStats.get(t.actorId) ?? { id: t.actorId, name: t.actorName, pokemonId: t.actorPokemonId ?? 0, ownerId: t.actorOwnerId ?? "", role: t.actorRole ?? "Cuidador", ...ZERO };
                stat.heals++;
                stat.healed += t.damage;
                mascotStats.set(t.actorId, stat);
            }
        }
        // Mark matches played and wins
        for (const [id, info] of seen) {
            const stat = mascotStats.get(id);
            if (stat) {
                stat.matches++;
                if ((hpTracker.get(id) ?? 0) > 0)
                    stat.survived++;
                if (info.ownerId === match.winnerId)
                    stat.wins++;
                if (info.pokemonId && !stat.pokemonId)
                    stat.pokemonId = info.pokemonId;
                if (info.name && (stat.name.startsWith("#") || !stat.name))
                    stat.name = info.name;
            }
        }
    }
    return [...mascotStats.values()];
}

// A cura média na liga é de ~400 HP: 40 pontos por cura + 1 a cada 10 HP dão peso parecido à quantidade e ao valor.
const healPoints = (h: HighlightEntry) => h.heals * 40 + Math.round(h.healed / 10);

type HighlightCategory = {
  title: string;
  emoji: string;
  color: string;
  sortFn: (a: HighlightEntry, b: HighlightEntry) => number;
  valueFn: (h: HighlightEntry) => string;
  filterFn?: (h: HighlightEntry) => boolean;
};

export const HIGHLIGHT_CATEGORIES: HighlightCategory[] = [
  { title: "Maior Dano Causado", emoji: "⚔️", color: "text-red-400", sortFn: (a, b) => b.damageDealt - a.damageDealt, valueFn: h => `${h.damageDealt.toLocaleString()} dano` },
  { title: "Mais KOs", emoji: "💀", color: "text-orange-400", sortFn: (a, b) => b.kosDealt - a.kosDealt, valueFn: h => `${h.kosDealt} KOs`, filterFn: h => h.kosDealt > 0 },
  { title: "Mais Resistente", emoji: "🛡️", color: "text-green-400", sortFn: (a, b) => b.damageTaken - a.damageTaken, valueFn: h => `${h.damageTaken.toLocaleString()} dano absorvido` },
  { title: "Melhor Cuidador", emoji: "💚", color: "text-cyan-400", sortFn: (a, b) => healPoints(b) - healPoints(a) || b.healed - a.healed, valueFn: h => `${healPoints(h).toLocaleString("pt-BR")} pts · ${h.heals} ${h.heals === 1 ? "cura" : "curas"} · ${h.healed.toLocaleString("pt-BR")} HP`, filterFn: h => h.heals > 0 },
  { title: "Maior Taxa de Vitória", emoji: "🏆", color: "text-yellow-400", sortFn: (a, b) => (b.wins / Math.max(1, b.matches)) - (a.wins / Math.max(1, a.matches)) || (b.wins - a.wins), valueFn: h => `${Math.round((h.wins / Math.max(1, h.matches)) * 100)}% (${h.wins}V/${h.matches}P)`, filterFn: h => h.matches >= 2 && h.wins > 0 },
  { title: "Maior Dano Médio", emoji: "📈", color: "text-pink-400", sortFn: (a, b) => (b.damageDealt / Math.max(1, b.matches)) - (a.damageDealt / Math.max(1, a.matches)), valueFn: h => `${Math.round(h.damageDealt / Math.max(1, h.matches)).toLocaleString()} por combate`, filterFn: h => h.matches >= 2 && h.damageDealt > 0 },
  { title: "Melhor Finalizador", emoji: "🎯", color: "text-amber-400", sortFn: (a, b) => (b.kosDealt / Math.max(1, b.matches)) - (a.kosDealt / Math.max(1, a.matches)), valueFn: h => `${(h.kosDealt / Math.max(1, h.matches)).toFixed(1)} KOs/combate`, filterFn: h => h.matches >= 2 && h.kosDealt > 0 },
  { title: "Atacante Ágil", emoji: "💨", color: "text-sky-400", sortFn: (a, b) => b.attackActions - a.attackActions, valueFn: h => `${h.attackActions} ataques`, filterFn: h => h.attackActions > 0 },
  { title: "Golpe Mais Forte", emoji: "💥", color: "text-rose-400", sortFn: (a, b) => b.maxHit - a.maxHit, valueFn: h => `${h.maxHit.toLocaleString("pt-BR")} de dano em um golpe`, filterFn: h => h.maxHit > 0 },
  { title: "Rei dos Críticos", emoji: "⚡", color: "text-yellow-300", sortFn: (a, b) => b.crits - a.crits || b.damageDealt - a.damageDealt, valueFn: h => `${h.crits} ${h.crits === 1 ? "crítico" : "críticos"}`, filterFn: h => h.crits > 0 },
  { title: "Guarda-Costas", emoji: "🤝", color: "text-teal-400", sortFn: (a, b) => b.guarded - a.guarded, valueFn: h => `${h.guarded.toLocaleString("pt-BR")} de dano protegendo aliados`, filterFn: h => h.guarded > 0 },
  { title: "Último de Pé", emoji: "🧗", color: "text-lime-400", sortFn: (a, b) => b.survived - a.survived || a.matches - b.matches || b.damageTaken - a.damageTaken, valueFn: h => `de pé em ${h.survived} de ${h.matches} ${h.matches === 1 ? "combate" : "combates"}`, filterFn: h => h.survived > 0 },
];

export const rankHighlights = (list: HighlightEntry[], cat: HighlightCategory) =>
  list.filter(cat.filterFn ?? ((h) => h.damageDealt > 0)).sort(cat.sortFn);
