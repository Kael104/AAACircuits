import assert from "node:assert/strict";
import { test } from "node:test";
import { GROUND } from "../solver/circuit.ts";
import type { Circuit, Part, PartId } from "../solver/circuit.ts";
import { solve } from "../solver/solve.ts";
import type { ControlMark, GridKey, Port, Question, Schematic } from "./model.ts";
import { answerDraft } from "./generate.ts";
import { nodeOfPoint, structuralProblems, toCircuit } from "./schematic.ts";
import { referenceDraft, referencePort } from "./testing/referenceDraft.ts";

function partOf(circuit: Circuit, id: PartId): Part {
  const part = circuit.parts.find((p) => p.id === id);
  if (part === undefined) assert.fail(`no part ${id}`);
  return part;
}

// (0,0) ── wire ── (2,0) ─ R1 ─ (4,0)
//   V1                            R2
// (0,4) ── wire ── (2,4) ─ wire ─ (4,4), ground at (2,4)
const divider: Schematic = {
  circuit: {
    parts: [
      { kind: "voltageSource", id: "V1", a: "0,0", b: "0,4", volts: 10 },
      { kind: "resistor", id: "R1", a: "2,0", b: "4,0", ohms: 1e3 },
      { kind: "resistor", id: "R2", a: "4,0", b: "4,4", ohms: 4e3 },
    ],
  },
  wires: [
    ["0,0", "2,0"],
    ["0,4", "2,4"],
    ["2,4", "4,4"],
  ],
  ground: "2,4",
  controlMarks: [],
};

test("wires merge points into one node and the ground point's node becomes GROUND", () => {
  const circuit = toCircuit(divider);
  const [v1, r1, r2] = [partOf(circuit, "V1"), partOf(circuit, "R1"), partOf(circuit, "R2")];
  assert.equal(v1.a, r1.a);
  assert.equal(r1.b, r2.a);
  assert.equal(v1.b, GROUND);
  assert.equal(r2.b, GROUND);
  assert.equal(new Set(circuit.parts.flatMap((p) => [p.a, p.b])).size, 3);
  assert.equal(nodeOfPoint(divider, "0,0"), v1.a);
  assert.equal(nodeOfPoint(divider, "2,0"), v1.a);
  assert.equal(nodeOfPoint(divider, "0,4"), GROUND);
  assert.throws(() => nodeOfPoint(divider, "9,9"));
});

test("a drawn divider solves to the hand-computed values", () => {
  const circuit = toCircuit(divider);
  const result = solve(circuit);
  if (!result.ok) assert.fail(JSON.stringify(result.error));
  // 10 V across 1k + 4k: 2 mA, and 8 V across R2.
  assert.ok(Math.abs((result.solution.nodeVoltage.get(partOf(circuit, "R2").a) ?? NaN) - 8) < 1e-9);
  assert.ok(Math.abs((result.solution.partCurrent.get("R1") ?? NaN) - 2e-3) < 1e-12);
  assert.deepEqual(structuralProblems(divider, []), []);
});

test("a question about a part that is not in the circuit is a structural problem, not a crash", () => {
  const asked = [{ label: { main: "p" }, quantity: { kind: "power", part: "R9", sense: "absorbed" } }] as const;
  assert.deepEqual(structuralProblems(divider, asked), ["a question names R9, which is not in the circuit"]);
  assert.equal(answerDraft({ schematic: divider, questions: asked }), null);
});

// V1 drives R1; E1 = 2·v(R1) drives R2 through the wires on the right, all over a grounded bottom rail.
const amplifier: Schematic = {
  circuit: {
    parts: [
      { kind: "voltageSource", id: "V1", a: "0,0", b: "0,2", volts: 3 },
      { kind: "resistor", id: "R1", a: "2,0", b: "2,2", ohms: 1e3 },
      { kind: "vcvs", id: "E1", a: "4,0", b: "4,2", controlA: "0,0", controlB: "2,2", gain: 2 },
      { kind: "resistor", id: "R2", a: "4,0", b: "6,0", ohms: 2e3 },
    ],
  },
  wires: [
    ["0,0", "2,0"],
    ["0,2", "2,2"],
    ["2,2", "4,2"],
    ["4,2", "6,2"],
    ["6,0", "6,2"],
  ],
  ground: "0,2",
  controlMarks: [{ label: { main: "v", sub: "x" }, quantity: { kind: "voltage", part: "R1" } }],
};

