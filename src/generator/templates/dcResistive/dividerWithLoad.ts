import type { Part } from "../../../solver/circuit.ts";
import type { Difficulty, Draft, GridKey, Question, Rng, Template } from "../../model.ts";
import { gridKey } from "../../schematic.ts";
import { NARROW, REVERSE_CHANCE, WIDE, amps, flipped, mapNonEmpty, pickFrom, volts } from "./values.ts";
import type { NonEmpty, Resistor } from "./values.ts";

// A source on the left column, from (0,0) down to the grounded (0,3), feeds a divider and a load.
// A voltage divider is a string of resistors along the top rail, returned to ground by a wire
// down the right side, with the load hanging from a tap. A current divider splits the source
// current among columns, the last one fed through a series resistor on the top rail.
type Segment = readonly [GridKey, GridKey];
type Divider = {
  source: "voltage" | "current";
  // Each drawn from a to b the way its current flows. The last one is the load.
  resistors: readonly Segment[];
  wires: readonly Segment[];
  ohms: NonEmpty<number>;
};

const VOLTAGE: Divider = {
  source: "voltage",
  resistors: [
    ["0,0", "3,0"],
    ["3,0", "6,0"],
    ["3,0", "3,3"],
  ],
  wires: [
    ["6,0", "6,3"],
    ["0,3", "3,3"],
    ["3,3", "6,3"],
  ],
  ohms: NARROW,
};

const stringWithLoadAt = (tap: number): Divider => ({
  source: "voltage",
  resistors: [
    ["0,0", "3,0"],
    ["3,0", "6,0"],
    ["6,0", "9,0"],
    [gridKey(tap, 0), gridKey(tap, 3)],
  ],
  wires: [
    ["9,0", "9,3"],
    ["0,3", gridKey(tap, 3)],
    [gridKey(tap, 3), "9,3"],
  ],
  ohms: WIDE,
});

// A current source stays on the narrow range: up to 5 mA into at most 10 kΩ keeps every voltage under 50 V.
const CURRENT: Divider = {
  source: "current",
  resistors: [
    ["3,0", "3,3"],
    ["3,0", "6,0"],
    ["6,0", "6,3"],
  ],
  wires: [
    ["0,0", "3,0"],
    ["0,3", "3,3"],
    ["3,3", "6,3"],
  ],
  ohms: NARROW,
};

const CURRENT_THREE_WAY: Divider = {
  source: "current",
  resistors: [
    ["3,0", "3,3"],
    ["6,0", "6,3"],
    ["6,0", "9,0"],
    ["9,0", "9,3"],
  ],
  wires: [
    ["0,0", "3,0"],
    ["3,0", "6,0"],
    ["0,3", "3,3"],
    ["3,3", "6,3"],
    ["6,3", "9,3"],
  ],
  ohms: NARROW,
};

// Hard circuits are 9 units wide: at 6 units the drawing is taller, and three questions under it
// no longer fit half an A4 page at full size.
const DIVIDERS: Record<Difficulty, NonEmpty<Divider>> = {
  easy: [VOLTAGE],
  medium: [VOLTAGE, CURRENT],
  hard: [stringWithLoadAt(3), stringWithLoadAt(6), CURRENT_THREE_WAY],
};

// The load's voltage or current comes first, then another resistor's, then the source's power.
type Ask = "load" | "other" | "power";
const ASKS: Record<Difficulty, NonEmpty<NonEmpty<Ask>>> = {
  easy: [["load"]],
  medium: [
    ["load", "other"],
    ["load", "power"],
  ],
  hard: [["load", "other", "power"]],
};

const TOP: GridKey = "0,0";
const GROUND: GridKey = "0,3";

function build(rng: Rng, difficulty: Difficulty): Draft {
  const divider = rng.pick(DIVIDERS[difficulty]);
  const source: Part =
    divider.source === "voltage"
      ? { kind: "voltageSource", id: "V1", a: TOP, b: GROUND, volts: volts(rng) }
      : { kind: "currentSource", id: "I1", a: GROUND, b: TOP, amps: amps(rng) };
  const resistors: Resistor[] = divider.resistors.map(([a, b], k) => ({ kind: "resistor", id: `R${k + 1}`, a, b, ohms: rng.pick(divider.ohms) }));
  const load = resistors.at(-1);
  if (load === undefined) throw new Error("every divider has a load");
  const other = pickFrom(rng, resistors.slice(0, -1));

  const questions = mapNonEmpty(rng.pick(ASKS[difficulty]), (ask): Question => {
    switch (ask) {
      case "load":
        return rng.pick<Question>([
          { label: { main: "v", sub: "o" }, quantity: { kind: "voltage", part: load.id } },
          { label: { main: "i", sub: "L" }, quantity: { kind: "current", part: load.id } },
        ]);
      case "other":
        return rng.pick<Question>([
          { label: { main: "v", sub: "x" }, quantity: { kind: "voltage", part: other.id } },
          { label: { main: "i", sub: "x" }, quantity: { kind: "current", part: other.id } },
        ]);
      case "power": {
        // The lone source always delivers power, so asking what it absorbs reverses the answer's sign.
        const asked = rng.float() < REVERSE_CHANCE[difficulty] ? "absorbed" : "delivered";
        return { label: { main: "p", sub: "s" }, quantity: { kind: "power", part: source.id, sense: asked } };
      }
      default: {
        const _exhaustive: never = ask;
        return _exhaustive;
      }
    }
  });
  const reversed = new Set(
    questions
      .map(({ quantity }) => quantity)
      .filter((q) => q.kind === "current" || q.kind === "voltage")
      .filter(() => rng.float() < REVERSE_CHANCE[difficulty])
      .map((q) => q.part),
  );
  const parts = resistors.map((r) => (reversed.has(r.id) ? flipped(r) : r));
  return { schematic: { circuit: { parts: [source, ...parts] }, wires: divider.wires, ground: GROUND, controlMarks: [] }, questions };
}

export const dividerWithLoad: Template = { id: "dividerWithLoad", topic: "dcResistive", build };
