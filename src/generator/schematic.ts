import { GROUND } from "../solver/circuit.ts";
import type { Circuit, NodeId, Part, PartId } from "../solver/circuit.ts";
import type { ControlMark, GridKey, Label, Port, Question, Schematic } from "./model.ts";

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

// The marks naming what a dependent source depends on, matched through the wires; null for a
// part that depends on nothing.
export function controlMarksOf(schematic: Schematic, part: Part): readonly ControlMark[] | null {
  switch (part.kind) {
    case "resistor":
    case "voltageSource":
    case "currentSource":
      return null;
    case "cccs":
    case "ccvs":
      return schematic.controlMarks.filter(({ quantity }) => quantity.kind === "current" && quantity.part === part.controlPart);
    case "vcvs":
    case "vccs": {
      const nodes = nodeMap(schematic);
      const [controlA, controlB] = [nodes.get(part.controlA), nodes.get(part.controlB)];
      return schematic.controlMarks.filter(({ quantity }) => {
        const marked = schematic.circuit.parts.find((p) => p.id === quantity.part);
        return quantity.kind === "voltage" && marked !== undefined && nodes.get(marked.a) === controlA && nodes.get(marked.b) === controlB;
      });
    }
    default: {
      const _exhaustive: never = part;
      return _exhaustive;
    }
  }
}

// The distinct ports the questions ask about, in question order.
export function portsOf(questions: readonly Question[]): Port[] {
  const ports = new Map<string, Port>();
  for (const { quantity } of questions) if ("port" in quantity) ports.set(`${quantity.port.a} ${quantity.port.b}`, quantity.port);
  return [...ports.values()];
}

const written = ({ main, sub }: Label) => `${main}${sub ?? ""}`;

function controlProblems(schematic: Schematic): string[] {
  const sources = schematic.circuit.parts.flatMap((part) => {
    const marks = controlMarksOf(schematic, part);
    return marks === null ? [] : [{ part, marks }];
  });
  const used = new Set(sources.flatMap(({ marks }) => marks));
  const partIds = new Set(schematic.circuit.parts.map((p) => p.id));
  return [
    ...sources
      .filter(({ marks }) => marks.length !== 1)
      .map(({ part, marks }) => `${part.id} has ${marks.length} control marks naming what it depends on; it needs exactly one`),
    ...schematic.controlMarks
      .filter(({ quantity }) => !partIds.has(quantity.part))
      .map(({ label, quantity }) => `control mark ${written(label)} is on ${quantity.part}, which is not a part`),
    ...schematic.controlMarks
      .filter((mark) => partIds.has(mark.quantity.part) && !used.has(mark))
      .map(
        ({ label, quantity }) =>
          `control mark ${written(label)} on ${quantity.part} matches no dependent source` +
          (quantity.kind === "voltage" ? "; its + must be at the source's controlA and its − at controlB" : ""),
      ),
  ];
}

// Current and voltage marks sit in the same place beside a part, so a part can carry only one.
function crowdedParts(schematic: Schematic, questions: readonly Question[]): string[] {
  const marks = new Map<PartId, number>();
  for (const { quantity } of [...schematic.controlMarks, ...questions]) {
    if (quantity.kind === "current" || quantity.kind === "voltage") marks.set(quantity.part, (marks.get(quantity.part) ?? 0) + 1);
  }
  return [...marks]
    .filter(([, count]) => count > 1)
    .map(([part, count]) => `${part} carries ${count} current or voltage marks, asked or control, which would overlap`);
}

function unknownParts(schematic: Schematic, questions: readonly Question[]): string[] {
  const ids = new Set(schematic.circuit.parts.map((part) => part.id));
  return questions.flatMap(({ quantity }) =>
    "part" in quantity && !ids.has(quantity.part) ? [`a question names ${quantity.part}, which is not in the circuit`] : [],
  );
}

function portProblems(questions: readonly Question[], ends: ReadonlySet<string>, nodes: ReadonlyMap<string, NodeId>): string[] {
  const ports = portsOf(questions);
  return [
    ...(ports.length > 1 ? [`the questions name ${ports.length} different ports; a drawing has one pair of terminals a and b`] : []),
    ...ports.flatMap(({ a, b }) => {
      const off = [a, b].filter((point) => !ends.has(point));
      if (off.length > 0) return off.map((point) => `port terminal ${point} is not on any part or wire`);
      return nodes.get(a) === nodes.get(b) ? [`port terminals ${a} and ${b} are the same node`] : [];
    }),
  ];
}

// Everything that would make the drawing disagree with the circuit or the questions, or look broken.
// Empty when sound.
export function structuralProblems(schematic: Schematic, questions: readonly Question[]): string[] {
  const segments = segmentsOf(schematic);
  const ends = new Set(segments.flatMap(({ a, b }) => [a, b]));
  const nodes = nodeMap(schematic);
  return [
    ...unknownParts(schematic, questions),
    ...controlProblems(schematic),
    ...crowdedParts(schematic, questions),
    ...portProblems(questions, ends, nodes),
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
