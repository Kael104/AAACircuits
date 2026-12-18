import type { Rng, Seed } from "./model.ts";

// mulberry32: a 32-bit counter scrambled by two multiply-xorshift rounds per draw.
export function createRng(seed: Seed): Rng {
  let state = seed >>> 0;
  const float = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number): number => lo + Math.floor(float() * (hi - lo + 1));
  return {
    float,
    int,
    pick<T>(items: readonly [T, ...T[]]): T {
      return items[int(0, items.length - 1)] ?? items[0];
    },
  };
}

// murmur3's 32-bit finalizer applied to the seed xor an odd multiple of n + 1. Both steps are
// bijections, so one seed's derived seeds never repeat for n below 2^32.
export function deriveSeed(seed: Seed, n: number): Seed {
  let h = (seed ^ Math.imul(n + 1, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
