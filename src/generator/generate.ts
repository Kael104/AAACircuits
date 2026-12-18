import type { Circuit, Solution } from "../solver/circuit.ts";
import { absorbedPower, partVoltage, solve } from "../solver/solve.ts";
import type { Answer, Difficulty, Draft, Port, Problem, Question, Schematic, Seed, Topic, Unit } from "./model.ts";
import { createRng, deriveSeed } from "./rng.ts";
import { nodeOfPoint, structuralProblems, toCircuit } from "./schematic.ts";
import { templatesByTopic } from "./templates/index.ts";

const MAX_ATTEMPTS = 50;

// Below the floor an answer comes from near-cancellation (a nearly balanced bridge, two sources
// almost undoing each other), where three significant figures mostly print rounding error. Above
// the ceiling a hand-analysis DC problem has left the bench: kiloamps, kilovolts, kilowatts.
// Every bound is a whole prefix step, so a printed answer reads between 1.00 μA and 10.0 A.
// The Ω bounds are what a 10 V Thévenin source needs to stay inside the current bounds:
// 10 V / 10 A = 1 Ω and 10 V / 1 μA = 10 MΩ.
const ANSWER_BOUNDS: Record<Unit, { min: number; max: number }> = {
  A: { min: 1e-6, max: 10 },
  V: { min: 1e-3, max: 1e3 },
  W: { min: 1e-6, max: 1e3 },
  Ω: { min: 1, max: 1e7 },
};

const SHORT = "port short";

function required<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) throw new Error(`a question names ${String(key)}, which the circuit does not have`);
  return value;
}

type Thevenin = { vth: number; isc: number; rth: number };

// v(a) − v(b) with the port open, and the a→b current through a 0 V source placed across it.
// Null when no independent source drives the port (the short carries less than the smallest
// current answer) or the port's resistance is not positive.
function theveninOf(schematic: Schematic, circuit: Circuit, open: Solution, port: Port): Thevenin | null {
  const [a, b] = [nodeOfPoint(schematic, port.a), nodeOfPoint(schematic, port.b)];
  const vth = required(open.nodeVoltage, a) - required(open.nodeVoltage, b);
  const shorted = solve({ parts: [...circuit.parts, { kind: "voltageSource", id: SHORT, a, b, volts: 0 }] });
  if (!shorted.ok) return null;
  const isc = required(shorted.solution.partCurrent, SHORT);
  const rth = vth / isc;
  return Math.abs(isc) >= ANSWER_BOUNDS.A.min && rth > 0 ? { vth, isc, rth } : null;
}

function measure(schematic: Schematic, circuit: Circuit, solution: Solution, question: Question): Answer | null {
  const { quantity } = question;
  const answer = (value: number, unit: Unit): Answer => ({ question, value, unit });
  const thevenin = (port: Port) => theveninOf(schematic, circuit, solution, port);
  switch (quantity.kind) {
    case "current":
      return answer(required(solution.partCurrent, quantity.part), "A");
    case "voltage":
      return answer(partVoltage(circuit, solution, quantity.part), "V");
    case "power": {
      const absorbed = absorbedPower(circuit, solution, quantity.part);
      return answer(quantity.sense === "absorbed" ? absorbed : -absorbed, "W");
    }
    case "nodeVoltage":
      return answer(required(solution.nodeVoltage, nodeOfPoint(schematic, quantity.node)), "V");
    case "theveninVoltage": {
      const t = thevenin(quantity.port);
      return t && answer(t.vth, "V");
    }
    case "theveninResistance": {
      const t = thevenin(quantity.port);
      return t && answer(t.rth, "Ω");
    }
    case "nortonCurrent": {
      const t = thevenin(quantity.port);
      return t && answer(t.isc, "A");
    }
    case "maxPower": {
      const t = thevenin(quantity.port);
      return t && answer(t.vth ** 2 / (4 * t.rth), "W");
    }
    default: {
      const _exhaustive: never = quantity;
      return _exhaustive;
    }
  }
}

function isSane(answer: Answer | null | undefined): answer is Answer {
  if (answer === null || answer === undefined) return false;
  const { min, max } = ANSWER_BOUNDS[answer.unit];
  return Number.isFinite(answer.value) && Math.abs(answer.value) >= min && Math.abs(answer.value) <= max;
}

// A draft's answers, or null when the draft is unfit for a worksheet.
export function answerDraft({ schematic, questions }: Draft): readonly [Answer, ...Answer[]] | null {
  if (structuralProblems(schematic, questions).length > 0) return null;
  const circuit = toCircuit(schematic);
  const result = solve(circuit);
  if (!result.ok) return null;
  const [first, ...rest] = questions.map((q) => measure(schematic, circuit, result.solution, q));
  return isSane(first) && rest.every(isSane) ? [first, ...rest] : null;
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