test("control nodes go through the same node mapping as terminals", () => {
  const circuit = toCircuit(amplifier);
  const e1 = partOf(circuit, "E1");
  if (e1.kind !== "vcvs") assert.fail("E1 is a vcvs");
  assert.equal(e1.controlA, partOf(circuit, "R1").a);
  assert.equal(e1.controlB, GROUND);
  const result = solve(circuit);
  if (!result.ok) assert.fail(JSON.stringify(result.error));
  // E1 holds 2 · 3 V = 6 V across R2 = 2k: 3 mA.
  assert.ok(Math.abs((result.solution.partCurrent.get("R2") ?? NaN) - 3e-3) < 1e-12);
  assert.deepEqual(structuralProblems(amplifier, []), []);
});

function withParts(base: Schematic, parts: readonly Part[], wires: readonly (readonly [GridKey, GridKey])[] = base.wires): Schematic {
  return { ...base, circuit: { parts }, wires };
}

test("structural problems name the offending part or point", () => {
  const [v1, r1, r2] = divider.circuit.parts;
  if (v1 === undefined || r1 === undefined || r2 === undefined) assert.fail("divider has three parts");
  const cases: [string, Schematic, string][] = [
    ["diagonal part", withParts(divider, [v1, { ...r1, b: "5,1" }, r2]), "R1"],
    ["zero-length part", withParts(divider, [v1, { ...r1, b: "2,0" }, r2]), "R1"],
    ["shorted part", withParts(divider, divider.circuit.parts, [...divider.wires, ["4,0", "6,0"], ["6,0", "6,4"], ["6,4", "4,4"]]), "R2"],
    [
      "terminal hidden in the middle of a wire",
      withParts(divider, [...divider.circuit.parts, { kind: "resistor", id: "R3", a: "2,0", b: "2,4", ohms: 1e3 }], [["0,0", "2,0"], ["0,4", "4,4"]]),
      "2,4",
    ],
  ];
  for (const [what, schematic, culprit] of cases) {
    const problems = structuralProblems(schematic, []);
    assert.ok(problems.length > 0, `${what}: no problem reported`);
    assert.ok(problems.every((p) => p.includes(culprit)), `${what}: ${problems.join("; ")}`);
  }
});

test("control marks and ports are checked against the parts and the drawing", () => {
  const { schematic, questions } = referenceDraft;
  const [ix, vx] = schematic.controlMarks;
  if (ix === undefined || vx === undefined) assert.fail("the reference draft marks iₓ and vₓ");
  const marked = (controlMarks: readonly ControlMark[]): Schematic => ({ ...schematic, controlMarks });
  const changed = (id: string, change: (part: Part) => Part): Schematic => ({
    ...schematic,
    circuit: { parts: schematic.circuit.parts.map((p) => (p.id === id ? change(p) : p)) },
  });
  const asking = (port: Port): Question => ({ label: { main: "V", sub: "Th" }, quantity: { kind: "theveninVoltage", port } });
  const iy: ControlMark = { label: { main: "i", sub: "y" }, quantity: { kind: "current", part: "R1" } };
  const cases: [string, Schematic, readonly Question[], readonly string[]][] = [
    ["sound", schematic, questions, []],
    ["a cccs without its current mark", marked([vx]), questions, ["F1 has 0 control marks"]],
    ["a second mark on the controlling current", marked([ix, vx, iy]), questions, ["F1 has 2 control marks", "R1 carries 2"]],
    ["a control mark on a missing part", marked([ix, vx, { ...iy, quantity: { kind: "current", part: "R9" } }]), questions, ["R9, which is not a part"]],
    [
      "a voltage mark against the vcvs's control polarity",
      changed("R2", (p) => ({ ...p, a: p.b, b: p.a })),
      questions,
      ["E1 has 0 control marks", "vx on R2 matches no dependent source"],
    ],
    [
      "a control node off the drawing",
      changed("E1", (p) => (p.kind === "vcvs" ? { ...p, controlA: "12,0" } : p)),
      questions,
      ["12,0 is not on any part or wire", "E1 has 0 control marks", "vx on R2 matches no dependent source"],
    ],
    ["a question on a part a control mark already marks", schematic, [...questions, { label: { main: "i", sub: "o" }, quantity: { kind: "current", part: "R1" } }], ["R1 carries 2"]],
    ["a port terminal off the drawing", schematic, [asking({ ...referencePort, a: "12,0" })], ["port terminal 12,0"]],
    ["port terminals joined by a wire", schematic, [asking({ ...referencePort, b: "9,0" })], ["port terminals 10,0 and 9,0 are the same node"]],
    ["two different ports", schematic, [asking(referencePort), asking({ ...referencePort, b: "6,3" })], ["2 different ports"]],
  ];
  for (const [what, drawing, asked, culprits] of cases) {
    const problems = structuralProblems(drawing, asked);
    assert.equal(problems.length, culprits.length, `${what}: ${problems.join("; ")}`);
    for (const culprit of culprits) assert.ok(problems.some((p) => p.includes(culprit)), `${what}: no "${culprit}" in ${problems.join("; ")}`);
  }
});
