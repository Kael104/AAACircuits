import { GROUND } from "../circuit.ts";
import type { Circuit, NodeId, Part, PartId, PartKind } from "../circuit.ts";

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KIND_WEIGHTS: readonly (readonly [PartKind, number])[] = [
  ["resistor", 4],
  ["voltageSource", 1],
  ["currentSource", 1],
  ["vcvs", 1],
  ["vccs", 1],
  ["ccvs", 1],
  ["cccs", 1],
];
const FIXES_VOLTAGE: ReadonlySet<PartKind> = new Set(["voltageSource", "vcvs", "ccvs"]);
const FIXES_CURRENT: ReadonlySet<PartKind> = new Set(["currentSource", "vccs", "cccs"]);

// 3–8 nodes counting ground and 4–14 parts. Structurally singular circuits are avoided, not filtered:
// - the first parts form a spanning tree with no current-fixing part, so every node reaches ground
//   and no cut set is made only of current-fixing parts;
// - a voltage-fixing part never closes a loop of voltage-fixing parts;
// - control parts are always earlier parts, so current control never cycles.
export function randomCircuit(seed: number): Circuit {
  const random = mulberry32(seed);
  const between = (lo: number, hi: number) => lo + random() * (hi - lo);
  const integer = (lo: number, hi: number) => Math.floor(between(lo, hi + 1));
  const logBetween = (lo: number, hi: number) => lo * (hi / lo) ** random();
  const signed = (x: number) => (random() < 0.5 ? -x : x);
  const pick = <T>(xs: readonly T[]): T => {
    const x = xs[Math.floor(random() * xs.length)];
    if (x === undefined) throw new Error("pick from an empty list");
    return x;
  };
  const pickWeighted = <T>(weighted: readonly (readonly [T, number])[]): T =>
    pick(weighted.flatMap(([x, w]) => Array.from({ length: w }, () => x)));
  const orient = (p: NodeId, q: NodeId): [NodeId, NodeId] => (random() < 0.5 ? [p, q] : [q, p]);
  const distinctPair = (from: readonly NodeId[]): [NodeId, NodeId] => {
    const first = pick(from);
    return orient(first, pick(from.filter((n) => n !== first)));
  };

  const nodes: NodeId[] = [GROUND, ...Array.from({ length: integer(2, 7) }, (_, i) => String(i + 1))];
  const tree = nodes.slice(1).map((node, i) => orient(pick(nodes.slice(0, i + 1)), node));
  const partCount = integer(Math.max(4, tree.length), 14);
  const terminals = [...tree];
  while (terminals.length < partCount) terminals.push(distinctPair(nodes));

  const voltageGroup = new Map<NodeId, ReadonlySet<NodeId>>();
  const groupOf = (node: NodeId): ReadonlySet<NodeId> => voltageGroup.get(node) ?? new Set([node]);

  const parts: Part[] = [];
  for (const [k, [a, b]] of terminals.entries()) {
    const kind = pickWeighted(
      KIND_WEIGHTS.filter(
        ([kind]) =>
          !(k < tree.length && FIXES_CURRENT.has(kind)) &&
          !(FIXES_VOLTAGE.has(kind) && groupOf(a).has(b)) &&
          !(parts.length === 0 && (kind === "ccvs" || kind === "cccs")),
      ),
    );
    if (FIXES_VOLTAGE.has(kind)) {
      const merged = new Set([...groupOf(a), ...groupOf(b)]);
      for (const node of merged) voltageGroup.set(node, merged);
    }
    parts.push(makePart(kind, k, a, b, parts.map((p) => p.id)));
  }
  return { parts };

  function makePart(kind: PartKind, k: number, a: NodeId, b: NodeId, earlier: readonly PartId[]): Part {
    switch (kind) {
      case "resistor":
        return { kind, id: `R${k}`, a, b, ohms: logBetween(10, 100e3) };
      case "voltageSource":
        return { kind, id: `V${k}`, a, b, volts: signed(between(1, 50)) };
      case "currentSource":
        return { kind, id: `I${k}`, a, b, amps: signed(logBetween(1e-4, 0.1)) };
      case "vcvs": {
        const [controlA, controlB] = distinctPair(nodes);
        return { kind, id: `E${k}`, a, b, controlA, controlB, gain: signed(logBetween(0.1, 10)) };
      }
      case "vccs": {
        const [controlA, controlB] = distinctPair(nodes);
        return { kind, id: `G${k}`, a, b, controlA, controlB, gain: signed(logBetween(1e-4, 0.1)) };
      }
      case "ccvs":
        return { kind, id: `H${k}`, a, b, controlPart: pick(earlier), gain: signed(logBetween(10, 10e3)) };
      case "cccs":
        return { kind, id: `F${k}`, a, b, controlPart: pick(earlier), gain: signed(logBetween(0.1, 10)) };
      default: {
        const _exhaustive: never = kind;
        return _exhaustive;
      }
    }
  }
}
