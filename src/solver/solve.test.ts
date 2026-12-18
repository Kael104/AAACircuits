import assert from "node:assert/strict";
import { test } from "node:test";
import type { Circuit, NodeId, PartId, Solution, SolveError } from "./circuit.ts";
import { absorbedPower, partVoltage, solve } from "./solve.ts";
import { E, F, G, H, I, R, V } from "./testing/parts.ts";

function solved(circuit: Circuit): Solution {
  const result = solve(circuit);
  if (!result.ok) assert.fail(`expected a solution, got ${JSON.stringify(result.error)}`);
  return result.solution;
}

function near(actual: number | undefined, expected: number, what: string): void {
  assert.ok(
    actual !== undefined && Math.abs(actual - expected) <= 1e-9 * Math.abs(expected) + 1e-12,
    `${what}: got ${actual}, expected ${expected}`,
  );
}

function expectSolution(
  circuit: Circuit,
  expected: { volts?: Record<NodeId, number>; amps?: Record<PartId, number> },
): Solution {
  const solution = solved(circuit);
  for (const [node, volts] of Object.entries(expected.volts ?? {})) near(solution.nodeVoltage.get(node), volts, `v(${node})`);
  for (const [id, amps] of Object.entries(expected.amps ?? {})) near(solution.partCurrent.get(id), amps, `i(${id})`);
  return solution;
}

function expectError(circuit: Circuit, expected: SolveError): void {
  const result = solve(circuit);
  assert.deepEqual(result, { ok: false, error: expected });
}

const divider: Circuit = { parts: [V("V1", "1", "0", 10), R("R1", "1", "2", 1e3), R("R2", "2", "0", 4e3)] };

test("voltage divider", () => {
  const solution = expectSolution(divider, {
    volts: {
      "0": 0,
      "1": 10, // V1 sets it
      "2": 8, // 10 V · 4k / (1k + 4k)
    },
    amps: {
      R1: 2e-3, // 10 V / (1k + 4k)
      R2: 2e-3, // same series current
      V1: -2e-3, // the loop current enters V1 at b and leaves at a
    },
  });
  assert.deepEqual([...solution.nodeVoltage.keys()].sort(), ["0", "1", "2"]);
  assert.deepEqual([...solution.partCurrent.keys()].sort(), ["R1", "R2", "V1"]);
});

test("series-parallel reduction", () => {
  expectSolution(
    {
      parts: [
        V("V1", "1", "0", 12),
        R("R1", "1", "2", 1e3),
        R("R2", "2", "0", 3e3),
        R("R3", "2", "3", 1e3),
        R("R4", "3", "0", 2e3),
      ],
    },
    {
      volts: {
        "2": 7.2, // R_eq = 1k + 3k ∥ (1k + 2k) = 2.5k, so 12 V · 1.5k / 2.5k
        "3": 4.8, // 2.4 mA through R4 = 2k
      },
      amps: {
        R1: 4.8e-3, // 12 V / 2.5k
        R2: 2.4e-3, // 7.2 V / 3k
        R3: 2.4e-3, // 7.2 V / (1k + 2k)
        R4: 2.4e-3, // in series with R3
      },
    },
  );
});

test("two meshes with two sources", () => {
  // Clockwise mesh currents: 6·I1 - 4·I2 = 10 and -4·I1 + 6·I2 = -4, so I1 = 2.2 A and I2 = 0.8 A.
  expectSolution(
    {
      parts: [
        V("V1", "1", "0", 10),
        R("R1", "1", "2", 2),
        R("R2", "2", "0", 4),
        R("R3", "2", "3", 2),
        V("V2", "3", "0", 4),
      ],
    },
    {
      volts: {
        "2": 5.6, // 4 Ω · (I1 - I2)
      },
      amps: {
        R1: 2.2, // I1
        R2: 1.4, // I1 - I2
        R3: 0.8, // I2
        V2: 0.8, // I2 enters V2 at its + terminal, charging it
        V1: -2.2, // I1 leaves V1 at its + terminal
      },
    },
  );
});

test("current source feeding a parallel pair", () => {
  expectSolution(
    { parts: [I("I1", "0", "1", 6e-3), R("R1", "1", "0", 3e3), R("R2", "1", "0", 6e3)] },
    {
      volts: {
        "1": 12, // 6 mA · (3k ∥ 6k = 2k)
      },
      amps: {
        I1: 6e-3, // the source's own value, 0 → 1
        R1: 4e-3, // 12 V / 3k
        R2: 2e-3, // 12 V / 6k
      },
    },
  );
});

