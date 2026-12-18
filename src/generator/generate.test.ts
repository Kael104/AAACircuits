import assert from "node:assert/strict";
import { test } from "node:test";
import { formatValue } from "./format.ts";
import { answerDraft, generateProblem } from "./generate.ts";
import type { Difficulty, Problem, WorksheetSpec } from "./model.ts";
import { createRng, deriveSeed } from "./rng.ts";
import { structuralProblems } from "./schematic.ts";
import { templatesByTopic } from "./templates/index.ts";
import { buildWorksheet } from "./worksheet.ts";

const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
const SEEDS = Array.from({ length: 500 }, (_, i) => i + 1);

function generated(difficulty: Difficulty, seed: number): Problem {
  const problem = generateProblem({ topic: "dcResistive", seed, difficulty });
  if (problem === null) assert.fail(`no ${difficulty} problem for seed ${seed}`);
  return problem;
}

test("every seed gives a deterministic, structurally sound problem", () => {
  for (const difficulty of DIFFICULTIES) {
    for (const seed of SEEDS) {
      const problem = generated(difficulty, seed);
      assert.deepEqual(generated(difficulty, seed), problem);
      assert.deepEqual(structuralProblems(problem.schematic), [], `${difficulty} seed ${seed}`);
      assert.equal(problem.seed, seed);
      assert.equal(problem.templateId, "seriesParallel");
    }
  }
});

test("topics without templates give no problem", () => {
  assert.equal(generateProblem({ topic: "thevenin", seed: 1, difficulty: "easy" }), null);
});

const E12_OHMS = /^(10|12|15|18|22|27|33|39|47|56|68|82)0*$/;

test("difficulty sets the parts, their values and the questions", () => {
  const signs = new Map<Difficulty, Set<number>>(DIFFICULTIES.map((d) => [d, new Set()]));
  const resistorCounts = new Set<number>();
  const sources = new Set<string>();
  for (const difficulty of DIFFICULTIES) {
    for (const seed of SEEDS) {
      const { schematic, answers } = generated(difficulty, seed);
      const [source, ...rest] = schematic.circuit.parts;
      const resistors = rest.flatMap((p) => (p.kind === "resistor" ? [p.ohms] : []));
      assert.equal(resistors.length, rest.length, "one source, everything else resistors");
      const narrow = difficulty !== "hard" || source?.kind === "currentSource";
      for (const ohms of resistors) {
        assert.match(String(ohms), E12_OHMS);
        assert.ok(narrow ? ohms >= 1000 && ohms <= 10000 : ohms >= 470 && ohms <= 47000, `${ohms} Ω at ${difficulty}`);
      }
      if (source?.kind === "voltageSource") assert.ok(Number.isInteger(source.volts) && source.volts >= 5 && source.volts <= 24);
      else if (source?.kind === "currentSource") {
        assert.equal(difficulty, "hard");
        const milliamps = Math.round(source.amps * 1000);
        assert.ok(Math.abs(source.amps * 1000 - milliamps) < 1e-9 && milliamps >= 1 && milliamps <= 5);
      } else assert.fail(`the first part is a source, not ${source?.kind}`);
      sources.add(`${difficulty} ${source.kind}`);

      const kinds = answers.map((a) => a.question.quantity.kind);
      const asked = answers.flatMap(({ question: { quantity } }) =>
        quantity.kind === "current" || quantity.kind === "voltage" ? [quantity.part] : [],
      );
      assert.equal(new Set(asked).size, asked.length, "each resistor is asked about once at most");
      if (difficulty === "easy") {
        assert.equal(resistors.length, 3);
        assert.equal(answers.length, 1);
        assert.ok(kinds[0] === "current" || kinds[0] === "voltage");
      } else {
        assert.deepEqual(kinds.slice(0, 2), ["current", "voltage"]);
      }
      if (difficulty === "medium") assert.equal(resistors.length, 4);
      if (difficulty === "hard") {
        resistorCounts.add(resistors.length);
        assert.ok(resistors.length === 4 || resistors.length === 5);
        assert.deepEqual(answers[2]?.question.quantity, { kind: "power", part: source.id, sense: "delivered" });
      }
      for (const a of answers) signs.get(difficulty)?.add(Math.sign(a.value));
    }
  }
  assert.deepEqual([...(signs.get("easy") ?? [])], [1], "easy answers are all positive");
  assert.deepEqual([...(signs.get("medium") ?? [])].sort(), [-1, 1], "medium reverses some arrows and polarities");
  assert.deepEqual([...resistorCounts].sort(), [4, 5]);
  assert.deepEqual([...sources].sort(), ["easy voltageSource", "hard currentSource", "hard voltageSource", "medium voltageSource"]);
});

test("attempt acceptance rate", (t) => {
  const [template] = templatesByTopic.dcResistive;
  if (template === undefined) assert.fail("dcResistive has a template");
  for (const difficulty of DIFFICULTIES) {
    let attempts = 0;
    for (const seed of Array.from({ length: 5000 }, (_, i) => i + 1)) {
      for (let k = 0; k < 50; k++) {
        attempts++;
        if (answerDraft(template.build(createRng(deriveSeed(seed, k)), difficulty)) !== null) break;
      }
    }
    t.diagnostic(`${difficulty}: 5000 problems in ${attempts} attempts (${((5000 / attempts) * 100).toFixed(2)}% accepted)`);
  }
});

