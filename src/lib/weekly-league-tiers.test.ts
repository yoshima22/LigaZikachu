import assert from "node:assert/strict";
import test from "node:test";
import { assignTiers, pairWithinTiers, tierSizes, tierZone, withTierRank, type PreviousResult } from "./weekly-league-tiers";

const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const members = (map: Map<string, string>, tier: string) => [...map].filter(([, t]) => t === tier).map(([id]) => id).sort();
const last: PreviousResult[] = [["A", 6], ["B", 6], ["C", 5]].flatMap(([t, n]) => ids(t as string, n as number).map((playerId) => ({ playerId, tier: t as string })));
const all = last.map((p) => p.playerId);

test("tamanhos somam o total e a última divisão tem pelo menos 3 e só ela pode ser ímpar", () => {
  for (let n = 0; n <= 40; n++) {
    const [a, b, c] = tierSizes(n);
    assert.equal(a + b + c, n);
    assert.ok(b !== 1 && (c === 0 || (c >= 3 && a % 2 === 0 && b % 2 === 0)), `n=${n}`);
  }
  assert.deepEqual([15, 16, 17].map(tierSizes), [[6, 6, 3], [6, 6, 4], [6, 6, 5]]);
});

test("classificatória usa a tabela geral e novato entra embaixo", () => {
  const general = ids("p", 16).map((playerId) => ({ playerId, tier: null }));
  const map = assignTiers(["novato", ...general.map((p) => p.playerId)], general);
  assert.deepEqual(members(map, "A"), ids("p", 6));
  assert.equal(map.get("p7"), "B");
  assert.equal(map.get("novato"), "C");
});

test("sobem 2 e descem 2", () => {
  const map = assignTiers(all, last);
  assert.deepEqual(members(map, "A"), ["A1", "A2", "A3", "A4", "B1", "B2"]);
  assert.deepEqual(members(map, "B"), ["A5", "A6", "B3", "B4", "C1", "C2"]);
  assert.deepEqual(members(map, "C"), ["B5", "B6", "C3", "C4", "C5"]);
});

test("desistência na A: sobe também o 3º da B, e a vaga da B fica com o 3º da C", () => {
  const map = assignTiers(all.filter((id) => id !== "A3"), last);
  assert.deepEqual(members(map, "A"), ["A1", "A2", "A4", "B1", "B2", "B3"]);
  assert.equal(map.get("C3"), "B");
  assert.equal(map.get("A5"), "B");
});

test("quem fica uma semana fora volta exatamente uma divisão abaixo, sem tirar a vaga de quem subiu", () => {
  const fromA = assignTiers([...all, "volta"], last, new Map([["volta", "A"]]));
  assert.deepEqual(members(fromA, "B"), ["A5", "A6", "B3", "C1", "C2", "volta"]);
  assert.equal(fromA.get("B4"), "C");
  assert.equal(assignTiers([...all, "volta"], last, new Map([["volta", "B"]])).get("volta"), "C");
});

test("todo inscrito recebe uma divisão, com os tamanhos certos", () => {
  for (let n = 0; n <= 17; n++) {
    const entrants = [...all.slice(17 - n), "novo", "volta"];
    const map = assignTiers(entrants, last, new Map([["volta", "A"]]));
    assert.deepEqual([...map.keys()].sort(), [...entrants].sort());
    assert.deepEqual(["A", "B", "C"].map((t) => members(map, t).length), tierSizes(entrants.length));
  }
});

test("zonas da tabela", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((r) => tierZone("B", r, 6, true)), ["up", "up", null, null, "down", "down"]);
  assert.equal(tierZone("A", 1, 6, true), null);
  assert.equal(tierZone("C", 5, 5, false), null);
  assert.equal(tierZone(null, 1, 17, false), null);
  assert.deepEqual(withTierRank([{ tier: "A" }, { tier: "A" }, { tier: "B" }]).map((p) => p.rank), [1, 2, 1]);
});

test("semana inteira: ninguém enfrenta outra divisão, e folgas e rivais ficam equilibrados", () => {
  for (const cSize of [5, 3]) for (let week = 0; week < 40; week++) {
    const group = last.filter((p) => p.tier !== "C" || Number(p.playerId.slice(1)) <= cSize);
    const players = group.map((p) => ({ playerId: p.playerId, tier: p.tier, points: 0, wins: 0, damageDealt: 0, byes: 0 }));
    const faced = new Map<string, Map<string, number>>();
    for (let day = 0; day < 5; day++) {
      const today = new Map<string, Set<string>>();
      const byes = new Map<string, number>();
      const played: string[] = [];
      for (const slot of [1, 2, 3]) for (const { aId, bId } of pairWithinTiers(players, faced, today, byes, `${week}:${day}:${slot}`)) {
        const a = players.find((p) => p.playerId === aId)!;
        if (!bId) { a.points += 3; a.byes++; continue; }
        assert.equal(aId[0], bId[0]);
        played.push([aId, bId].sort().join());
        a.points += 3; a.wins++; // o resultado não importa aqui; só precisa mexer na tabela
      }
      assert.equal(new Set(played).size, played.length, "repetiu adversário no mesmo dia");
    }
    for (const p of players) {
      const size = { A: 6, B: 6, C: cSize }[p.tier!]!;
      const fair = size % 2 ? 15 / size : 0; // 15 rodadas, uma folga por rodada em divisão ímpar
      assert.ok(Math.abs(p.byes - fair) < 1, `${p.playerId}: ${p.byes} folgas`);
      const counts = [...faced.get(p.playerId)!.values()];
      assert.equal(counts.length, size - 1, "ficou sem enfrentar alguém da divisão");
      assert.ok(Math.max(...counts) - Math.min(...counts) <= 2, `${p.playerId}: ${counts}`);
    }
  }
});
