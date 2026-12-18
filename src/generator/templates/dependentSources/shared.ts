import type { Part, PartId } from "../../../solver/circuit.ts";
import type { ControlMark, Difficulty, Draft, GridKey, Port, Question, Rng } from "../../model.ts";
import { gridKey } from "../../schematic.ts";

// Every circuit here is a ladder between a top rail (y = 0) and a grounded bottom rail (y = 3),
// with sections 3 units apart and the source in column 0.
//
// A dependent source is placed only where the node equations stay sign-definite for every gain:
// its current leaves the node at the + end of its control voltage (or the node whose voltage it
// copies), or its voltage opposes the current it is driven by. Then no draft is singular, no
// answer comes from two terms nearly cancelling, and every Thévenin resistance is positive.

export type Wire = readonly [GridKey, GridKey];
export type Resistor = Extract<Part, { kind: "resistor" }>;

export const top = (x: number): GridKey => gridKey(x, 0);
export const bottom = (x: number): GridKey => gridKey(x, 3);

// Wires joining each point to the next.
export function chain(first: GridKey, ...rest: readonly GridKey[]): Wire[] {
  let previous = first;
  return rest.map((point): Wire => {
    const wire: Wire = [previous, point];
    previous = point;
    return wire;
  });
}

// E12 values from 1 kΩ to 10 kΩ.
const OHMS: readonly [number, ...number[]] = [1000, 1200, 1500, 1800, 2200, 2700, 3300, 3900, 4700, 5600, 6800, 8200, 10000];

export function resistor(rng: Rng, id: PartId, a: GridKey, b: GridKey): Resistor {
  return { kind: "resistor", id, a, b, ohms: rng.pick(OHMS) };
}

export function voltageSource(rng: Rng): Part {
  return { kind: "voltageSource", id: "V1", a: top(0), b: bottom(0), volts: rng.int(5, 24) };
}

// Gains as AUTHORING.md prints them cleanly: a ratio for a vcvs or a cccs, siemens for a vccs,
// whole hundreds of ohms for a ccvs.
export const ratioGain = (rng: Rng): number => rng.pick([0.5, 2, 3, 4, 5]);
export const siemensGain = (rng: Rng): number => rng.pick([0.001, 0.002, 0.003, 0.004, 0.005]);
export const ohmsGain = (rng: Rng): number => rng.int(5, 30) * 100;

export const voltageMark = (part: PartId): ControlMark => ({ label: { main: "v", sub: "x" }, quantity: { kind: "voltage", part } });
export const currentMark = (part: PartId): ControlMark => ({ label: { main: "i", sub: "x" }, quantity: { kind: "current", part } });

export const currentThrough = (part: PartId): Question => ({ label: { main: "i", sub: "o" }, quantity: { kind: "current", part } });
export const voltageAcross = (part: PartId): Question => ({ label: { main: "v", sub: "o" }, quantity: { kind: "voltage", part } });
export const powerDeliveredBy = (part: PartId): Question => ({
  label: { main: "p", sub: "s" },
  quantity: { kind: "power", part, sense: "delivered" },
});

// The port sits one unit right of the last column, at the end of a stub on each rail.
export const PORT: Port = { a: top(10), b: bottom(10) };

export function portQuestions(rng: Rng): readonly [Question, ...Question[]] {
  const third = rng.pick<Question>([
    { label: { main: "I", sub: "N" }, quantity: { kind: "nortonCurrent", port: PORT } },
    { label: { main: "P", sub: "max" }, quantity: { kind: "maxPower", port: PORT } },
  ]);
  return [
    { label: { main: "V", sub: "Th" }, quantity: { kind: "theveninVoltage", port: PORT } },
    { label: { main: "R", sub: "Th" }, quantity: { kind: "theveninResistance", port: PORT } },
    third,
  ];
}

// The parts each kind of question may ask about: none carries a control mark, and every answer
// depends on the dependent source.
export type Candidates = { current: readonly PartId[]; voltage: readonly PartId[]; power: readonly PartId[] };

type Kind = keyof Candidates;
const ASK: Record<Kind, (part: PartId) => Question> = { current: currentThrough, voltage: voltageAcross, power: powerDeliveredBy };
const PAIRS: readonly [readonly [Kind, Kind], ...(readonly [Kind, Kind])[]] = [
  ["current", "voltage"],
  ["current", "power"],
  ["voltage", "power"],
];

// Two questions of different kinds (medium) or one of each kind (hard), each about a different part.
export function pickQuestions(rng: Rng, candidates: Candidates, count: 2 | 3): readonly [Question, ...Question[]] {
  const kinds: readonly Kind[] = count === 3 ? ["current", "voltage", "power"] : rng.pick(PAIRS);
  const used = new Set<PartId>();
  const questions = kinds.map((kind) => {
    const [first, ...rest] = candidates[kind].filter((part) => !used.has(part));
    if (first === undefined) throw new Error(`no part left to ask a ${kind} question about`);
    const part = rng.pick([first, ...rest]);
    used.add(part);
    return ASK[kind](part);
  });
  const [head, ...tail] = questions;
  if (head === undefined) throw new Error("no questions");
  return [head, ...tail];
}

// A layout in its natural directions: every control polarity and every asked direction as drawn.
export type Layout = {
  parts: readonly Part[];
  wires: readonly Wire[];
  mark: ControlMark;
  // The dependent source the mark controls.
  source: PartId;
  questions: readonly [Question, ...Question[]];
};

// Beyond easy, the drawing's directions vary without changing the circuit: the control part and
// its dependent source may be mirrored together, and an asked resistor may be reversed.
const MIRROR_CHANCE = 0.3;
const REVERSE_CHANCE = 0.3;

// A vcvs or vccs swaps its control ends with its output ends, so that mirrored together with its
// control part it still reads gain × the mark.
function swapped(part: Part): Part {
  switch (part.kind) {
    case "vcvs":
    case "vccs":
      return { ...part, a: part.b, b: part.a, controlA: part.controlB, controlB: part.controlA };
    case "resistor":
    case "voltageSource":
    case "currentSource":
    case "ccvs":
    case "cccs":
      return { ...part, a: part.b, b: part.a };
    default: {
      const _exhaustive: never = part;
      return _exhaustive;
    }
  }
}

export function draft(rng: Rng, difficulty: Difficulty, { parts, wires, mark, source, questions }: Layout): Draft {
  const flipped = new Set<PartId>();
  if (difficulty !== "easy") {
    if (rng.float() < MIRROR_CHANCE) flipped.add(mark.quantity.part).add(source);
    for (const { quantity } of questions) {
      if ((quantity.kind === "current" || quantity.kind === "voltage") && rng.float() < REVERSE_CHANCE) flipped.add(quantity.part);
    }
  }
  const varied = parts.map((part) => (flipped.has(part.id) ? swapped(part) : part));
  return { schematic: { circuit: { parts: varied }, wires, ground: bottom(0), controlMarks: [mark] }, questions };
}
