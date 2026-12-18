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
  ratioGain,
  resistor,
  top,
  voltageAcross,
  voltageMark,
  voltageSource,
} from "./shared.ts";

// One loop. E1 opposes the loop current, so i = V1 / (R1 + R2 + k·Rₓ) for any gain.
//
// V1 ─ R1 ─ E1 ─┐        V1 ─ R1 ─ R2 ─┐
//  │            R2   or   │            E1
//  └────────────┘         └────────────┘
function loop(rng: Rng): Draft {
  const onTop = rng.float() < 0.5;
  const r1 = resistor(rng, "R1", top(0), top(3));
  const r2 = onTop ? resistor(rng, "R2", top(6), bottom(6)) : resistor(rng, "R2", top(3), top(6));
  const [control, asked] = rng.pick<readonly [Resistor, Resistor]>([
    [r1, r2],
    [r2, r1],
  ]);
  const e1: Part = {
    kind: "vcvs",
    id: "E1",
    a: onTop ? top(3) : top(6),
    b: onTop ? top(6) : bottom(6),
    controlA: control.a,
    controlB: control.b,
    gain: ratioGain(rng),
  };
  return draft(rng, "easy", {
    parts: [voltageSource(rng), r1, onTop ? e1 : r2, onTop ? r2 : e1],
    wires: chain(bottom(0), bottom(6)),
    mark: voltageMark(control.id),
    source: e1.id,
    questions: [rng.pick([currentThrough, voltageAcross])(asked.id)],
  });
}

// A divider sets vₓ, and E1 drives a second divider that shares only ground with the first.
//
// V1 ─ R1 ─┐     ┌─ R3 ─┐
//  │       R2    E1     R4
//  └───────┴─────┴──────┘
function amplifier(rng: Rng): Draft {
  const r1 = resistor(rng, "R1", top(0), top(3));
  const r2 = resistor(rng, "R2", top(3), bottom(3));
  const control = rng.pick([r1, r2]);
  const e1: Part = { kind: "vcvs", id: "E1", a: top(6), b: bottom(6), controlA: control.a, controlB: control.b, gain: ratioGain(rng) };
  return draft(rng, "medium", {
    parts: [voltageSource(rng), r1, r2, e1, resistor(rng, "R3", top(6), top(9)), resistor(rng, "R4", top(9), bottom(9))],
    wires: chain(bottom(0), bottom(3), bottom(6), bottom(9)),
    mark: voltageMark(control.id),
    source: e1.id,
    questions: pickQuestions(rng, { current: ["R3", "R4"], voltage: ["R3", "R4"], power: ["E1"] }, 2),
  });
}

// E1 lifts the far side of the ladder to (1 + k)·vₓ, with vₓ across R2. The ladder ends in R5 or
// in terminals a and b; seen from them, R_Th = R4 + (1 + k) / (G1 + G2 + (1 + k)·G3).
//
// V1 ─ R1 ─┬─ E1 ─┬─ R4 ─┬           V1 ─ R1 ─┬─ E1 ─┬─ R4 ── o a
//  │       R2     R3     R5     or     │       R2     R3
//  └───────┴──────┴──────┘             └───────┴──────┴─────── o b
function ladder(rng: Rng): Draft {
  const r2 = resistor(rng, "R2", top(3), bottom(3));
  const e1: Part = { kind: "vcvs", id: "E1", a: top(6), b: top(3), controlA: r2.a, controlB: r2.b, gain: ratioGain(rng) };
  const parts: Part[] = [
    voltageSource(rng),
    resistor(rng, "R1", top(0), top(3)),
    r2,
    e1,
    resistor(rng, "R3", top(6), bottom(6)),
    resistor(rng, "R4", top(6), top(9)),
  ];
  const shared = { mark: voltageMark(r2.id), source: e1.id };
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
    questions: pickQuestions(rng, { current: outside, voltage: outside, power: ["E1", "V1"] }, 3),
  });
}

const BUILDERS: Record<Difficulty, (rng: Rng) => Draft> = { easy: loop, medium: amplifier, hard: ladder };

export const vcvs: Template = { id: "vcvs", topic: "dependentSources", build: (rng, difficulty) => BUILDERS[difficulty](rng) };
