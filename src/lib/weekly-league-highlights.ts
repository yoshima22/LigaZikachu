import { unstable_cache } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { tallyHighlights } from "@/lib/league-highlights";
export const getChampionHighlights = unstable_cache(async (leagueId: string, championPlayerId: string) => {
    let topAttacker: {
        name: string;
        pokemonId: number;
        damageDealt: number;
    } | null = null;
    let topDefender: {
        name: string;
        pokemonId: number;
        damageTaken: number;
    } | null = null;
    let topSupport: {
        name: string;
        pokemonId: number;
        heals: number;
    } | null = null;
    const champMatches = await (prisma as any).weeklyMascotLeagueMatch.findMany({
        where: { leagueId, replayJson: { not: Prisma.DbNull }, OR: [{ playerAId: championPlayerId }, { playerBId: championPlayerId }] },
        select: { replayJson: true },
    });
    const champStats = new Map<string, {
        name: string;
        pokemonId: number;
        damageDealt: number;
        damageTaken: number;
        heals: number;
    }>();
    for (const m of champMatches) {
        const turns = (m.replayJson ?? []) as any[];
        for (const t of turns) {
            if (t.actorOwnerId === championPlayerId && t.action === "ATTACK" && t.damage > 0) {
                const s = champStats.get(t.actorId) ?? { name: t.actorName, pokemonId: t.actorPokemonId ?? 0, damageDealt: 0, damageTaken: 0, heals: 0 };
                s.damageDealt += t.damage;
                champStats.set(t.actorId, s);
            }
            if (t.targetOwnerId === championPlayerId && t.action === "ATTACK" && t.damage > 0) {
                const s = champStats.get(t.targetId) ?? { name: t.targetName, pokemonId: t.targetPokemonId ?? 0, damageDealt: 0, damageTaken: 0, heals: 0 };
                s.damageTaken += t.damage;
                champStats.set(t.targetId, s);
            }
            if (t.actorOwnerId === championPlayerId && (t.action === "HEAL" || t.action === "DEFEND") && t.effect?.includes("curou")) {
                const s = champStats.get(t.actorId) ?? { name: t.actorName, pokemonId: t.actorPokemonId ?? 0, damageDealt: 0, damageTaken: 0, heals: 0 };
                s.heals++;
                champStats.set(t.actorId, s);
            }
        }
    }
    const statsArr = [...champStats.values()];
    const byDmg = statsArr.filter(s => s.damageDealt > 0).sort((a, b) => b.damageDealt - a.damageDealt);
    const byTank = statsArr.filter(s => s.damageTaken > 0).sort((a, b) => b.damageTaken - a.damageTaken);
    const byHeal = statsArr.filter(s => s.heals > 0).sort((a, b) => b.heals - a.heals);
    if (byDmg[0])
        topAttacker = { name: byDmg[0].name, pokemonId: byDmg[0].pokemonId, damageDealt: byDmg[0].damageDealt };
    if (byTank[0])
        topDefender = { name: byTank[0].name, pokemonId: byTank[0].pokemonId, damageTaken: byTank[0].damageTaken };
    if (byHeal[0])
        topSupport = { name: byHeal[0].name, pokemonId: byHeal[0].pokemonId, heals: byHeal[0].heals };
    return { topAttacker, topDefender, topSupport };
}, ["weekly-champion-highlights-v1"], { revalidate: 3600, tags: ["weekly-league-highlights"] });
export const getWeeklyHighlights = unstable_cache(async (leagueId: string) => {
    const allMatches = await (prisma as any).weeklyMascotLeagueMatch.findMany({
        where: { leagueId, status: "RESOLVED" },
        select: { replayJson: true, resultJson: true, playerAId: true, playerBId: true, winnerId: true },
    });
    const mascotStats = tallyHighlights(allMatches);
    const highlightOwnerIds = [...new Set(mascotStats.map((stat) => stat.ownerId).filter(Boolean))];
    const highlightOwners = highlightOwnerIds.length
        ? await prisma.player.findMany({ where: { id: { in: highlightOwnerIds } }, select: { id: true, displayName: true } })
        : [];
    const highlightOwnerNames = new Map(highlightOwners.map((owner) => [owner.id, owner.displayName]));
    return mascotStats.map((stat) => ({
        ...stat,
        ownerName: highlightOwnerNames.get(stat.ownerId) ?? "Jogador",
    }));
}, ["weekly-highlights-v2"], { revalidate: 60, tags: ["weekly-league-highlights"] });