test("vcvs amplifies the voltage across another part", () => {
  expectSolution(
    {
      parts: [
        V("V1", "1", "0", 9),
        R("R1", "1", "2", 1e3),
        R("R2", "2", "0", 2e3),
        E("E1", "3", "0", "1", "2", 3),
        R("R3", "3", "0", 3e3),
      ],
    },
    {
      volts: {
        "2": 6, // 9 V · 2k / 3k
        "3": 9, // 3 · (9 V - 6 V)
      },
      amps: {
        R3: 3e-3, // 9 V / 3k
        E1: -3e-3, // E1 supplies R3, so current leaves it at a
        R1: 3e-3, // 9 V / 3k, E1 draws nothing from its control nodes
      },
    },
  );
});

test("vccs with feedback from its own output node", () => {
  expectSolution(
    { parts: [V("V1", "1", "0", 4), G("G1", "0", "2", "1", "2", 2e-3), R("R1", "2", "0", 1e3)] },
    {
      volts: {
        "2": 8 / 3, // KCL at 2: 2 mS · (4 - v2) = v2 / 1k, so v2 = 8 mA / 3 mS
      },
      amps: {
        G1: 8e-3 / 3, // 2 mS · (4 V - 8/3 V)
        R1: 8e-3 / 3, // (8/3 V) / 1k
        V1: 0, // G1 only senses node 1
      },
    },
  );
});

test("ccvs controlled by a resistor's current", () => {
  expectSolution(
    {
      parts: [
        V("V1", "1", "0", 10),
        R("R1", "1", "2", 2e3),
        R("R2", "2", "0", 3e3),
        H("H1", "3", "0", "R1", 1500),
        R("R3", "3", "0", 1e3),
      ],
    },
    {
      volts: {
        "3": 3, // 1500 Ω · i(R1), with i(R1) = 10 V / 5k = 2 mA
      },
      amps: {
        R1: 2e-3, // 10 V / (2k + 3k)
        R3: 3e-3, // 3 V / 1k
        H1: -3e-3, // H1 supplies R3
      },
    },
  );
});

test("ccvs controlled by a voltage source's current, inside that source's loop", () => {
  // One series loop with current i: i(V1) = -i and v2 = 500 · i(V1) = -500·i, so i = (5 + 500·i) / 1k = 10 mA.
  expectSolution(
    { parts: [V("V1", "1", "0", 5), R("R1", "1", "2", 1e3), H("H1", "2", "0", "V1", 500)] },
    {
      volts: {
        "2": -5, // -500 Ω · 10 mA
      },
      amps: {
        R1: 10e-3, // the loop current
        H1: 10e-3, // the loop current enters H1 at a
        V1: -10e-3, // the loop current leaves V1 at a
      },
    },
  );
});

test("cccs controlled by a resistor's current, with feedback", () => {
  expectSolution(
    {
      parts: [
        V("V1", "1", "0", 10),
        R("R1", "1", "2", 1e3),
        R("R2", "2", "0", 1e3),
        F("F1", "0", "2", "R1", 0.5),
      ],
    },
    {
      volts: {
        "2": 6, // KCL at 2: 1.5 · (10 - v2) / 1k = v2 / 1k, so v2 = 15 / 2.5
      },
      amps: {
        R1: 4e-3, // (10 V - 6 V) / 1k
        F1: 2e-3, // 0.5 · 4 mA
        R2: 6e-3, // 6 V / 1k
        V1: -4e-3, // V1 supplies R1
      },
    },
  );
});

test("cccs controlled by a voltage source's current", () => {
  expectSolution(
    {
      parts: [
        V("V1", "1", "0", 5),
        R("R1", "1", "0", 1e3),
        F("F1", "0", "2", "V1", 2),
        R("R2", "2", "0", 500),
      ],
    },
    {
      volts: {
        "2": -5, // -10 mA pushed into node 2, through 500 Ω
      },
      amps: {
        V1: -5e-3, // V1 supplies 5 V / 1k
        F1: -10e-3, // 2 · i(V1)
        R2: -10e-3, // all of F1's current
      },
    },
  );
});

