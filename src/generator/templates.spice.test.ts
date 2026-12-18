import assert from "node:assert/strict";
import { test } from "node:test";
import { Simulation } from "eecircuit-engine";
import { GROUND } from "../solver/circuit.ts";
import type { Circuit, NodeId, PartId } from "../solver/circuit.ts";
import { runSpice, toNetlist } from "../solver/testing/spiceNetlist.ts";
import type { SpiceSolution } from "../solver/testing/spiceNetlist.ts";
import { answerDraft } from "./generate.ts";
import type { Answer, Difficulty, Draft, Port, Schematic, Template, Topic } from "./model.ts";
import { createRng } from "./rng.ts";
import { nodeOfPoint, portsOf, toCircuit } from "./schematic.ts";
import { availableTopics, templatesByTopic } from "./templates/index.ts";
import { referenceDraft } from "./testing/referenceDraft.ts";

const SEEDS_PER_DIFFICULTY = 200;
const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
// Both sides are double-precision direct solves of the same circuit, and every answer is at least
// 1 μA, 1 mV, 1 μW or 1 Ω, so a relative tolerance alone separates rounding from a wrong answer.
const RELATIVE = 1e-6;
const SHORT = "spice short";

const sim = new Simulation();
await sim.start();

function spiceVoltage(spice: SpiceSolution, node: NodeId): number {
  if (node === GROUND) return 0;
  const value = spice.voltages.get(node);
  if (value === undefined) throw new Error(`ngspice has no voltage for node ${node}`);
  return value;
}

function spiceCurrent(spice: SpiceSolution, part: PartId): number {
  const value = spice.currents.get(part);
  if (value === undefined) throw new Error(`ngspice has no current for part ${part}`);
  return value;
}

// A port as ngspice sees it: v(a) − v(b) from the open circuit, and the a→b current through a
// 0 V source across the port from a second run.
type SpicePort = { open: number; shorted: number };

const portKey = ({ a, b }: Port) => `${a} ${b}`;

async function spicePorts(
  { schematic, questions }: Draft,
  circuit: Circuit,
  open: SpiceSolution,
  title: string,
): Promise<Map<string, SpicePort>> {
  const ports = new Map<string, SpicePort>();
  for (const port of portsOf(questions)) {
    const [a, b] = [nodeOfPoint(schematic, port.a), nodeOfPoint(schematic, port.b)];
    const shorted = toNetlist({ parts: [...circuit.parts, { kind: "voltageSource", id: SHORT, a, b, volts: 0 }] }, `${title} shorted ${ports.size}`);
    const spice = await runSpice(sim, shorted);
    ports.set(portKey(port), { open: spiceVoltage(open, a) - spiceVoltage(open, b), shorted: spiceCurrent(spice, SHORT) });
  }
  return ports;
}

// The answer ngspice gives to the same question, read from its raw node voltages and part currents.
function spiceAnswer(
  schematic: Schematic,
  circuit: Circuit,
  spice: SpiceSolution,
  ports: ReadonlyMap<string, SpicePort>,
  { question }: Answer,
): number {
  const across = (id: PartId): number => {
    const part = circuit.parts.find((p) => p.id === id);
    if (part === undefined) throw new Error(`no part ${id}`);
    return spiceVoltage(spice, part.a) - spiceVoltage(spice, part.b);
  };
  const port = (p: Port): SpicePort => {
    const measured = ports.get(portKey(p));
    if (measured === undefined) throw new Error(`ngspice did not measure port ${portKey(p)}`);
    return measured;
  };
  const { quantity } = question;
  switch (quantity.kind) {
    case "current":
      return spiceCurrent(spice, quantity.part);
    case "voltage":
      return across(quantity.part);
    case "power": {
      const absorbed = across(quantity.part) * spiceCurrent(spice, quantity.part);
      return quantity.sense === "absorbed" ? absorbed : -absorbed;
    }
    case "nodeVoltage":
      return spiceVoltage(spice, nodeOfPoint(schematic, quantity.node));
    case "theveninVoltage":
      return port(quantity.port).open;
    case "theveninResistance": {
      const { open, shorted } = port(quantity.port);
      return open / shorted;
    }
    case "nortonCurrent":
      return port(quantity.port).shorted;
    case "maxPower": {
      const { open, shorted } = port(quantity.port);
      return (open * shorted) / 4;
    }
    default: {
      const _exhaustive: never = quantity;
      return _exhaustive;
    }
  }
}

// Checks an accepted draft's answers against ngspice; false when answerDraft rejects the draft.
async function agreesWithSpice(draft: Draft, title: string): Promise<boolean> {
  const answers = answerDraft(draft);
  if (answers === null) return false;
  const circuit = toCircuit(draft.schematic);
  const netlist = toNetlist(circuit, title);
  const spice = await runSpice(sim, netlist);
  const ports = await spicePorts(draft, circuit, spice, title);
  const wrong = answers.flatMap((answer) => {
    const expected = spiceAnswer(draft.schematic, circuit, spice, ports, answer);
    const ok = Math.abs(answer.value - expected) <= RELATIVE * Math.abs(expected);
    const name = `${answer.question.label.main}${answer.question.label.sub ?? ""}`;
    return ok ? [] : [`${name}: ours ${answer.value}, ngspice ${expected}`];
  });
  assert.ok(wrong.length === 0, `${title} disagrees with ngspice:\n${wrong.join("\n")}\n${netlist.text}`);
  return true;
}

test("the reference draft's port answers match ngspice", async () => {
  assert.ok(await agreesWithSpice(referenceDraft, "reference draft"), "the reference draft is accepted");
});

const templates: readonly [Topic, Template][] = availableTopics.flatMap((topic) =>
  templatesByTopic[topic].map((template): [Topic, Template] => [topic, template]),
);

for (const [topic, template] of templates) {
  test(`${topic}/${template.id}: every answer matches ngspice`, async (t) => {
    let compared = 0;
    for (const difficulty of DIFFICULTIES) {
      for (let seed = 1; seed <= SEEDS_PER_DIFFICULTY; seed++) {
        const draft = template.build(createRng(seed), difficulty);
        if (await agreesWithSpice(draft, `${template.id} ${difficulty} seed ${seed}`)) compared++;
      }
    }
    t.diagnostic(`${compared} of ${DIFFICULTIES.length * SEEDS_PER_DIFFICULTY} drafts compared`);
    assert.ok(compared >= 0.9 * DIFFICULTIES.length * SEEDS_PER_DIFFICULTY, `only ${compared} drafts were usable`);
  });
}
