import type { Part } from "../../../solver/circuit.ts";
import type { Difficulty, Draft, GridKey, Question, Rng, Template } from "../../model.ts";
import { gridKey } from "../../schematic.ts";
import { MILLIAMPS, REVERSE_CHANCE, e12, flipped, mapNonEmpty, pickFrom, sense, shuffle, strengths } from "./values.ts";
import type { NonEmpty, Resistor } from "./values.ts";

// Current sources and resistors, each a column between a top rail and a grounded bottom rail.
// Four columns 3 units apart fill the 10-unit width, so no circuit has more than four.
type Branch = "source" | "resistor";
type Column = Branch | "askedResistor";
type Ask = "nodeVoltage" | "current" | "power";
type CurrentSource = Extract<Part, { kind: "currentSource" }>;

const BRANCHES: Record<Difficulty, NonEmpty<readonly Branch[]>> = {
  easy: [["source", "source", "resistor"]],
  medium: [["source", "source", "resistor", "resistor"]],
  hard: [
    ["source", "source", "source", "resistor"],
    ["source", "source", "resistor", "resistor"],
  ],
};

const ASKS: Record<Difficulty, NonEmpty<NonEmpty<Ask>>> = {
  easy: [["nodeVoltage"], ["current"]],
  medium: [
    ["nodeVoltage", "current"],
    ["nodeVoltage", "power"],
    ["current", "power"],
  ],
  hard: [["nodeVoltage", "current", "power"]],
};

// Sources never all point one way past easy, so at most 10 mA nets into at most 4.7 kΩ: under 50 V.
const OHMS = e12(1000, 4700);

const RAIL_GAP = 3;
const COLUMN_GAP = 3;

const top = (x: number): GridKey => gridKey(x, 0);
const bottom = (x: number): GridKey => gridKey(x, RAIL_GAP);

// A current mark sits left of its resistor, where a current source's label would crowd it, so an
// asked resistor goes first or right after another resistor.
function arrange(rng: Rng, branches: readonly Branch[], askCurrent: boolean): Column[] {
  const shuffled = shuffle(rng, branches);
  if (!askCurrent) return shuffled;
  const others = shuffled.filter((_, k) => k !== shuffled.indexOf("resistor"));
  const spots = [0, ...others.flatMap((branch, k) => (branch === "resistor" ? [k + 1] : []))];
  const at = pickFrom(rng, spots);
  return [...others.slice(0, at), "askedResistor", ...others.slice(at)];
}

function build(rng: Rng, difficulty: Difficulty): Draft {
  const asks = rng.pick(ASKS[difficulty]);
  const columns = arrange(rng, rng.pick(BRANCHES[difficulty]), asks.includes("current")).map((column, k) => ({ column, x: k * COLUMN_GAP }));
  // A source drawn upward, with a positive strength, pushes current into the top node.
  const pushes = strengths(rng, difficulty, columns.filter((c) => c.column === "source"), MILLIAMPS);
  const net = pushes.reduce((sum, p) => sum + p.strength, 0);
  // Easy keeps the top node positive. Medium and hard sometimes turn every source around.
  const turned = (net < 0) !== (rng.float() < REVERSE_CHANCE[difficulty]);
  const positive = (net < 0) === turned;
  const sources: CurrentSource[] = pushes.map(({ source: { x }, strength }, k) => {
    const source: CurrentSource = { kind: "currentSource", id: `I${k + 1}`, a: bottom(x), b: top(x), amps: Math.abs(strength) / 1000 };
    return (strength > 0) === turned ? flipped(source) : source;
  });
  // Resistors are drawn downward. The asked one turns to follow the current unless medium or hard
  // reverses it: it turns when exactly one of "the top node is negative" and "reversed" holds.
  const resistors = columns
    .filter((c) => c.column !== "source")
    .map(({ column, x }, k) => {
      const resistor: Resistor = { kind: "resistor", id: `R${k + 1}`, a: top(x), b: bottom(x), ohms: rng.pick(OHMS) };
      const asked = column === "askedResistor";
      const turn = asked && positive === (rng.float() < REVERSE_CHANCE[difficulty]);
      return { part: turn ? flipped(resistor) : resistor, asked };
    });
  const asked = resistors.find((r) => r.asked)?.part;

  const marked = top(pickFrom(rng, columns).x);
  const source = pickFrom(rng, sources);
  const questions = mapNonEmpty(asks, (ask): Question => {
    switch (ask) {
      case "nodeVoltage":
        return { label: { main: "v" }, quantity: { kind: "nodeVoltage", node: marked } };
      case "current":
        if (asked === undefined) throw new Error("a current question has an asked resistor");
        return { label: { main: "i", sub: "x" }, quantity: { kind: "current", part: asked.id } };
      case "power":
        return { label: { main: "p", sub: "s" }, quantity: { kind: "power", part: source.id, sense: sense(rng) } };
      default: {
        const _exhaustive: never = ask;
        return _exhaustive;
      }
    }
  });

  const wires = columns.slice(1).flatMap(({ x }): (readonly [GridKey, GridKey])[] => [
    [top(x - COLUMN_GAP), top(x)],
    [bottom(x - COLUMN_GAP), bottom(x)],
  ]);
  return { schematic: { circuit: { parts: [...sources, ...resistors.map((r) => r.part)] }, wires, ground: bottom(0), controlMarks: [] }, questions };
}

export const singleNodePair: Template = { id: "singleNodePair", topic: "dcResistive", build };
