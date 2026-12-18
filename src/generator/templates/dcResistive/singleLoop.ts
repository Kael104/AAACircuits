import type { Part } from "../../../solver/circuit.ts";
import type { Difficulty, Draft, GridKey, Question, Rng, Template } from "../../model.ts";
import { gridKey } from "../../schematic.ts";
import { NARROW, REVERSE_CHANCE, VOLTS, WIDE, flipped, mapNonEmpty, pickFrom, sense, shuffle, strengths } from "./values.ts";
import type { NonEmpty, Resistor } from "./values.ts";

// One loop drawn as a rectangle and walked clockwise: up its left side, along the top, down its
// right side. Each slot of the walk holds a voltage source, a resistor or a plain wire, and V1
// holds the left side. The bottom rail is always a wire, since a label below it would run into
// the question text.
type Slot = { from: GridKey; to: GridKey };
type Loop = {
  sections: number;
  // Source and resistor counts to pick from.
  counts: NonEmpty<readonly [number, number]>;
  ohms: NonEmpty<number>;
};
type Ask = "current" | "voltage" | "power";
type VoltageSource = Extract<Part, { kind: "voltageSource" }>;

// Hard loops are 9 units wide: at 6 units the drawing is taller, and three questions under it no
// longer fit half an A4 page at full size.
const LOOPS: Record<Difficulty, Loop> = {
  easy: { sections: 2, counts: [[2, 2]], ohms: NARROW },
  medium: { sections: 3, counts: [[2, 2]], ohms: NARROW },
  hard: {
    sections: 3,
    counts: [
      [3, 2],
      [2, 3],
    ],
    ohms: WIDE,
  },
};

// Power comes last, so the k-th ask is about the k-th asked resistor.
const ASKS: Record<Difficulty, NonEmpty<NonEmpty<Ask>>> = {
  easy: [["current"], ["voltage"]],
  medium: [
    ["current", "voltage"],
    ["current", "power"],
    ["voltage", "power"],
  ],
  hard: [["current", "voltage", "power"]],
};

const HEIGHT = 3;
const SECTION = 3;

// Sources and resistors in walk order, and the wires left over, the bottom rail among them.
function place(rng: Rng, loop: Loop): { sources: Slot[]; resistors: Slot[]; wires: [GridKey, GridKey][] } {
  const width = loop.sections * SECTION;
  const columns = Array.from({ length: loop.sections }, (_, k) => k * SECTION);
  const left: Slot = { from: gridKey(0, HEIGHT), to: gridKey(0, 0) };
  const rest: Slot[] = [
    ...columns.map((x) => ({ from: gridKey(x, 0), to: gridKey(x + SECTION, 0) })),
    { from: gridKey(width, 0), to: gridKey(width, HEIGHT) },
  ];
  const [sourceCount, resistorCount] = rng.pick(loop.counts);
  const shuffled = shuffle(rng, rest);
  const sources = new Set([left, ...shuffled.slice(0, sourceCount - 1)]);
  const resistors = new Set(shuffled.slice(sourceCount - 1, sourceCount - 1 + resistorCount));
  const walk = [left, ...rest];
  return {
    sources: walk.filter((s) => sources.has(s)),
    resistors: walk.filter((s) => resistors.has(s)),
    wires: [
      ...walk.filter((s) => !sources.has(s) && !resistors.has(s)).map((s): [GridKey, GridKey] => [s.from, s.to]),
      [gridKey(width, HEIGHT), gridKey(0, HEIGHT)],
    ],
  };
}

function build(rng: Rng, difficulty: Difficulty): Draft {
  const loop = LOOPS[difficulty];
  const slots = place(rng, loop);
  // A source pushes current clockwise, with a positive strength, when its + end is the end the walk
  // reaches second.
  const pushes = strengths(rng, difficulty, slots.sources, VOLTS);
  const sources = pushes.map(({ source: slot, strength }, k): VoltageSource => {
    const source: VoltageSource = { kind: "voltageSource", id: `V${k + 1}`, a: slot.from, b: slot.to, volts: Math.abs(strength) };
    return strength > 0 ? flipped(source) : source;
  });
  const clockwise = pushes.reduce((emf, p) => emf + p.strength, 0) > 0;
  const resistors: Resistor[] = slots.resistors.map((slot, k) => ({
    kind: "resistor",
    id: `R${k + 1}`,
    a: slot.from,
    b: slot.to,
    ohms: rng.pick(loop.ohms),
  }));

  const askedResistors = shuffle(rng, resistors);
  const source = pickFrom(rng, sources);
  const questions = mapNonEmpty(rng.pick(ASKS[difficulty]), (ask, k): Question => {
    const resistor = askedResistors[k];
    switch (ask) {
      case "current":
        if (resistor === undefined) throw new Error(`no resistor for ask ${k}`);
        return { label: { main: "i" }, quantity: { kind: "current", part: resistor.id } };
      case "voltage":
        if (resistor === undefined) throw new Error(`no resistor for ask ${k}`);
        return { label: { main: "v", sub: "x" }, quantity: { kind: "voltage", part: resistor.id } };
      case "power":
        return { label: { main: "p", sub: "s" }, quantity: { kind: "power", part: source.id, sense: sense(rng) } };
      default: {
        const _exhaustive: never = ask;
        return _exhaustive;
      }
    }
  });
  // Resistors are drawn clockwise. An asked one turns to follow the current unless medium or hard
  // reverses it: it turns when exactly one of "counterclockwise" and "reversed" holds.
  const turned = new Set(
    questions
      .map(({ quantity }) => quantity)
      .filter((q) => q.kind === "current" || q.kind === "voltage")
      .filter(() => (rng.float() < REVERSE_CHANCE[difficulty]) === clockwise)
      .map((q) => q.part),
  );
  const parts = resistors.map((r) => (turned.has(r.id) ? flipped(r) : r));
  return { schematic: { circuit: { parts: [...sources, ...parts] }, wires: slots.wires, ground: gridKey(0, HEIGHT), controlMarks: [] }, questions };
}

export const singleLoop: Template = { id: "singleLoop", topic: "dcResistive", build };
