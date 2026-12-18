import type { PartId } from "../../../solver/circuit.ts";
import type { Difficulty, Draft, Question, Rng, Template } from "../../model.ts";
import { REVERSE_CHANCE, at, chain, currentSource, currentThrough, finish, maybeReversed, nodeVoltage, resistor } from "./drawing.ts";

// Two essential nodes, a on the left and b on the right of the top rail. A current source feeds
// each from outside, a resistor ties each to the grounded bottom rail, and a resistor joins them.
// Hard adds a current source between a and b on a row above, which moves the rails down to y = 3.
//
//                (3,0) ─── I ─── (6,0)                 hard only
//                  │               │
//   a (0,y) ──── (3,y) ── R ── (6,y) ──── (9,y) b
//       │          │               │         │
//       I          R               R         I
//       │          │               │         │
//     (0,g) ──── (3,g) ───────── (6,g) ──── (9,g)
function build(rng: Rng, difficulty: Difficulty): Draft {
  const hard = difficulty === "hard";
  const y = hard ? 3 : 0;
  const g = y + 3;
  const [a, b] = [at(0, y), at(9, y)];
  const parts = [
    currentSource(rng, "into a", at(0, g), a),
    resistor(rng, "a to ground", at(3, y), at(3, g)),
    resistor(rng, "between", at(3, y), at(6, y)),
    resistor(rng, "b to ground", at(6, y), at(6, g)),
    maybeReversed(rng, REVERSE_CHANCE[difficulty], currentSource(rng, "into b", at(9, g), b)),
    ...(hard ? [maybeReversed(rng, 0.5, currentSource(rng, "a to b", at(3, 0), at(6, 0)))] : []),
  ];
  const wires = [
    ...chain(a, at(3, y)),
    ...chain(at(6, y), b),
    ...chain(at(0, g), at(3, g), at(6, g), at(9, g)),
    ...(hard ? [...chain(at(3, 0), at(3, y)), ...chain(at(6, 0), at(6, y))] : []),
  ];
  const resistors: readonly [PartId, ...PartId[]] = ["a to ground", "between", "b to ground"];
  const either = () => rng.pick([nodeVoltage(a, "a"), nodeVoltage(b, "b")]);
  const questions = ((): readonly [Question, ...Question[]] => {
    switch (difficulty) {
      case "easy":
        return [either()];
      case "medium":
        return [either(), currentThrough(rng.pick(resistors), "x")];
      case "hard":
        return [nodeVoltage(a, "a"), nodeVoltage(b, "b"), currentThrough(rng.pick(resistors), "x")];
      default: {
        const _exhaustive: never = difficulty;
        return _exhaustive;
      }
    }
  })();
  return finish(rng, difficulty, { circuit: { parts }, wires, ground: at(0, g), controlMarks: [] }, questions);
}

export const nodalCurrentSources: Template = { id: "nodalCurrentSources", topic: "nodalMesh", build };
