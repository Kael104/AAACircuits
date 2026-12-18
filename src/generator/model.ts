import type { Circuit, PartId } from "../solver/circuit.ts";

export type Topic = "dcResistive" | "nodalMesh" | "thevenin" | "dependentSources";
export type Difficulty = "easy" | "medium" | "hard";

// An unsigned 32-bit integer.
export type Seed = number;

export type Rng = {
  // Uniform in [0, 1).
  float(): number;
  // Uniform integer in [lo, hi], both inclusive.
  int(lo: number, hi: number): number;
  pick<T>(items: readonly [T, ...T[]]): T;
};

// A point on the drawing grid, written "x,y" in whole grid units, y growing downward.
export type GridKey = `${number},${number}`;

// The drawing is the source of truth for the circuit's connectivity.
// The circuit's node ids are grid points. Each part is drawn as a straight horizontal or
// vertical segment from its `a` point to its `b` point. Wires join grid points into one node.
// `ground` is where the ground symbol is drawn; its node is the reference node.
// `controlMarks` names what each dependent source depends on, drawn on the schematic so the
// source's value can read "2iₓ" or "0.5vₓ". Each dependent source has exactly one matching mark:
// a cccs/ccvs a current mark on its controlPart; a vcvs/vccs a voltage mark on a part whose
// a and b nodes are its controlA and controlB.
export type Schematic = {
  circuit: Circuit;
  wires: readonly (readonly [GridKey, GridKey])[];
  ground: GridKey;
  controlMarks: readonly ControlMark[];
};

// A typeset name such as R₁ or iₓ: `main` in normal text, `sub` drawn smaller and lowered.
export type Label = { main: string; sub?: string };

// A pair of open terminals drawn as small circles labelled "a" and "b". The network is seen
// from these terminals with nothing connected across them.
export type Port = { a: GridKey; b: GridKey };

export type Quantity =
  // Current through the part from its `a` point to its `b` point, drawn as an arrow a → b.
  | { kind: "current"; part: PartId }
  // v(a) − v(b), drawn with + at a and − at b.
  | { kind: "voltage"; part: PartId }
  | { kind: "power"; part: PartId; sense: "absorbed" | "delivered" }
  // Voltage of a grid point's node relative to ground, drawn as a labelled dot.
  | { kind: "nodeVoltage"; node: GridKey }
  // Open-circuit v(a) − v(b).
  | { kind: "theveninVoltage"; port: Port }
  | { kind: "theveninResistance"; port: Port }
  // Current from a to b through a short placed across the port.
  | { kind: "nortonCurrent"; port: Port }
  // The most power any load resistor across the port can absorb: V_th² / (4 R_th).
  | { kind: "maxPower"; port: Port };

export type ControlMark = { label: Label; quantity: Extract<Quantity, { kind: "current" | "voltage" }> };

export type Unit = "A" | "V" | "W" | "Ω";

export type Question = { label: Label; quantity: Quantity };

export type Draft = { schematic: Schematic; questions: readonly [Question, ...Question[]] };

export type Template = {
  id: string;
  topic: Topic;
  build(rng: Rng, difficulty: Difficulty): Draft;
};

export type Answer = { question: Question; value: number; unit: Unit };

export type Problem = {
  topic: Topic;
  templateId: string;
  seed: Seed;
  difficulty: Difficulty;
  schematic: Schematic;
  answers: readonly [Answer, ...Answer[]];
};

// Everything needed to rebuild a worksheet exactly; it round-trips through the page URL.
export type WorksheetSpec = {
  version: 1;
  difficulty: Difficulty;
  topics: readonly [Topic, ...Topic[]];
  // One seed per problem, 1 to 10 of them. Problem i uses topics[i % topics.length].
  seeds: readonly Seed[];
};
