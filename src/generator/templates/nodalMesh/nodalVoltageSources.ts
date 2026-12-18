import type { Part, PartId } from "../../../solver/circuit.ts";
import type { Difficulty, Draft, GridKey, Question, Rng, Template } from "../../model.ts";
import {
  REVERSE_CHANCE,
  at,
  chain,
  currentSource,
  currentThrough,
  finish,
  maybeReversed,
  nodeVoltage,
  resistor,
  voltageAcross,
  voltageSource,
} from "./drawing.ts";

// A voltage source to ground on the left fixes the node at its top, which feeds node a through a
// resistor. Easy ends at a resistor to a second source on the right. Medium and hard join a to a
// second essential node b, through a resistor at medium and a floating voltage source (a
// supernode) at hard, and end at a resistor to a voltage source or straight at a current source.
//
//   easy:   (0,0) ── R ── a (3,0) ── R ── (6,0)
//             │              │              │
//             V              R              V | I
//             │              │              │
//           (0,3) ──────── (3,3) ──────── (6,3)
//
//   medium, hard:
//           (0,0) ── R ── a (3,0) ── R | V ── b (6,0) ── R | wire ── (9,0)
//             │              │                  │                     │
//             V              R                  R                     V | I
//             │              │                  │                     │
//           (0,3) ──────── (3,3) ────────────── (6,3) ─────────────── (9,3)
function build(rng: Rng, difficulty: Difficulty): Draft {
  const flip = REVERSE_CHANCE[difficulty];
  const [a, b] = [at(3, 0), at(6, 0)];
  const right = difficulty === "easy" ? 6 : 9;
  const viaVoltage = rng.float() < 0.5;
  const rightSource = viaVoltage
    ? voltageSource(rng, "right source", at(right, 0), at(right, 3))
    : currentSource(rng, "right source", at(right, 3), at(right, 0));
  const left: Part[] = [
    maybeReversed(rng, flip, voltageSource(rng, "left source", at(0, 0), at(0, 3))),
    resistor(rng, "left series", at(0, 0), a),
    resistor(rng, "a to ground", a, at(3, 3)),
  ];
  const groundRail = chain(...[0, 3, 6, 9].filter((x) => x <= right).map((x) => at(x, 3)));
  const schematic = (parts: readonly Part[], wires: readonly (readonly [GridKey, GridKey])[]) => ({
    circuit: { parts },
    wires: [...groundRail, ...wires],
    ground: at(0, 3),
    controlMarks: [],
  });

  if (difficulty === "easy") {
    const parts = [...left, resistor(rng, "right series", a, at(6, 0)), rightSource];
    const asked = rng.pick([nodeVoltage(a, "a"), currentThrough("left series", "x"), currentThrough("a to ground", "x")]);
    return finish(rng, difficulty, schematic(parts, []), [asked]);
  }

  const hard = difficulty === "hard";
  const parts = [
    ...left,
    hard ? maybeReversed(rng, 0.5, voltageSource(rng, "a to b", a, b)) : resistor(rng, "a to b", a, b),
    resistor(rng, "b to ground", b, at(6, 3)),
    ...(viaVoltage ? [resistor(rng, "right series", b, at(9, 0))] : []),
    maybeReversed(rng, flip, rightSource),
  ];
  const atA = rng.float() < 0.5;
  // The asked node's resistor to ground carries just its voltage over R, so ask about another one.
  const others = ["a to ground", ...(hard ? [] : ["a to b"]), "b to ground", ...(viaVoltage ? ["right series"] : [])];
  const resistors: readonly [PartId, ...PartId[]] = ["left series", ...others.filter((id) => id !== (atA ? "a to ground" : "b to ground"))];
  const node = atA ? nodeVoltage(a, "a") : nodeVoltage(b, "b");
  const questions: readonly [Question, ...Question[]] = hard
    ? [node, currentThrough("a to b", "x"), voltageAcross(rng.pick(resistors), "o")]
    : [node, currentThrough(rng.pick(resistors), "x")];
  return finish(rng, difficulty, schematic(parts, viaVoltage ? [] : chain(b, at(9, 0))), questions);
}

export const nodalVoltageSources: Template = { id: "nodalVoltageSources", topic: "nodalMesh", build };
