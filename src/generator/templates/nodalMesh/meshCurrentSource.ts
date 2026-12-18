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
  powerDeliveredBy,
  resistor,
  shuffle,
  voltageAcross,
  voltageSource,
} from "./drawing.ts";

// Mesh analysis with a current source. Easy and medium have two meshes: a voltage source on the
// outer side of one, a current source on the outer side of the other, mirrored half the time.
// Medium widens the voltage source's mesh to two top resistors. Hard has three meshes with the
// current source in one of the two shared branches (a supermesh) and a resistor or a second
// voltage source on the right.
//
//   easy, medium (unmirrored; w = 6 or 9):        hard (I at x = 3 or 6):
//   (0,0) ── R ── ... ── (s,0) ── R ── (w,0)      (0,0) ── R ── (3,0) ── R ── (6,0) ── R ── (9,0)
//     │                    │             │          │             │             │             │
//     V                    R             I          V            I | R         R | I          R | V
//     │                    │             │          │             │             │             │
//   (0,3) ──────────────── (s,3) ─────── (w,3)    (0,3) ──────── (3,3) ─────── (6,3) ─────── (9,3)
//
// Resistors in one group carry the same current, so each question asks about a different group.
// The resistor in series with an outer current source carries just its current and is never asked.
// The current source is asked for the power it delivers: a voltage mark beside its circle would
// crowd its + and − around the label.
type Group = readonly [PartId, ...PartId[]];
type Layout = { parts: readonly Part[]; wires: readonly (readonly [GridKey, GridKey])[]; groups: readonly Group[] };

const ids = (parts: readonly Part[]): Group => {
  const [first, ...rest] = parts.map((p) => p.id);
  if (first === undefined) throw new Error("a group has a resistor");
  return [first, ...rest];
};

function twoMeshes(rng: Rng, difficulty: Difficulty): Layout {
  const flip = REVERSE_CHANCE[difficulty];
  const width = difficulty === "easy" ? 6 : 9;
  const mirrored = rng.float() < 0.5;
  const x = (u: number) => (mirrored ? width - u : u);
  const s = width - 3;
  const sourceTops = Array.from({ length: s / 3 }, (_, i) => resistor(rng, `source top ${i}`, at(x(3 * i), 0), at(x(3 * i + 3), 0)));
  const shared = resistor(rng, "shared", at(x(s), 0), at(x(s), 3));
  const parts = [
    maybeReversed(rng, flip, voltageSource(rng, "voltage source", at(x(0), 0), at(x(0), 3))),
    ...sourceTops,
    shared,
    resistor(rng, "current top", at(x(s), 0), at(x(width), 0)),
    maybeReversed(rng, flip, currentSource(rng, "current source", at(x(width), 3), at(x(width), 0))),
  ];
  return { parts, wires: chain(at(0, 3), at(x(s), 3), at(width, 3)), groups: [ids(sourceTops), [shared.id]] };
}

function threeMeshes(rng: Rng): Layout {
  const flip = REVERSE_CHANCE.hard;
  const currentAt = rng.pick([3, 6]);
  const sharedAt = 9 - currentAt;
  const tops = [0, 3, 6].map((u) => resistor(rng, `top ${u}`, at(u, 0), at(u + 3, 0)));
  const shared = resistor(rng, "shared", at(sharedAt, 0), at(sharedAt, 3));
  const right =
    rng.float() < 0.5
      ? maybeReversed(rng, flip, voltageSource(rng, "right source", at(9, 0), at(9, 3)))
      : resistor(rng, "right", at(9, 0), at(9, 3));
  const [first, second, third] = tops;
  if (first === undefined || second === undefined || third === undefined) throw new Error("three meshes have three tops");
  const parts = [
    maybeReversed(rng, flip, voltageSource(rng, "voltage source", at(0, 0), at(0, 3))),
    ...tops,
    maybeReversed(rng, flip, currentSource(rng, "current source", at(currentAt, 3), at(currentAt, 0))),
    shared,
    right,
  ];
  const groups = [ids([first]), ids([second]), ids([third, ...(right.kind === "resistor" ? [right] : [])]), ids([shared])];
  return { parts, wires: chain(at(0, 3), at(3, 3), at(6, 3), at(9, 3)), groups };
}

function build(rng: Rng, difficulty: Difficulty): Draft {
  const { parts, wires, groups } = difficulty === "hard" ? threeMeshes(rng) : twoMeshes(rng, difficulty);
  const [first, second] = shuffle(rng, groups).map((group) => rng.pick(group));
  if (first === undefined || second === undefined) throw new Error("every layout has two groups");
  const questions = ((): readonly [Question, ...Question[]] => {
    switch (difficulty) {
      case "easy":
        return [currentThrough(first, "x")];
      case "medium":
        return [currentThrough(first, "x"), rng.float() < 0.5 ? powerDeliveredBy("current source") : voltageAcross(second, "o")];
      case "hard":
        return [currentThrough(first, "x"), currentThrough(second, "y"), powerDeliveredBy("current source")];
      default: {
        const _exhaustive: never = difficulty;
        return _exhaustive;
      }
    }
  })();
  return finish(rng, difficulty, { circuit: { parts }, wires, ground: at(0, 3), controlMarks: [] }, questions);
}

export const meshCurrentSource: Template = { id: "meshCurrentSource", topic: "nodalMesh", build };
