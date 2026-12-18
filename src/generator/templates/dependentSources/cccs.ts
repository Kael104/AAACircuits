import type { Part } from "../../../solver/circuit.ts";
import type { Difficulty, Draft, Rng, Template } from "../../model.ts";
import type { Resistor } from "./shared.ts";
import {
  PORT,
  bottom,
  chain,
  currentMark,
  currentThrough,
  draft,
  pickQuestions,
  portQuestions,
  ratioGain,
  resistor,
  top,
  voltageAcross,
  voltageSource,
} from "./shared.ts";

// I1 feeds R1, R2 and F1 in parallel. F1 draws β·iₓ down, so the node sits at I1 / (G1 + G2 + β·Gₓ).
//
// ┌──┬──┬──┐
// I1 R1 R2 F1   (F1 in any of the three columns)
// └──┴──┴──┘
function parallel(rng: Rng): Draft {
  const [r1x, r2x, sourceX] = rng.pick<readonly [number, number, number]>([
    [6, 9, 3],
    [3, 9, 6],
    [3, 6, 9],
  ]);
  const r1 = resistor(rng, "R1", top(r1x), bottom(r1x));
  const r2 = resistor(rng, "R2", top(r2x), bottom(r2x));
  const [control, asked] = rng.pick<readonly [Resistor, Resistor]>([
    [r1, r2],
    [r2, r1],
  ]);
  const f1: Part = { kind: "cccs", id: "F1", a: top(sourceX), b: bottom(sourceX), controlPart: control.id, gain: ratioGain(rng) };
  const i1: Part = { kind: "currentSource", id: "I1", a: bottom(0), b: top(0), amps: rng.int(1, 5) / 1000 };
  return draft(rng, "easy", {
    parts: [i1, r1, r2, f1],
    wires: [...chain(top(0), top(3), top(6), top(9)), ...chain(bottom(0), bottom(3), bottom(6), bottom(9))],
    mark: currentMark(control.id),
    source: f1.id,
    questions: [rng.pick([currentThrough, voltageAcross])(asked.id)],
  });
}

// F1 sends β·iₓ back through R3 into the R2 node, with iₓ the current V1 drives through R1.
//
// V1 ─ R1 ─┬─ R3 ─┐
//  │       R2     F1
//  └───────┴──────┘
function returned(rng: Rng): Draft {
  const r1 = resistor(rng, "R1", top(0), top(3));
  const f1: Part = { kind: "cccs", id: "F1", a: bottom(6), b: top(6), controlPart: r1.id, gain: ratioGain(rng) };
  const asked = ["R2", "R3"];
  return draft(rng, "medium", {
    parts: [voltageSource(rng), r1, resistor(rng, "R2", top(3), bottom(3)), resistor(rng, "R3", top(6), top(3)), f1],
    wires: chain(bottom(0), bottom(3), bottom(6)),
    mark: currentMark(r1.id),
    source: f1.id,
    questions: pickQuestions(rng, { current: asked, voltage: asked, power: ["F1", "V1"] }, 2),
  });
}

// F1 draws β·iₓ from the near node, with iₓ the current R2 carries on toward the terminals, so
// R1 carries (1 + β)·iₓ. The ladder ends in R5 or in terminals a and b.
//
// V1 ─ R1 ─┬─ R2 ─┬─ R4 ─┬           V1 ─ R1 ─┬─ R2 ─┬─ R4 ── o a
//  │       F1     R3     R5     or     │       F1     R3
//  └───────┴──────┴──────┘             └───────┴──────┴─────── o b
function drawnAhead(rng: Rng): Draft {
  const r2 = resistor(rng, "R2", top(3), top(6));
  const f1: Part = { kind: "cccs", id: "F1", a: top(3), b: bottom(3), controlPart: r2.id, gain: ratioGain(rng) };
  const parts: Part[] = [
    voltageSource(rng),
    resistor(rng, "R1", top(0), top(3)),
    f1,
    r2,
    resistor(rng, "R3", top(6), bottom(6)),
    resistor(rng, "R4", top(6), top(9)),
  ];
  const shared = { mark: currentMark(r2.id), source: f1.id };
  if (rng.float() < 0.5) {
    return draft(rng, "hard", {
      ...shared,
      parts,
      wires: [...chain(bottom(0), bottom(3), bottom(6), PORT.b), [top(9), PORT.a]],
      questions: portQuestions(rng),
    });
  }
  const outside = ["R1", "R3", "R4", "R5"];
  return draft(rng, "hard", {
    ...shared,
    parts: [...parts, resistor(rng, "R5", top(9), bottom(9))],
    wires: chain(bottom(0), bottom(3), bottom(6), bottom(9)),
    questions: pickQuestions(rng, { current: outside, voltage: outside, power: ["F1", "V1"] }, 3),
  });
}

const BUILDERS: Record<Difficulty, (rng: Rng) => Draft> = { easy: parallel, medium: returned, hard: drawnAhead };

export const cccs: Template = { id: "cccs", topic: "dependentSources", build: (rng, difficulty) => BUILDERS[difficulty](rng) };
