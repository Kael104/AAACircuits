import type { Part } from "../../../solver/circuit.ts";
import type { Difficulty, Draft, Rng, Template } from "../../model.ts";
import {
  PORT,
  bottom,
  chain,
  currentMark,
  currentThrough,
  draft,
  ohmsGain,
  pickQuestions,
  portQuestions,
  resistor,
  top,
  voltageAcross,
  voltageSource,
} from "./shared.ts";

// Two meshes. H1 holds the far node at −r·iₓ, with + at the bottom, so R3 carries (1 + r·G2)·v₁·G3.
//
// V1 ─ R1 ─┬─ R3 ─┐
//  │       R2     H1
//  └───────┴──────┘
function twoMesh(rng: Rng): Draft {
  const r2 = resistor(rng, "R2", top(3), bottom(3));
  const h1: Part = { kind: "ccvs", id: "H1", a: bottom(6), b: top(6), controlPart: r2.id, gain: ohmsGain(rng) };
  const r1 = resistor(rng, "R1", top(0), top(3));
  const r3 = resistor(rng, "R3", top(3), top(6));
  return draft(rng, "easy", {
    parts: [voltageSource(rng), r1, r2, r3, h1],
    wires: chain(bottom(0), bottom(3), bottom(6)),
    mark: currentMark(r2.id),
    source: h1.id,
    questions: [rng.pick([currentThrough, voltageAcross])(rng.pick([r1.id, r3.id]))],
  });
}

// H1 in series lifts the far node r·iₓ above the near one, with iₓ down R2.
//
// V1 ─ R1 ─┬─ H1 ─┐
//  │       R2     R3
//  └───────┴──────┘
function series(rng: Rng): Draft {
  const r2 = resistor(rng, "R2", top(3), bottom(3));
  const h1: Part = { kind: "ccvs", id: "H1", a: top(6), b: top(3), controlPart: r2.id, gain: ohmsGain(rng) };
  const asked = ["R1", "R3"];
  return draft(rng, "medium", {
    parts: [voltageSource(rng), resistor(rng, "R1", top(0), top(3)), r2, h1, resistor(rng, "R3", top(6), bottom(6))],
    wires: chain(bottom(0), bottom(3), bottom(6)),
    mark: currentMark(r2.id),
    source: h1.id,
    questions: pickQuestions(rng, { current: asked, voltage: asked, power: ["H1", "V1"] }, 2),
  });
}

// H1 drops r·iₓ in the direction iₓ flows, with iₓ the current out through R4. With terminals a
// and b open iₓ = 0, so V_Th is the R1–R2–R3 divider's output, while a short makes H1 count.
//
// V1 ─ R1 ─┬─ H1 ─┬─ R4 ─┬           V1 ─ R1 ─┬─ H1 ─┬─ R4 ── o a
//  │       R2     R3     R5     or     │       R2     R3
//  └───────┴──────┴──────┘             └───────┴──────┴─────── o b
function outputSensed(rng: Rng): Draft {
  const r4 = resistor(rng, "R4", top(6), top(9));
  const h1: Part = { kind: "ccvs", id: "H1", a: top(3), b: top(6), controlPart: r4.id, gain: ohmsGain(rng) };
  const parts: Part[] = [
    voltageSource(rng),
    resistor(rng, "R1", top(0), top(3)),
    resistor(rng, "R2", top(3), bottom(3)),
    h1,
    resistor(rng, "R3", top(6), bottom(6)),
    r4,
  ];
  const shared = { mark: currentMark(r4.id), source: h1.id };
  if (rng.float() < 0.5) {
    return draft(rng, "hard", {
      ...shared,
      parts,
      wires: [...chain(bottom(0), bottom(3), bottom(6), PORT.b), [top(9), PORT.a]],
      questions: portQuestions(rng),
    });
  }
  const outside = ["R1", "R2", "R3", "R5"];
  return draft(rng, "hard", {
    ...shared,
    parts: [...parts, resistor(rng, "R5", top(9), bottom(9))],
    wires: chain(bottom(0), bottom(3), bottom(6), bottom(9)),
    questions: pickQuestions(rng, { current: outside, voltage: outside, power: ["H1", "V1"] }, 3),
  });
}

const BUILDERS: Record<Difficulty, (rng: Rng) => Draft> = { easy: twoMesh, medium: series, hard: outputSensed };

export const ccvs: Template = { id: "ccvs", topic: "dependentSources", build: (rng, difficulty) => BUILDERS[difficulty](rng) };
