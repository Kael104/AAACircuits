import { GROUND } from "../solver/circuit.ts";
import type { Circuit, NodeId, Part } from "../solver/circuit.ts";
import type { GridKey, Schematic } from "./model.ts";

export type Point = { x: number; y: number };

export function gridKey(x: number, y: number): GridKey {
  return `${x},${y}`;
}

// A schematic's node ids are grid keys; a malformed one parses to NaN and fails structuralProblems.
export function pointOf(key: string): Point {
  const [x = NaN, y = NaN] = key.split(",").map(Number);
  return { x, y };
}

function mapNodes(part: Part, f: (node: NodeId) => NodeId): Part {
  const a = f(part.a);
  const b = f(part.b);
  switch (part.kind) {
    case "vcvs":
    case "vccs":
      return { ...part, a, b, controlA: f(part.controlA), controlB: f(part.controlB) };
    case "resistor":
    case "voltageSource":
    case "currentSource":
    case "ccvs":
    case "cccs":
      return { ...part, a, b };
    default: {
      const _exhaustive: never = part;
      return _exhaustive;
    }
  }
}

function referencedPoints(schematic: Schematic): string[] {
  const points: string[] = [schematic.ground, ...schematic.wires.flat()];
  for (const part of schematic.circuit.parts) {
    mapNodes(part, (node) => {
      points.push(node);
      return node;
    });
  }
  return points;
}

// Union-find over grid points joined by wires. Each node is named by its smallest grid key, so
// the naming does not depend on wire order; the ground point's node is GROUND.
function nodeMap(schematic: Schematic): Map<string, NodeId> {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    let root = key;
    for (let up = parent.get(root); up !== undefined && up !== root; up = parent.get(root)) root = up;
    return root;
  };
  const points = referencedPoints(schematic);
  for (const point of points) parent.set(point, point);
  for (const [p, q] of schematic.wires) {
    const [rp, rq] = [find(p), find(q)];
    if (rp < rq) parent.set(rq, rp);
    if (rq < rp) parent.set(rp, rq);
  }
  const groundRoot = find(schematic.ground);
  return new Map(points.map((point) => [point, find(point) === groundRoot ? GROUND : find(point)]));
}

export function toCircuit(schematic: Schematic): Circuit {
  const nodes = nodeMap(schematic);
  return { parts: schematic.circuit.parts.map((part) => mapNodes(part, (point) => nodes.get(point) ?? point)) };
}

export function nodeOfPoint(schematic: Schematic, key: GridKey): NodeId {
  const node = nodeMap(schematic).get(key);
  if (node === undefined) throw new Error(`${key} is not a point of the schematic`);
  return node;
}

type Segment = { name: string; a: string; b: string };

function segmentsOf(schematic: Schematic): Segment[] {
  return [
    ...schematic.circuit.parts.map(({ id, a, b }) => ({ name: id, a, b })),
    ...schematic.wires.map(([a, b]) => ({ name: `wire ${a} to ${b}`, a, b })),
  ];
}

function isStraight({ a, b }: Segment): boolean {
  const [p, q] = [pointOf(a), pointOf(b)];
  const finite = [p.x, p.y, q.x, q.y].every(Number.isFinite);
  return finite && (p.x === q.x) !== (p.y === q.y);
}

function liesInside(key: string, { a, b }: Segment): boolean {
  const [r, p, q] = [pointOf(key), pointOf(a), pointOf(b)];
  const between = (v: number, lo: number, hi: number) => Math.min(lo, hi) < v && v < Math.max(lo, hi);
  return (p.x === q.x && r.x === p.x && between(r.y, p.y, q.y)) || (p.y === q.y && r.y === p.y && between(r.x, p.x, q.x));
}

// Everything that would make the drawing disagree with the circuit or look broken. Empty when sound.
export function structuralProblems(schematic: Schematic): string[] {
  const segments = segmentsOf(schematic);
  const ends = new Set(segments.flatMap(({ a, b }) => [a, b]));
  const nodes = nodeMap(schematic);
  return [
    ...segments.filter((s) => !isStraight(s)).map((s) => `${s.name} is not a horizontal or vertical segment`),
    ...schematic.circuit.parts
      .filter((part) => nodes.get(part.a) === nodes.get(part.b))
      .map((part) => `${part.id} is shorted`),
    ...[...ends].flatMap((end) =>
      segments.filter((s) => liesInside(end, s)).map((s) => `${end} touches the middle of ${s.name}`),
    ),
    ...referencedPoints(schematic)
      .filter((point) => !ends.has(point))
      .map((point) => `${point} is not on any part or wire`),
  ];
}
