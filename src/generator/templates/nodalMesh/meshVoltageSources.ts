import type { Part, PartId } from "../../../solver/circuit.ts";
import type { Difficulty, Draft, GridKey, Question, Rng, Template } from "../../model.ts";
import { REVERSE_CHANCE, at, chain, currentThrough, finish, maybeReversed, resistor, shuffle, voltageAcross, voltageSource } from "./drawing.ts";

// Two meshes side by side sharing a middle branch, with a voltage source on the left. The right
// mesh holds the other voltage source on its outer side or on its top. Medium widens one mesh to
// two top resistors. Hard stacks a voltage source and a resistor, in either order, in each of the
// three branches.
//
//   easy, and medium with the shared branch at s = 3 or 6:
//   (0,0) ── R ── (s,0) ── R | V ── ... ── (w,0)      (0,0) ── R ── (3,0) ── R ── (6,0)
//     │             │                        │          │             │             │
//     V             R                        V | R     V/R           V/R           V/R
//     │             │                        │          │             │             │
//   (0,3) ──────── (s,3) ─────────────────── (w,3)    (0,3)         (3,3)         (6,3)
//                                                       │             │             │
//                                                      R/V           R/V           R/V
//                                                       │             │             │
//                                                     (0,6) ─────── (3,6) ─────── (6,6)
//
// Resistors in one group carry the same current, so each question asks about a different group.
type Group = readonly [PartId, ...PartId[]];
type Layout = { parts: readonly Part[]; wires: readonly (readonly [GridKey, GridKey])[]; ground: GridKey; groups: readonly [Group, Group, Group] };

function twoRows(rng: Rng, difficulty: Difficulty): Layout {
  const flip = REVERSE_CHANCE[difficulty];
  const width = difficulty === "easy" ? 6 : 9;
  const s = width === 6 ? 3 : rng.pick([3, 6]);
  const tops = (from: number, to: number) => Array.from({ length: (to - from) / 3 }, (_, i) => from + 3 * i);
  const leftTops = tops(0, s).map((x) => resistor(rng, `top ${x}`, at(x, 0), at(x + 3, 0)));
  // The right mesh's slots, its top segments then its outer side; one holds the source.
  const slots: (readonly [GridKey, GridKey])[] = [
    ...tops(s, width).map((x): readonly [GridKey, GridKey] => [at(x, 0), at(x + 3, 0)]),
    [at(width, 0), at(width, 3)],
  ];
  const sourceSlot = rng.int(0, slots.length - 1);
  const rightParts = slots.map(([a, b], i) =>
    i === sourceSlot ? maybeReversed(rng, flip, voltageSource(rng, "right source", a, b)) : resistor(rng, `right ${i}`, a, b),
  );
  const shared = resistor(rng, "shared", at(s, 0), at(s, 3));
  const parts = [maybeReversed(rng, flip, voltageSource(rng, "left source", at(0, 0), at(0, 3))), ...leftTops, shared, ...rightParts];
  const ids = (ps: readonly Part[]): Group => {
    const [first, ...rest] = ps.flatMap((p) => (p.kind === "resistor" ? [p.id] : []));
    if (first === undefined) throw new Error("every mesh path has a resistor");
    return [first, ...rest];
  };
  return {
    parts,
    wires: chain(at(0, 3), at(s, 3), at(width, 3)),
    ground: at(0, 3),
    groups: [ids(leftTops), [shared.id], ids(rightParts)],
  };
}

function stacked(rng: Rng): Layout {
  const branch = (x: number, name: string): [Part, Part] => {
    const sourceY = rng.float() < 0.5 ? 0 : 3;
    const resistorY = 3 - sourceY;
    return [
      maybeReversed(rng, REVERSE_CHANCE.hard, voltageSource(rng, `${name} source`, at(x, sourceY), at(x, sourceY + 3))),
      resistor(rng, `${name} resistor`, at(x, resistorY), at(x, resistorY + 3)),
    ];
  };
  const [left, shared, right] = [branch(0, "left"), branch(3, "shared"), branch(6, "right")];
  const [topLeft, topRight] = [resistor(rng, "top left", at(0, 0), at(3, 0)), resistor(rng, "top right", at(3, 0), at(6, 0))];
  return {
    parts: [topLeft, topRight, ...left, ...shared, ...right],
    wires: chain(at(0, 6), at(3, 6), at(6, 6)),
    ground: at(0, 6),
    groups: [
      [topLeft.id, left[1].id],
      [shared[1].id],
      [topRight.id, right[1].id],
    ],
  };
}

function build(rng: Rng, difficulty: Difficulty): Draft {
  const { parts, wires, ground, groups } = difficulty === "hard" ? stacked(rng) : twoRows(rng, difficulty);
  const [first, second, third] = shuffle(rng, groups).map((group) => rng.pick(group));
  if (first === undefined || second === undefined || third === undefined) throw new Error("every layout has three groups");
  const questions = ((): readonly [Question, ...Question[]] => {
    switch (difficulty) {
      case "easy":
        return [currentThrough(first, "x")];
      case "medium":
        return [currentThrough(first, "x"), voltageAcross(second, "o")];
      case "hard":
        return [currentThrough(first, "x"), currentThrough(second, "y"), voltageAcross(third, "o")];
      default: {
        const _exhaustive: never = difficulty;
        return _exhaustive;
      }
    }
  })();
  return finish(rng, difficulty, { circuit: { parts }, wires, ground, controlMarks: [] }, questions);
}

export const meshVoltageSources: Template = { id: "meshVoltageSources", topic: "nodalMesh", build };
