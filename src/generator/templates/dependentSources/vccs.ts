import type { Part } from "../../../solver/circuit.ts";
import type { Difficulty, Draft, Rng, Template } from "../../model.ts";
import type { Resistor } from "./shared.ts";
import {
  PORT,
  bottom,
  chain,
  currentThrough,
  draft,
  pickQuestions,
  portQuestions,
  resistor,
  siemensGain,
  top,
  voltageAcross,
  voltageMark,
  voltageSource,
} from "./shared.ts";

// One node. With vₓ across R1, G1 pushes current into the node; with vₓ across R2, G1 draws it out.
//
// V1 ─ R1 ─┬────┐
//  │       R2   G1   (R2 and G1 in either column)
//  └───────┴────┘
function node(rng: Rng): Draft {
  const [shuntX, sourceX] = rng.pick<readonly [number, number]>([
    [3, 6],
    [6, 3],
  ]);
  const r1 = resistor(rng, "R1", top(0), top(3));
  const r2 = resistor(rng, "R2", top(shuntX), bottom(shuntX));
  const [control, asked] = rng.pick<readonly [Resistor, Resistor]>([
    [r1, r2],
    [r2, r1],
  ]);
  const [a, b] = control === r1 ? [bottom(sourceX), top(sourceX)] : [top(sourceX), bottom(sourceX)];
  const g1: Part = { kind: "vccs", id: "G1", a, b, controlA: control.a, controlB: control.b, gain: siemensGain(rng) };
  return draft(rng, "easy", {
    parts: [voltageSource(rng), r1, ...(shuntX < sourceX ? [r2, g1] : [g1, r2])],
    wires: [[top(3), top(6)], ...chain(bottom(0), bottom(3), bottom(6))],
    mark: voltageMark(control.id),
    source: g1.id,
    questions: [rng.pick([currentThrough, voltageAcross])(asked.id)],
  });
}

// G1 carries a current set by one side of the ladder into the other: out of the R2 node when vₓ
// is across R2, into the R1 node when vₓ is across R1.
//
// V1 ─ R1 ─┬─ G1 ─┐
//  │       R2     R3
//  └───────┴──────┘
function transconductance(rng: Rng): Draft {
  const r1 = resistor(rng, "R1", top(0), top(3));
  const r2 = resistor(rng, "R2", top(3), bottom(3));
  const acrossR2 = rng.float() < 0.5;
  const control = acrossR2 ? r2 : r1;
  const [a, b] = acrossR2 ? [top(3), top(6)] : [top(6), top(3)];
  const g1: Part = { kind: "vccs", id: "G1", a, b, controlA: control.a, controlB: control.b, gain: siemensGain(rng) };
  const asked = acrossR2 ? ["R1", "R3"] : ["R2", "R3"];
  return draft(rng, "medium", {
    parts: [voltageSource(rng), r1, r2, g1, resistor(rng, "R3", top(6), bottom(6))],
    wires: chain(bottom(0), bottom(3), bottom(6)),
    mark: voltageMark(control.id),
    source: g1.id,
    questions: pickQuestions(rng, { current: asked, voltage: asked, power: acrossR2 ? ["V1"] : ["G1", "V1"] }, 2),
  });
}

// G1 adds g·vₓ to the current R3 brings into the far node. With terminals a and b open no current
// leaves that node, so vₓ = 0 and V_Th is the R1–R2 divider's output.
//
// V1 ─ R1 ─┬─ R3 ─┬─ R4 ─┬           V1 ─ R1 ─┬─ R3 ─┬─ R4 ── o a
//  │       R2     G1     R5     or     │       R2     G1
//  └───────┴──────┴──────┘             └───────┴──────┴─────── o b
function feedback(rng: Rng): Draft {
  const r3 = resistor(rng, "R3", top(3), top(6));
  const g1: Part = { kind: "vccs", id: "G1", a: bottom(6), b: top(6), controlA: r3.a, controlB: r3.b, gain: siemensGain(rng) };
  const parts: Part[] = [
    voltageSource(rng),
    resistor(rng, "R1", top(0), top(3)),
    resistor(rng, "R2", top(3), bottom(3)),
    r3,
    g1,
    resistor(rng, "R4", top(6), top(9)),
  ];
  const shared = { mark: voltageMark(r3.id), source: g1.id };
  if (rng.float() < 0.5) {
    return draft(rng, "hard", {
      ...shared,
      parts,
      wires: [...chain(bottom(0), bottom(3), bottom(6), PORT.b), [top(9), PORT.a]],
      questions: portQuestions(rng),
    });
  }
  const outside = ["R1", "R2", "R4", "R5"];
  return draft(rng, "hard", {
    ...shared,
    parts: [...parts, resistor(rng, "R5", top(9), bottom(9))],
    wires: chain(bottom(0), bottom(3), bottom(6), bottom(9)),
    questions: pickQuestions(rng, { current: outside, voltage: outside, power: ["G1", "V1"] }, 3),
  });
}

const BUILDERS: Record<Difficulty, (rng: Rng) => Draft> = { easy: node, medium: transconductance, hard: feedback };

export const vccs: Template = { id: "vccs", topic: "dependentSources", build: (rng, difficulty) => BUILDERS[difficulty](rng) };