test("dependent sources controlled by a current source and by other dependent sources", () => {
  expectSolution(
    {
      parts: [
        I("I1", "0", "1", 2e-3),
        R("R1", "1", "0", 1e3),
        G("G1", "0", "2", "1", "0", 1e-3),
        R("R2", "2", "0", 1e3),
        F("F1", "0", "3", "G1", 3),
        R("R3", "3", "0", 1e3),
        H("H1", "4", "0", "F1", 500),
        R("R4", "4", "0", 1e3),
        F("F2", "0", "5", "I1", 0.5),
        R("R5", "5", "0", 2e3),
        F("F3", "0", "6", "H1", 2),
        R("R6", "6", "0", 1e3),
      ],
    },
    {
      volts: {
        "1": 2, // 2 mA · 1k
        "2": 2, // i(G1) = 1 mS · 2 V = 2 mA, through 1k
        "3": 6, // i(F1) = 3 · 2 mA = 6 mA, through 1k
        "4": 3, // 500 Ω · 6 mA
        "5": 2, // i(F2) = 0.5 · 2 mA = 1 mA, through 2k
        "6": -6, // i(F3) = 2 · i(H1) = 2 · -3 mA, through 1k
      },
      amps: {
        G1: 2e-3, // 1 mS · 2 V
        F1: 6e-3, // 3 · i(G1)
        H1: -3e-3, // H1 supplies 3 V / 1k
        F2: 1e-3, // 0.5 · i(I1)
        F3: -6e-3, // 2 · i(H1)
      },
    },
  );
});

test("Thevenin: open-circuit voltage over short-circuit current gives R_th", () => {
  const network = (volts: number) => [
    V("V1", "1", "0", volts),
    R("R1", "1", "2", 2e3),
    R("R2", "2", "0", 2e3),
    F("F1", "0", "2", "R1", 1),
  ];
  const open = solved({ parts: network(10) });
  const short = solved({ parts: [...network(10), V("VS", "2", "0", 0)] });
  const probed = solved({ parts: [...network(0), I("IT", "0", "2", 1e-3)] });

  const vOpen = open.nodeVoltage.get("2");
  const iShort = short.partCurrent.get("VS");
  const vProbed = probed.nodeVoltage.get("2");
  near(vOpen, 20 / 3, "v_oc"); // KCL at 2: 2 · (10 - v2) / 2k = v2 / 2k
  near(iShort, 10e-3, "i_sc"); // v2 = 0: i(R1) = 5 mA and F1 adds 5 mA, R2 carries none
  assert.ok(vOpen !== undefined && iShort !== undefined && vProbed !== undefined);
  near(vOpen / iShort, 2000 / 3, "v_oc / i_sc"); // test source with V1 off: i = v/2k (R2) + v/2k (R1) + v/2k (F1), so R_th = 2k / 3
  near(vProbed / 1e-3, 2000 / 3, "v_test / i_test"); // the same R_th, probed directly
});

test("power balance: the absorbed powers of all parts sum to zero", () => {
  const circuit: Circuit = {
    parts: [
      V("V1", "1", "0", 12),
      R("R1", "1", "2", 1e3),
      R("R2", "2", "0", 2.2e3),
      E("E1", "3", "0", "2", "0", 1.5),
      R("R3", "3", "4", 470),
      G("G1", "0", "4", "1", "2", 2e-3),
      R("R4", "4", "0", 1e3),
      F("F1", "4", "2", "R3", 0.5),
      H("H1", "5", "0", "R2", 300),
      I("I1", "5", "4", 3e-3),
      R("R5", "5", "0", 680),
    ],
  };
  const solution = solved(circuit);
  const powers = circuit.parts.map((p) => absorbedPower(circuit, solution, p.id));
  const total = powers.reduce((s, p) => s + p, 0);
  const scale = powers.reduce((s, p) => s + Math.abs(p), 0);
  assert.ok(scale > 1e-3, `circuit should carry real power, got ${scale} W`);
  assert.ok(Math.abs(total) <= 1e-12 * scale, `sum of absorbed power ${total} W out of ${scale} W`);
});

test("sign conventions: delivering sources absorb negative power", () => {
  const solution = solved(divider);
  near(absorbedPower(divider, solution, "V1"), -20e-3, "P(V1)"); // 10 V · -2 mA
  near(absorbedPower(divider, solution, "R1"), 4e-3, "P(R1)"); // 2 V · 2 mA
  near(absorbedPower(divider, solution, "R2"), 16e-3, "P(R2)"); // 8 V · 2 mA
  near(partVoltage(divider, solution, "R1"), 2, "v(R1)"); // 10 V - 8 V

  const pair: Circuit = { parts: [I("I1", "0", "1", 6e-3), R("R1", "1", "0", 3e3), R("R2", "1", "0", 6e3)] };
  near(absorbedPower(pair, solved(pair), "I1"), -72e-3, "P(I1)"); // (0 V - 12 V) · 6 mA
});

