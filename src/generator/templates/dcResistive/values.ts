import type { Part } from "../../../solver/circuit.ts";
import type { Difficulty, Rng } from "../../model.ts";

export type Resistor = Extract<Part, { kind: "resistor" }>;

export type NonEmpty<T> = readonly [T, ...T[]];

export function mapNonEmpty<T, U>(items: NonEmpty<T>, f: (item: T, index: number) => U): [U, ...U[]] {
  const [first, ...rest] = items;
  return [f(first, 0), ...rest.map((item, i) => f(item, i + 1))];
}

const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];

export function e12(lo: number, hi: number): NonEmpty<number> {
  const [first, ...rest] = [1, 10, 100, 1000, 10000]
    .flatMap((decade) => E12.map((m) => m * decade))
    .filter((ohms) => ohms >= lo && ohms <= hi);
  if (first === undefined) throw new Error(`no E12 value between ${lo} and ${hi}`);
  return [first, ...rest];
}

export const NARROW = e12(1000, 10000);
export const WIDE = e12(470, 47000);

type Range = { min: number; max: number };

// Whole volts and whole milliamps for independent sources.
export const VOLTS: Range = { min: 5, max: 24 };
export const MILLIAMPS: Range = { min: 1, max: 5 };

export const volts = (rng: Rng): number => rng.int(VOLTS.min, VOLTS.max);
export const amps = (rng: Rng): number => rng.int(MILLIAMPS.min, MILLIAMPS.max) / 1000;

// Easy problems keep the natural direction, so a beginner's answers come out positive.
export const REVERSE_CHANCE: Record<Difficulty, number> = { easy: 0, medium: 0.3, hard: 0.3 };

export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  return items
    .map((item) => ({ item, key: rng.float() }))
    .sort((p, q) => p.key - q.key)
    .map(({ item }) => item);
}

export function pickFrom<T>(rng: Rng, items: readonly T[]): T {
  const [first, ...rest] = items;
  if (first === undefined) throw new Error("nothing to pick from");
  return rng.pick([first, ...rest]);
}

export function flipped<P extends Part>(part: P): P {
  return { ...part, a: part.b, b: part.a };
}

// Each source's strength in whole units of `range`, negative when it points backward. Medium and
// hard never point every source the same way, so some source works against the others and absorbs
// power. Strengths that cancel exactly would leave nothing to find, so the last one then moves a unit.
export function strengths<T>(rng: Rng, difficulty: Difficulty, sources: readonly T[], range: Range): { source: T; strength: number }[] {
  const forward = sources.map(() => rng.float() < 0.5);
  if (difficulty !== "easy" && forward.every((f) => f === forward[0])) {
    const k = rng.int(0, forward.length - 1);
    forward[k] = !forward[k];
  }
  const drawn = sources.map((source, k) => ({ source, strength: (forward[k] ? 1 : -1) * rng.int(range.min, range.max) }));
  if (drawn.reduce((sum, d) => sum + d.strength, 0) !== 0) return drawn;
  return drawn.map((d, k) => {
    if (k < drawn.length - 1) return d;
    const size = Math.abs(d.strength);
    return { ...d, strength: Math.sign(d.strength) * (size === range.max ? size - 1 : size + 1) };
  });
}

export const sense = (rng: Rng): "absorbed" | "delivered" => (rng.float() < 0.5 ? "absorbed" : "delivered");
