import type { Part, PartId, PartKind } from "../../../solver/circuit.ts";
import { solve } from "../../../solver/solve.ts";
import type { Difficulty, Draft, GridKey, Question, Rng, Schematic } from "../../model.ts";
import { gridKey, pointOf, toCircuit } from "../../schematic.ts";

// Templates build parts with ids that name their role ("shared", "into a"); `finish` gives them
// their printed names.

const OHMS: readonly [number, ...number[]] = [1000, 1200, 1500, 1800, 2200, 2700, 3300, 3900, 4700, 5600, 6800, 8200, 10000];

// Easy problems keep every answer positive; harder ones sometimes ask against the current.
export const REVERSE_CHANCE: Record<Difficulty, number> = { easy: 0, medium: 0.3, hard: 0.3 };

const PREFIX: Record<PartKind, string> = {
  resistor: "R",
  voltageSource: "V",
  currentSource: "I",
  vcvs: "E",
  vccs: "G",
  ccvs: "H",
  cccs: "F",
};

export const at = (x: number, y: number): GridKey => gridKey(x, y);

export const resistor = (rng: Rng, id: PartId, a: GridKey, b: GridKey): Part => ({ kind: "resistor", id, a, b, ohms: rng.pick(OHMS) });

// + at a.
export const voltageSource = (rng: Rng, id: PartId, a: GridKey, b: GridKey): Part => ({
  kind: "voltageSource",
  id,
  a,
  b,
  volts: rng.int(5, 24),
});

// Pushes current from a to b.
export const currentSource = (rng: Rng, id: PartId, a: GridKey, b: GridKey): Part => ({
  kind: "currentSource",
  id,
  a,
  b,
  amps: rng.int(1, 5) / 1000,
});

export const reversed = (part: Part): Part => ({ ...part, a: part.b, b: part.a });

export const maybeReversed = (rng: Rng, chance: number, part: Part): Part => (rng.float() < chance ? reversed(part) : part);

export function chain(...points: readonly GridKey[]): (readonly [GridKey, GridKey])[] {
  return points.flatMap((p, i): (readonly [GridKey, GridKey])[] => {
    const q = points[i + 1];
    return q === undefined ? [] : [[p, q]];
  });
}

export const currentThrough = (part: PartId, sub: string): Question => ({ label: { main: "i", sub }, quantity: { kind: "current", part } });
export const voltageAcross = (part: PartId, sub: string): Question => ({ label: { main: "v", sub }, quantity: { kind: "voltage", part } });
export const nodeVoltage = (node: GridKey, sub: string): Question => ({ label: { main: "v", sub }, quantity: { kind: "nodeVoltage", node } });
export const powerDeliveredBy = (part: PartId): Question => ({
  label: { main: "p", sub: "s" },
  quantity: { kind: "power", part, sense: "delivered" },
});

export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  return items
    .map((item) => ({ item, key: rng.float() }))
    .sort((p, q) => p.key - q.key)
    .map(({ item }) => item);
}

// R1, R2, ... V1, ... I1, ... numbered left to right, then top to bottom, by each part's midpoint.
function printedNames(parts: readonly Part[]): Map<PartId, PartId> {
  const mid = ({ a, b }: Part) => {
    const [p, q] = [pointOf(a), pointOf(b)];
    return { x: p.x + q.x, y: p.y + q.y };
  };
  const counts = new Map<string, number>();
  const names = new Map<PartId, PartId>();
  for (const part of [...parts].sort((p, q) => mid(p).x - mid(q).x || mid(p).y - mid(q).y)) {
    const prefix = PREFIX[part.kind];
    const n = (counts.get(prefix) ?? 0) + 1;
    counts.set(prefix, n);
    names.set(part.id, `${prefix}${n}`);
  }
  return names;
}

// Names the parts, then turns each asked resistor along the current it carries and, with the
// difficulty's chance, back against it. A source keeps its drawn direction, since turning it would
// change the circuit.
export function finish(
  rng: Rng,
  difficulty: Difficulty,
  { circuit, ...drawing }: Schematic,
  questions: readonly [Question, ...Question[]],
): Draft {
  const names = printedNames(circuit.parts);
  const named = (id: PartId) => names.get(id) ?? id;
  const parts = circuit.parts.map((part) => ({ ...part, id: named(part.id) }));
  const [first, ...rest] = questions.map(({ label, quantity }): Question => ({
    label,
    quantity: "part" in quantity ? { ...quantity, part: named(quantity.part) } : quantity,
  }));
  if (first === undefined) throw new Error("a draft has at least one question");
  const asked = new Set([first, ...rest].flatMap(({ quantity }) => ("part" in quantity ? [quantity.part] : [])));
  const result = solve(toCircuit({ ...drawing, circuit: { parts } }));
  const backward = (id: PartId) => result.ok && (result.solution.partCurrent.get(id) ?? 0) < 0;
  const oriented = parts.map((part) =>
    part.kind === "resistor" && asked.has(part.id) && backward(part.id) !== rng.float() < REVERSE_CHANCE[difficulty] ? reversed(part) : part,
  );
  return { schematic: { ...drawing, circuit: { parts: oriented } }, questions: [first, ...rest] };
}