test("sign conventions: reversing a part's terminals flips its current", () => {
  const flippedR1: Circuit = { parts: [V("V1", "1", "0", 10), R("R1", "2", "1", 1e3), R("R2", "2", "0", 4e3)] };
  const r = solved(flippedR1);
  near(r.partCurrent.get("R1"), -2e-3, "i(R1) reversed"); // same 2 mA, now flowing b → a
  near(partVoltage(flippedR1, r, "R1"), -2, "v(R1) reversed"); // v(2) - v(1)
  near(absorbedPower(flippedR1, r, "R1"), 4e-3, "P(R1) reversed"); // power does not depend on orientation

  const flippedV1: Circuit = { parts: [V("V1", "0", "1", -10), R("R1", "1", "2", 1e3), R("R2", "2", "0", 4e3)] };
  const v = solved(flippedV1);
  near(v.nodeVoltage.get("2"), 8, "v(2)"); // the same physical source
  near(v.partCurrent.get("V1"), 2e-3, "i(V1) reversed"); // the loop current now enters V1 at a
  near(absorbedPower(flippedV1, v, "V1"), -20e-3, "P(V1) reversed"); // -10 V · 2 mA
});

test("error: no part touches ground", () => {
  expectError({ parts: [V("V1", "1", "2", 5), R("R1", "1", "2", 1e3)] }, { kind: "noGround" });
});

test("error: duplicate part id", () => {
  expectError(
    { parts: [V("V1", "1", "0", 5), R("R1", "1", "2", 1e3), R("R1", "2", "0", 1e3)] },
    { kind: "duplicatePartId", id: "R1" },
  );
});

test("error: unknown control part", () => {
  expectError(
    { parts: [V("V1", "1", "0", 5), R("R1", "1", "0", 1e3), F("F1", "0", "1", "Rx", 2)] },
    { kind: "unknownControlPart", part: "F1", controlPart: "Rx" },
  );
});

test("error: bad values", () => {
  const cases = [
    R("bad", "1", "0", 0),
    R("bad", "1", "0", -5),
    R("bad", "1", "0", Number.POSITIVE_INFINITY),
    V("bad", "1", "0", Number.NaN),
    I("bad", "0", "1", Number.POSITIVE_INFINITY),
    E("bad", "1", "0", "1", "0", Number.NaN),
    G("bad", "0", "1", "1", "0", Number.NEGATIVE_INFINITY),
    H("bad", "1", "0", "R0", Number.NaN),
    F("bad", "0", "1", "R0", Number.POSITIVE_INFINITY),
  ];
  for (const bad of cases) {
    expectError({ parts: [R("R0", "1", "0", 1e3), V("V0", "2", "0", 1), bad] }, { kind: "badValue", part: "bad" });
  }
});

test("error: current-controlled sources that control each other", () => {
  const pair = solve({
    parts: [
      V("V1", "1", "0", 5),
      R("R1", "1", "0", 1e3),
      F("F1", "0", "1", "F2", 2),
      F("F2", "0", "1", "F1", 3),
    ],
  });
  assert.ok(!pair.ok && pair.error.kind === "controlCycle", JSON.stringify(pair));
  assert.deepEqual([...pair.error.parts].sort(), ["F1", "F2"]);

  expectError(
    { parts: [V("V1", "1", "0", 5), R("R1", "1", "0", 1e3), F("F1", "0", "1", "F1", 2)] },
    { kind: "controlCycle", parts: ["F1"] },
  );
});

test("a ccvs controlled by its own current is a resistor, not a cycle", () => {
  expectSolution(
    { parts: [V("V1", "1", "0", 10), R("R1", "1", "2", 1e3), H("H1", "2", "0", "H1", 1e3)] },
    {
      volts: {
        "2": 5, // H1 behaves as v = 1k · i, so an even 1k/1k divider
      },
      amps: {
        H1: 5e-3, // 10 V / 2k
      },
    },
  );
});

test("error: singular circuits", () => {
  const floatingNode: Circuit = { parts: [V("V1", "1", "0", 5), R("R1", "1", "0", 1e3), R("R2", "2", "3", 1e3)] };
  const voltageLoop: Circuit = { parts: [V("V1", "1", "0", 5), V("V2", "1", "0", 3), R("R1", "1", "0", 1e3)] };
  const consistentVoltageLoop: Circuit = { parts: [V("V1", "1", "0", 5), V("V2", "1", "0", 5), R("R1", "1", "0", 1e3)] };
  const seriesCurrentSources: Circuit = {
    parts: [I("I1", "0", "1", 1e-3), I("I2", "1", "2", 1e-3), R("R1", "2", "0", 1e3)],
  };
  const controlOnlyNode: Circuit = {
    parts: [V("V1", "1", "0", 5), E("E1", "2", "0", "x", "0", 2), R("R1", "2", "0", 1e3)],
  };
  for (const circuit of [floatingNode, voltageLoop, consistentVoltageLoop, seriesCurrentSources, controlOnlyNode]) {
    expectError(circuit, { kind: "singular" });
  }
});
