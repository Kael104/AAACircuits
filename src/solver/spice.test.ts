import assert from "node:assert/strict";
import { test } from "node:test";
import { Simulation } from "eecircuit-engine";
import type { Circuit, PartKind, Solution } from "./circuit.ts";
import { solve } from "./solve.ts";
import { E, F, G, H, I, R, V } from "./testing/parts.ts";
import { randomCircuit } from "./testing/randomCircuit.ts";
import { runSpice, toNetlist } from "./testing/spiceNetlist.ts";

const sim = new Simulation();
await sim.start();

// Both sides are double-precision direct solves, so 1e-6 is loose for agreement and tight for
// any wrong stamp. Rounding error scales with the circuit's largest values, not with each value,
// so a value that should cancel to zero is held to 1e-9 of the largest value of its quantity, or
// of 1 V / 1 mA when nothing in the circuit is that large (a circuit where no current flows).
const RELATIVE = 1e-6;
const FLOOR = 1e-9;
const UNIT_VOLTS = 1;
const UNIT_AMPS = 1e-3;

function disagreements(
  vectorOf: ReadonlyMap<string, string>,
  ours: ReadonlyMap<string, number>,
  spice: ReadonlyMap<string, number>,
  unit: number,
): string[] {
  const scale = Math.max(unit, ...[...spice.values()].map(Math.abs));
  return [...vectorOf].flatMap(([key, vector]) => {
    const mine = ours.get(key);
    const theirs = spice.get(key);
    const ok =
      mine !== undefined && theirs !== undefined && Math.abs(mine - theirs) <= RELATIVE * Math.abs(theirs) + FLOOR * scale;
    return ok ? [] : [`${key} as ${vector}: ours ${mine}, ngspice ${theirs}`];
  });
}

async function expectSpiceAgrees(circuit: Circuit, solution: Solution, title: string): Promise<void> {
  const netlist = toNetlist(circuit, title);
  const spice = await runSpice(sim, netlist).catch((e: unknown) => assert.fail(`${title}: ${e}\n${netlist.text}`));
  const problems = [
    ...disagreements(netlist.voltageVector, solution.nodeVoltage, spice.voltages, UNIT_VOLTS),
    ...disagreements(netlist.currentVector, solution.partCurrent, spice.currents, UNIT_AMPS),
  ];
  assert.ok(problems.length === 0, `${title} disagrees with ngspice:\n${problems.join("\n")}\nnetlist:\n${netlist.text}`);
}

function solved(circuit: Circuit): Solution {
  const result = solve(circuit);
  if (!result.ok) assert.fail(`expected a solution, got ${JSON.stringify(result.error)}`);
  return result.solution;
}

test("spike divider: V1 12 V, R1 4.7k, R2 3.3k", async () => {
  const circuit: Circuit = { parts: [V("V1", "1", "0", 12), R("R1", "1", "2", 4.7e3), R("R2", "2", "0", 3.3e3)] };
  const solution = solved(circuit);
  const v2 = solution.nodeVoltage.get("2");
  assert.ok(v2 !== undefined && Math.abs(v2 - 4.95) < 1e-12, `v(2) = ${v2}`); // 12 V · 3.3k / (4.7k + 3.3k)
  await expectSpiceAgrees(circuit, solution, "spike divider");
});

test("spike circuit with all four dependent sources", async () => {
  const circuit: Circuit = {
    parts: [
      V("V1", "1", "0", 10),
      R("R1", "1", "2", 1000),
      V("VS", "2", "3", 0),
      R("R2", "3", "0", 2200),
      F("F1", "0", "4", "VS", 3),
      R("R3", "4", "0", 1500),
      E("E1", "5", "0", "4", "0", 0.5),
      R("R4", "5", "6", 680),
      G("G1", "6", "0", "3", "0", 0.002),
      R("R5", "6", "0", 1000),
      H("H1", "7", "0", "VS", 500),
      I("I1", "0", "7", 0.004),
      R("R6", "7", "0", 330),
    ],
  };
  await expectSpiceAgrees(circuit, solved(circuit), "spike all dependent sources");
});

test("300 seeded random circuits agree with ngspice", async (t) => {
  const count = 300;
  const kindsCompared = new Set<PartKind>();
  let solvable = 0;
  for (let seed = 1; seed <= count; seed++) {
    const circuit = randomCircuit(seed);
    const result = solve(circuit);
    if (!result.ok) {
      assert.equal(result.error.kind, "singular", `seed ${seed}: ${JSON.stringify(result.error)}`);
      continue;
    }
    solvable++;
    for (const part of circuit.parts) kindsCompared.add(part.kind);
    await expectSpiceAgrees(circuit, result.solution, `random seed ${seed}`);
  }
  t.diagnostic(`${solvable} of ${count} random circuits solvable and compared`);
  assert.deepEqual(
    [...kindsCompared].sort(),
    ["cccs", "ccvs", "currentSource", "resistor", "vccs", "vcvs", "voltageSource"],
  );
  assert.ok(solvable >= 0.8 * count, `only ${solvable} of ${count} random circuits were solvable`);
});
