import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rng } from "./model.ts";
import { createRng, deriveSeed } from "./rng.ts";

const draws = (rng: Rng, n: number) => Array.from({ length: n }, () => rng.float());

test("a seed replays the same sequence and another seed does not", () => {
  assert.deepEqual(draws(createRng(42), 20), draws(createRng(42), 20));
  assert.notDeepEqual(draws(createRng(42), 20), draws(createRng(43), 20));
});

test("float stays in [0, 1)", () => {
  for (const seed of [0, 1, 0xffffffff]) {
    for (const x of draws(createRng(seed), 10000)) assert.ok(x >= 0 && x < 1, `${x}`);
  }
});

test("int hits both ends of its range and nothing outside it", () => {
  const rng = createRng(7);
  const seen = new Set(Array.from({ length: 2000 }, () => rng.int(-2, 3)));
  assert.deepEqual([...seen].sort((p, q) => p - q), [-2, -1, 0, 1, 2, 3]);
});

test("pick reaches every item", () => {
  const rng = createRng(9);
  const items: readonly [string, ...string[]] = ["a", "b", "c"];
  const seen = new Set(Array.from({ length: 300 }, () => rng.pick(items)));
  assert.deepEqual([...seen].sort(), ["a", "b", "c"]);
});

test("derived seeds are deterministic unsigned 32-bit integers that never repeat across attempts", () => {
  for (const seed of [0, 1, 12345, 0xffffffff]) {
    const derived = Array.from({ length: 1000 }, (_, n) => deriveSeed(seed, n));
    assert.deepEqual(derived, Array.from({ length: 1000 }, (_, n) => deriveSeed(seed, n)));
    for (const d of derived) assert.ok(Number.isInteger(d) && d >= 0 && d <= 0xffffffff, `${d}`);
    assert.equal(new Set(derived).size, derived.length);
    assert.ok(!derived.includes(seed));
  }
});