type Pt = { x: number; y: number };

function parsePoint(key: string): Pt {
  const [x = NaN, y = NaN] = key.split(",").map(Number);
  return { x, y };
}

// Reads the drawing as a ladder (a source on the left, series resistors on the top rail, shunts
// across the rails, ground on the bottom rail) and solves it by series and parallel reduction.
function ladderAnswers(problem: Problem): number[] {
  const { parts } = problem.schematic.circuit;
  const points = parts.flatMap((p) => [parsePoint(p.a), parsePoint(p.b)]);
  const topY = Math.min(...points.map((p) => p.y));
  assert.equal(parsePoint(problem.schematic.ground).y, Math.max(...points.map((p) => p.y)), "ground is on the bottom rail");
  const sections = parts
    .flatMap((p) => {
      if (p.kind !== "resistor") return [];
      const [a, b] = [parsePoint(p.a), parsePoint(p.b)];
      const shunt = a.x === b.x;
      // A shunt at column x attaches before a series resistor that starts at x.
      return [{ id: p.id, ohms: p.ohms, shunt, sign: (shunt ? a.y < b.y : a.x < b.x) ? 1 : -1, order: shunt ? a.x : Math.min(a.x, b.x) + 0.5 }];
    })
    .sort((p, q) => p.order - q.order);

  let total = Infinity;
  for (const s of [...sections].reverse()) total = s.shunt ? (total === Infinity ? s.ohms : (s.ohms * total) / (s.ohms + total)) : s.ohms + total;

  const source = parts[0];
  let v: number;
  let i: number;
  if (source?.kind === "voltageSource") {
    v = parsePoint(source.a).y === topY ? source.volts : -source.volts;
    i = v / total;
  } else if (source?.kind === "currentSource") {
    i = parsePoint(source.b).y === topY ? source.amps : -source.amps;
    v = i * total;
  } else return assert.fail("the first part is the source");
  const delivered = v * i;

  // Current left to right or top to bottom, and the voltage drop the same way.
  const natural = new Map<string, { amps: number; volts: number; sign: number }>();
  for (const s of sections) {
    if (s.shunt) {
      natural.set(s.id, { amps: v / s.ohms, volts: v, sign: s.sign });
      i -= v / s.ohms;
    } else {
      natural.set(s.id, { amps: i, volts: i * s.ohms, sign: s.sign });
      v -= i * s.ohms;
    }
  }
  return problem.answers.map(({ question: { quantity } }) => {
    switch (quantity.kind) {
      case "current":
      case "voltage": {
        const n = natural.get(quantity.part);
        if (n === undefined) return assert.fail(`no resistor ${quantity.part}`);
        return n.sign * (quantity.kind === "current" ? n.amps : n.volts);
      }
      case "power":
        assert.equal(quantity.part, source.id);
        return quantity.sense === "delivered" ? delivered : -delivered;
      case "nodeVoltage":
        return assert.fail("the ladder asks no node voltages");
    }
  });
}

test("answers match a series-parallel analysis of the drawing", () => {
  for (const difficulty of DIFFICULTIES) {
    for (const seed of [...SEEDS.slice(0, 300), 0, 0xffffffff]) {
      const problem = generated(difficulty, seed);
      const expected = ladderAnswers(problem);
      problem.answers.forEach((answer, k) => {
        const want = expected[k] ?? NaN;
        assert.ok(Math.abs(answer.value - want) <= 1e-9 * Math.abs(want), `${difficulty} seed ${seed} answer ${k}: ${answer.value} vs ${want}`);
      });
    }
  }
});

function answerKey(spec: WorksheetSpec): string[] {
  return buildWorksheet(spec).map((p) =>
    p.answers.map((a) => `${a.question.label.main}${a.question.label.sub ?? ""} = ${formatValue(a.value, a.unit)}`).join(", "),
  );
}

// Any change to generation output for a URL already shared must fail here. Easy seed 1 by hand:
// 23 V into 8.2k + 2.7k ∥ 10k = 10.33k gives 2.23 mA through R1.
test("pinned worksheets keep their answers", () => {
  const spec = (difficulty: Difficulty): WorksheetSpec => ({ version: 1, difficulty, topics: ["dcResistive"], seeds: [1, 2, 3, 0xffffffff] });
  assert.deepEqual(answerKey(spec("easy")), ["ix = 2.23 mA", "vo = 4.63 V", "ix = 1.05 mA", "ix = 1.47 mA"]);
  assert.deepEqual(answerKey(spec("medium")), [
    "ix = −223 μA, vo = 2.23 V",
    "ix = −3.90 mA, vo = 3.90 V",
    "ix = 2.21 mA, vo = 1.47 V",
    "ix = 1.19 mA, vo = 3.21 V",
  ]);
  assert.deepEqual(answerKey(spec("hard")), [
    "ix = −438 μA, vo = 4.38 V, ps = 67.3 mW",
    "ix = −581 μA, vo = 1.12 V, ps = 3.41 mW",
    "ix = 753 μA, vo = −1.18 V, ps = 30.6 mW",
    "ix = 1.25 mA, vo = 3.40 V, ps = 27.1 mW",
  ]);
});
