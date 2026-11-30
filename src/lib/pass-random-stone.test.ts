import assert from "node:assert/strict";
import { selectRandomStone } from "./pass-random-stone";

const stones = [{ id: "a" }, { id: "b" }, { id: "c" }];
assert.equal(selectRandomStone(stones, () => 0).id, "a");
assert.equal(selectRandomStone(stones, () => 0.999).id, "c");
assert.throws(() => selectRandomStone([], () => 0), /pedra/i);
