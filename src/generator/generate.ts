import type { Circuit, Solution } from "../solver/circuit.ts";
import { absorbedPower, partVoltage, solve } from "../solver/solve.ts";
import type { Answer, Difficulty, Draft, Problem, Question, Schematic, Seed, Topic, Unit } from "./model.ts";
import { createRng, deriveSeed } from "./rng.ts";
import { nodeOfPoint, structuralProblems, toCircuit } from "./schematic.ts";
import { templatesByTopic } from "./templates/index.ts";

const MAX_ATTEMPTS = 50;

// Below the floor an answer comes from near-cancellation (a nearly balanced bridge, two sources
// almost undoing each other), where three significant figures mostly print rounding error. Above
// the ceiling a hand-analysis DC problem has left the bench: kiloamps, kilovolts, kilowatts.
// Every bound is a whole prefix step, so a printed answer reads between 1.00 μA and 10.0 A.
const ANSWER_BOUNDS: Record<Unit, { min: number; max: number }> = {
  A: { min: 1e-6, max: 10 },
  V: { min: 1e-3, max: 1e3 },
  W: { min: 1e-6, max: 1e3 },
};

function required<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) throw new Error(`a question names ${String(key)}, which the circuit does not have`);
  return value;
}

function measure(schematic: Schematic, circuit: Circuit, solution: Solution, question: Question): Answer {
  const { quantity } = question;
  switch (quantity.kind) {
    case "current":
      return { question, value: required(solution.partCurrent, quantity.part), unit: "A" };
    case "voltage":
      return { question, value: partVoltage(circuit, solution, quantity.part), unit: "V" };
    case "power": {
      const absorbed = absorbedPower(circuit, solution, quantity.part);
      return { question, value: quantity.sense === "absorbed" ? absorbed : -absorbed, unit: "W" };
    }
    case "nodeVoltage":
      return { question, value: required(solution.nodeVoltage, nodeOfPoint(schematic, quantity.node)), unit: "V" };
    default: {
      const _exhaustive: never = quantity;
      return _exhaustive;
    }
  }
}

function isSane({ value, unit }: Answer): boolean {
  const { min, max } = ANSWER_BOUNDS[unit];
  return Number.isFinite(value) && Math.abs(value) >= min && Math.abs(value) <= max;
}

// A draft's answers, or null when the draft is unfit for a worksheet.
export function answerDraft({ schematic, questions }: Draft): readonly [Answer, ...Answer[]] | null {
  if (structuralProblems(schematic).length > 0) return null;
  const circuit = toCircuit(schematic);
  const result = solve(circuit);
  if (!result.ok) return null;
  const answer = (q: Question) => measure(schematic, circuit, result.solution, q);
  const [first, ...rest] = questions;
  const answers: readonly [Answer, ...Answer[]] = [answer(first), ...rest.map(answer)];
  return answers.every(isSane) ? answers : null;
}

export function generateProblem({
  topic,
  seed,
  difficulty,
}: {
  topic: Topic;
  seed: Seed;
  difficulty: Difficulty;
}): Problem | null {
  const [firstTemplate, ...otherTemplates] = templatesByTopic[topic];
  if (firstTemplate === undefined) return null;
  const template = createRng(seed).pick([firstTemplate, ...otherTemplates]);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const draft = template.build(createRng(deriveSeed(seed, attempt)), difficulty);
    const answers = answerDraft(draft);
    if (answers !== null) {
      return { topic, templateId: template.id, seed, difficulty, schematic: draft.schematic, answers };
    }
  }
  return null;
}
