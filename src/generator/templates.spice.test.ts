import assert from "node:assert/strict";
import { test } from "node:test";
import { Simulation } from "eecircuit-engine";
import { GROUND } from "../solver/circuit.ts";
import type { Circuit, NodeId, PartId } from "../solver/circuit.ts";
import { runSpice, toNetlist } from "../solver/testing/spiceNetlist.ts";
import type { SpiceSolution } from "../solver/testing/spiceNetlist.ts";
import { answerDraft } from "./generate.ts";
import type { Answer, Difficulty, Schematic, Template, Topic } from "./model.ts";
import { createRng } from "./rng.ts";
import { nodeOfPoint, toCircuit } from "./schematic.ts";
import { availableTopics, templatesByTopic } from "./templates/index.ts";

const SEEDS_PER_DIFFICULTY = 200;
const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
// Both sides are double-precision direct solves of the same circuit, and every answer is at least
// 1 μA, 1 mV or 1 μW, so a relative tolerance alone separates rounding from a wrong answer.
const RELATIVE = 1e-6;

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

// The answer ngspice gives to the same question, read from its raw node voltages and part currents.
function spiceAnswer(schematic: Schematic, circuit: Circuit, spice: SpiceSolution, { question }: Answer): number {
  const across = (id: PartId): number => {
    const part = circuit.parts.find((p) => p.id === id);
    if (part === undefined) throw new Error(`no part ${id}`);
    return spiceVoltage(spice, part.a) - spiceVoltage(spice, part.b);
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
    default: {
      const _exhaustive: never = quantity;
      return _exhaustive;
    }
  }
}

const templates: readonly [Topic, Template][] = availableTopics.flatMap((topic) =>
  templatesByTopic[topic].map((template): [Topic, Template] => [topic, template]),
);

for (const [topic, template] of templates) {
  test(`${topic}/${template.id}: every answer matches ngspice`, async (t) => {
    let compared = 0;
    for (const difficulty of DIFFICULTIES) {
      for (let seed = 1; seed <= SEEDS_PER_DIFFICULTY; seed++) {
        const draft = template.build(createRng(seed), difficulty);
        const answers = answerDraft(draft);
        if (answers === null) continue;
        const circuit = toCircuit(draft.schematic);
        const title = `${template.id} ${difficulty} seed ${seed}`;
        const netlist = toNetlist(circuit, title);
        const spice = await runSpice(sim, netlist);
        const wrong = answers.flatMap((answer) => {
          const expected = spiceAnswer(draft.schematic, circuit, spice, answer);
          const ok = Math.abs(answer.value - expected) <= RELATIVE * Math.abs(expected);
          const name = `${answer.question.label.main}${answer.question.label.sub ?? ""}`;
          return ok ? [] : [`${name}: ours ${answer.value}, ngspice ${expected}`];
        });
        assert.ok(wrong.length === 0, `${title} disagrees with ngspice:\n${wrong.join("\n")}\n${netlist.text}`);
        compared++;
      }
    }
    t.diagnostic(`${compared} of ${DIFFICULTIES.length * SEEDS_PER_DIFFICULTY} drafts compared`);
    assert.ok(compared >= 0.9 * DIFFICULTIES.length * SEEDS_PER_DIFFICULTY, `only ${compared} drafts were usable`);
  });
}
