import type { Part, PartId } from "../../../solver/circuit.ts";
import type { Difficulty, Draft, GridKey, Question, Rng, Template } from "../../model.ts";
import { gridKey } from "../../schematic.ts";

// A source on the left feeds a ladder drawn left to right between a top rail and a grounded
// bottom rail. A series section is a resistor on the top rail; a shunt section spans the rails.
type Section = "series" | "shunt";
type Ladder = {
  source: "voltage" | "current";
  sections: readonly Section[];
  ohms: readonly [number, ...number[]];
};
type Resistor = Extract<Part, { kind: "resistor" }>;

const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];

function e12(lo: number, hi: number): readonly [number, ...number[]] {
  const [first, ...rest] = [1, 10, 100, 1000, 10000]
    .flatMap((decade) => E12.map((m) => m * decade))
    .filter((ohms) => ohms >= lo && ohms <= hi);
  if (first === undefined) throw new Error(`no E12 value between ${lo} and ${hi}`);
  return [first, ...rest];
}

const NARROW = e12(1000, 10000);
const WIDE = e12(470, 47000);

// A current source stays on the narrow range: up to 5 mA into at most 10 kΩ keeps every voltage under 50 V.
const LADDERS: Record<Difficulty, readonly [Ladder, ...Ladder[]]> = {
  easy: [{ source: "voltage", sections: ["series", "shunt", "shunt"], ohms: NARROW }],
  medium: [
    { source: "voltage", sections: ["series", "shunt", "series", "shunt"], ohms: NARROW },
    { source: "voltage", sections: ["series", "shunt", "shunt", "shunt"], ohms: NARROW },
  ],
  hard: [
    { source: "voltage", sections: ["series", "shunt", "series", "shunt", "shunt"], ohms: WIDE },
    { source: "voltage", sections: ["series", "shunt", "shunt", "series", "shunt"], ohms: WIDE },
    { source: "current", sections: ["shunt", "series", "shunt", "shunt"], ohms: NARROW },
    { source: "current", sections: ["shunt", "series", "shunt", "series", "shunt"], ohms: NARROW },
  ],
};

// Easy problems keep the natural direction, so a beginner's answers come out positive.
const REVERSE_CHANCE: Record<Difficulty, number> = { easy: 0, medium: 0.3, hard: 0.3 };

const RAIL_GAP = 3;
const SECTION_WIDTH = 3;

const top = (x: number): GridKey => gridKey(x, 0);
const bottom = (x: number): GridKey => gridKey(x, RAIL_GAP);

const currentThrough = (part: PartId): Question => ({ label: { main: "i", sub: "x" }, quantity: { kind: "current", part } });
const voltageAcross = (part: PartId): Question => ({ label: { main: "v", sub: "o" }, quantity: { kind: "voltage", part } });
const powerDeliveredBy = (part: PartId): Question => ({
  label: { main: "p", sub: "s" },
  quantity: { kind: "power", part, sense: "delivered" },
});

function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  return items
    .map((item) => ({ item, key: rng.float() }))
    .sort((p, q) => p.key - q.key)
    .map(({ item }) => item);
}

// Resistors point the way current naturally flows: a on the left of the top rail, a at the top of a shunt.
function drawLadder(rng: Rng, ladder: Ladder): { resistors: Resistor[]; wires: (readonly [GridKey, GridKey])[] } {
  const resistors: Resistor[] = [];
  const wires: (readonly [GridKey, GridKey])[] = [];
  let x = 0;
  let columnTaken = true;
  let lastBottom = 0;
  for (const section of ladder.sections) {
    const id = `R${resistors.length + 1}`;
    const ohms = rng.pick(ladder.ohms);
    if (section === "series") {
      resistors.push({ kind: "resistor", id, a: top(x), b: top(x + SECTION_WIDTH), ohms });
      x += SECTION_WIDTH;
      columnTaken = false;
      continue;
    }
    if (columnTaken) {
      wires.push([top(x), top(x + SECTION_WIDTH)]);
      x += SECTION_WIDTH;
    }
    resistors.push({ kind: "resistor", id, a: top(x), b: bottom(x), ohms });
    wires.push([bottom(lastBottom), bottom(x)]);
    lastBottom = x;
    columnTaken = true;
  }
  return { resistors, wires };
}

function build(rng: Rng, difficulty: Difficulty): Draft {
  const ladder = rng.pick(LADDERS[difficulty]);
  const source: Part =
    ladder.source === "voltage"
      ? { kind: "voltageSource", id: "V1", a: top(0), b: bottom(0), volts: rng.int(5, 24) }
      : { kind: "currentSource", id: "I1", a: bottom(0), b: top(0), amps: rng.int(1, 5) / 1000 };
  const { resistors, wires } = drawLadder(rng, ladder);
  const [first, second] = shuffle(rng, resistors);
  if (first === undefined || second === undefined) throw new Error("every ladder has at least two resistors");

  const questions = ((): readonly [Question, ...Question[]] => {
    switch (difficulty) {
      case "easy":
        return [rng.pick([currentThrough, voltageAcross])(first.id)];
      case "medium":
        return [currentThrough(first.id), voltageAcross(second.id)];
      case "hard":
        return [currentThrough(first.id), voltageAcross(second.id), powerDeliveredBy(source.id)];
      default: {
        const _exhaustive: never = difficulty;
        return _exhaustive;
      }
    }
  })();
  const reversed = new Set(
    questions
      .map(({ quantity }) => quantity)
      .filter((q) => q.kind === "current" || q.kind === "voltage")
      .filter(() => rng.float() < REVERSE_CHANCE[difficulty])
      .map((q) => q.part),
  );
  const parts = resistors.map((r) => (reversed.has(r.id) ? { ...r, a: r.b, b: r.a } : r));
  return { schematic: { circuit: { parts: [source, ...parts] }, wires, ground: bottom(0), controlMarks: [] }, questions };
}

export const seriesParallel: Template = { id: "seriesParallel", topic: "dcResistive", build };
