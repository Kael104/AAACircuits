import type { Part } from "../../../solver/circuit.ts";
import type { Difficulty, GridKey, Label, Port, Quantity, Question, Rng, Schematic, Template } from "../../model.ts";
import { gridKey, pointOf } from "../../schematic.ts";

// A network drawn left to right between a top rail and a grounded bottom rail, ending in the port
// on the right. It starts with a source column at the left edge. A series part sits on the top
// rail; a shunt part spans the two rails.
type SourceColumn = "shuntV" | "shuntI";
export type Section = SourceColumn | "shuntR" | "seriesR" | "seriesV";
export type Network = readonly [SourceColumn, ...Section[]];

type PortQuantity = Extract<Quantity, { port: Port }>["kind"];
export type Asked = readonly [PortQuantity, ...PortQuantity[]];

type Choices<T> = Record<Difficulty, readonly [T, ...T[]]>;

type DrawnPart = Extract<Part, { kind: "resistor" | "voltageSource" | "currentSource" }>;
type Unnamed = { [K in DrawnPart["kind"]]: Omit<Extract<DrawnPart, { kind: K }>, "id"> }[DrawnPart["kind"]];

const LETTER: Record<DrawnPart["kind"], string> = { resistor: "R", voltageSource: "V", currentSource: "I" };

const LABELS: Record<PortQuantity, Label> = {
  theveninVoltage: { main: "V", sub: "Th" },
  theveninResistance: { main: "R", sub: "Th" },
  nortonCurrent: { main: "I", sub: "N" },
  maxPower: { main: "P", sub: "max" },
};

const OHMS: readonly [number, ...number[]] = [1000, 1200, 1500, 1800, 2200, 2700, 3300, 3900, 4700, 5600, 6800, 8200, 10000];

const RAIL_GAP = 3;
const SECTION_WIDTH = 3;
// A shunt's labels sit on its right, so the port stands further off a shunt than off a series part.
const STUB = { afterSeries: 1, afterShunt: 2 };

// A source aids when its + or its arrow faces the top rail and the port, which raises v(top) − v(bottom)
// there. Easy networks keep every source aiding and terminal a on top, so their answers are positive.
const FLIP_CHANCE: Record<Difficulty, number> = { easy: 0, medium: 0.3, hard: 0.3 };
const MIRROR_CHANCE = 0.25;

const top = (x: number): GridKey => gridKey(x, 0);
const bottom = (x: number): GridKey => gridKey(x, RAIL_GAP);

function drawNetwork(rng: Rng, network: Network, difficulty: Difficulty): { schematic: Schematic; port: Port } {
  const parts: Unnamed[] = [];
  const wires: (readonly [GridKey, GridKey])[] = [];
  // Ends listed aiding, plus side first; a flipped source swaps them.
  const ends = (plus: GridKey, minus: GridKey) => (rng.float() < FLIP_CHANCE[difficulty] ? { a: minus, b: plus } : { a: plus, b: minus });
  let x = 0;
  let columnTaken = false;
  let lastBottom = 0;
  for (const section of network) {
    if (section === "seriesR" || section === "seriesV") {
      const [left, right] = [top(x), top(x + SECTION_WIDTH)];
      parts.push(
        section === "seriesR"
          ? { kind: "resistor", a: left, b: right, ohms: rng.pick(OHMS) }
          : { kind: "voltageSource", ...ends(right, left), volts: rng.int(5, 24) },
      );
      x += SECTION_WIDTH;
      columnTaken = false;
      continue;
    }
    if (columnTaken) {
      wires.push([top(x), top(x + SECTION_WIDTH)]);
      x += SECTION_WIDTH;
    }
    if (x > lastBottom) wires.push([bottom(lastBottom), bottom(x)]);
    lastBottom = x;
    columnTaken = true;
    switch (section) {
      case "shuntR":
        parts.push({ kind: "resistor", a: top(x), b: bottom(x), ohms: rng.pick(OHMS) });
        break;
      case "shuntV":
        parts.push({ kind: "voltageSource", ...ends(top(x), bottom(x)), volts: rng.int(5, 24) });
        break;
      case "shuntI":
        parts.push({ kind: "currentSource", ...ends(bottom(x), top(x)), amps: rng.int(1, 5) / 1000 });
        break;
      default: {
        const _exhaustive: never = section;
        return _exhaustive;
      }
    }
  }
  const end = x + (columnTaken ? STUB.afterShunt : STUB.afterSeries);
  wires.push([top(x), top(end)], [bottom(lastBottom), bottom(end)]);
  const port = rng.float() < FLIP_CHANCE[difficulty] ? { a: bottom(end), b: top(end) } : { a: top(end), b: bottom(end) };
  const mirrored = rng.float() < MIRROR_CHANCE;
  const place = (key: string): GridKey => {
    const p = pointOf(key);
    return gridKey(mirrored ? end - p.x : p.x, p.y);
  };
  // Numbered in drawn order, left to right, whichever side the port is on.
  const counts = new Map<string, number>();
  const named = (mirrored ? [...parts].reverse() : parts).map((part): DrawnPart => {
    const letter = LETTER[part.kind];
    const n = (counts.get(letter) ?? 0) + 1;
    counts.set(letter, n);
    return { ...part, id: `${letter}${n}`, a: place(part.a), b: place(part.b) };
  });
  return {
    schematic: {
      circuit: { parts: named },
      wires: wires.map(([p, q]) => [place(p), place(q)]),
      ground: place(bottom(0)),
      controlMarks: [],
    },
    port: { a: place(port.a), b: place(port.b) },
  };
}

// A template that draws one of its networks for the difficulty and asks one of its question sets
// about the network's port.
export function networkTemplate(id: string, networks: Choices<Network>, asked: Choices<Asked>): Template {
  return {
    id,
    topic: "thevenin",
    build(rng, difficulty) {
      const { schematic, port } = drawNetwork(rng, rng.pick(networks[difficulty]), difficulty);
      const ask = (kind: PortQuantity): Question => ({ label: LABELS[kind], quantity: { kind, port } });
      const [first, ...rest] = rng.pick(asked[difficulty]);
      return { schematic, questions: [ask(first), ...rest.map(ask)] };
    },
  };
}
