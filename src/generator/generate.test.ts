import assert from "node:assert/strict";
import { test } from "node:test";
import type { Part, PartId } from "../solver/circuit.ts";
import { formatValue } from "./format.ts";
import { answerDraft, generateProblem } from "./generate.ts";
import type { Difficulty, Draft, Problem, Topic, Unit } from "./model.ts";
import { createRng, deriveSeed } from "./rng.ts";
import { structuralProblems } from "./schematic.ts";
import { seriesParallel } from "./templates/dcResistive/seriesParallel.ts";
import { availableTopics, templatesByTopic } from "./templates/index.ts";
import { referenceDraft } from "./testing/referenceDraft.ts";
import { buildWorksheet } from "./worksheet.ts";

const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
const SEEDS = Array.from({ length: 500 }, (_, i) => i + 1);

function generated(difficulty: Difficulty, seed: number): Problem {
  const problem = generateProblem({ topic: "dcResistive", seed, difficulty });
  if (problem === null) assert.fail(`no ${difficulty} problem for seed ${seed}`);
  return problem;
}

// The seriesParallel template's own draft for a seed, so its tests hold however the topic picks templates.
function seriesParallelProblem(difficulty: Difficulty, seed: number): Problem {
  const draft = seriesParallel.build(createRng(seed), difficulty);
  const answers = answerDraft(draft);
  if (answers === null) assert.fail(`seriesParallel rejects its ${difficulty} draft for seed ${seed}`);
  return { topic: "dcResistive", templateId: seriesParallel.id, seed, difficulty, schematic: draft.schematic, answers };
}

test("every seed gives a deterministic, structurally sound problem", () => {
  const ids = templatesByTopic.dcResistive.map((t) => t.id);
  const picked = new Set<string>();
  for (const difficulty of DIFFICULTIES) {
    for (const seed of SEEDS) {
      const problem = generated(difficulty, seed);
      assert.deepEqual(generated(difficulty, seed), problem);
      assert.deepEqual(
        structuralProblems(problem.schematic, problem.answers.map((a) => a.question)),
        [],
        `${difficulty} seed ${seed}`,
      );
      assert.equal(problem.seed, seed);
      assert.ok(ids.includes(problem.templateId), problem.templateId);
      picked.add(problem.templateId);
    }
  }
  assert.deepEqual([...picked].sort(), [...ids].sort(), "every dcResistive template is picked");
});

const E12_OHMS = /^(10|12|15|18|22|27|33|39|47|56|68|82)0*$/;

test("difficulty sets the parts, their values and the questions", () => {
  const signs = new Map<Difficulty, Set<number>>(DIFFICULTIES.map((d) => [d, new Set()]));
  const resistorCounts = new Set<number>();
  const sources = new Set<string>();
  for (const difficulty of DIFFICULTIES) {
    for (const seed of SEEDS) {
      const { schematic, answers } = seriesParallelProblem(difficulty, seed);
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
  const template = seriesParallel;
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
      case "theveninVoltage":
      case "theveninResistance":
      case "nortonCurrent":
      case "maxPower":
        return assert.fail(`the ladder asks no ${quantity.kind}`);
      default: {
        const _exhaustive: never = quantity;
        return _exhaustive;
      }
    }
  });
}

test("answers match a series-parallel analysis of the drawing", () => {
  for (const difficulty of DIFFICULTIES) {
    for (const seed of [...SEEDS.slice(0, 300), 0, 0xffffffff]) {
      const problem = seriesParallelProblem(difficulty, seed);
      const expected = ladderAnswers(problem);
      problem.answers.forEach((answer, k) => {
        const want = expected[k] ?? NaN;
        assert.ok(Math.abs(answer.value - want) <= 1e-9 * Math.abs(want), `${difficulty} seed ${seed} answer ${k}: ${answer.value} vs ${want}`);
      });
    }
  }
});

const answerLine = (problem: Problem): string =>
  problem.answers.map((a) => `${a.question.label.main}${a.question.label.sub ?? ""} = ${formatValue(a.value, a.unit)}`).join(", ");

// In every topic, these seeds pick a different template each.
const PINNED_SEEDS = [1, 4, 7, 12];

const PINS: Record<Topic, Record<Difficulty, readonly string[]>> = {
  dcResistive: {
    // By hand, seed 12: V2's 15 V less V1's 7 V drives R1 + R2 = 2.2k + 4.7k, so i = 8 V / 6.9k = 1.16 mA.
    easy: ["ix = 1.00 mA", "iL = 5.02 mA", "vo = 3.35 V", "i = 1.16 mA"],
    medium: ["v = −1.50 V, ps = −1.50 mW", "iL = −1.38 mA, ix = 1.38 mA", "ix = 437 μA, vo = 11.6 V", "vx = 2.84 V, ps = 9.13 mW"],
    hard: [
      "v = 990 mV, ix = 450 μA, ps = −990 μW",
      "iL = 508 μA, vx = 3.46 V, ps = 13.8 mW",
      "ix = 471 μA, vo = 1.97 V, ps = 18.4 mW",
      "i = 406 μA, vx = −1.91 V, ps = −8.53 mW",
    ],
  },
  nodalMesh: {
    // By hand, seed 1: (13 − v)/3.3k + (12 − v)/8.2k = v/1.5k at R2's top gives v = 4.95 V, so iₓ = (13 − 4.95) V / 3.3k = 2.44 mA.
    easy: ["ix = 2.44 mA", "ix = 2.98 mA", "va = 10.5 V", "ix = 2.70 mA"],
    medium: ["ix = −455 μA, vo = 9.54 V", "ix = −370 μA, vo = 10.2 V", "va = 10.5 V, ix = 3.30 mA", "vb = 5.98 V, ix = 470 μA"],
    hard: [
      "ix = −1.53 mA, iy = −2.08 mA, vo = 2.55 V",
      "ix = −2.94 mA, iy = 2.86 mA, ps = 3.68 mW",
      "va = 6.97 V, vb = 11.4 V, ix = −4.21 mA",
      "vb = 351 mV, ix = −2.11 mA, vo = −7.35 V",
    ],
  },
  thevenin: {
    // By hand, seed 7: with V1 shorted, R1 and R2 are in parallel across the port: 2.7k · 3.3k / 6k = 1.485 kΩ, printed 1.49 kΩ.
    easy: ["VTh = 30.3 V", "Pmax = 2.20 mW", "RTh = 1.49 kΩ", "RTh = 8.30 kΩ"],
    medium: ["VTh = −31.8 V, RTh = 3.63 kΩ", "RTh = 2.12 kΩ, Pmax = 886 μW", "VTh = 8.58 V, RTh = 1.22 kΩ", "IN = −1.63 mA, RTh = 1.27 kΩ"],
    hard: [
      "VTh = −11.5 V, RTh = 3.71 kΩ, Pmax = 8.90 mW",
      "VTh = 2.74 V, RTh = 3.92 kΩ, Pmax = 479 μW",
      "VTh = 8.58 V, RTh = 3.42 kΩ, IN = 2.51 mA",
      "IN = 836 μA, RTh = 2.47 kΩ, Pmax = 432 μW",
    ],
  },
  dependentSources: {
    // By hand, seed 7: 20 V = 3.9k·i + 3vₓ + 5.6k·i with vₓ = 3.9k·i, so i = 20 V / 21.2k = 943 μA.
    easy: ["io = 2.61 mA", "io = 2.86 mA", "io = 943 μA", "io = 782 μA"],
    medium: ["io = −4.63 mA, vo = −17.5 V", "vo = −7.01 V, ps = 6.37 mW", "vo = 5.96 V, ps = 66.0 mW", "io = −6.80 mA, vo = 17.7 V"],
    hard: [
      "VTh = 7.17 V, RTh = 5.34 kΩ, Pmax = 2.41 mW",
      "VTh = 710 mV, RTh = 6.71 kΩ, Pmax = 18.8 μW",
      "VTh = 14.9 V, RTh = 8.92 kΩ, Pmax = 6.25 mW",
      "VTh = 15.5 V, RTh = 2.29 kΩ, Pmax = 26.3 mW",
    ],
  },
};

// Any change to generation output for a URL already shared must fail here, and so must a template
// that no pin draws.
test("pinned worksheets keep their answers and draw every registered template", () => {
  const pinned = new Set<string>();
  for (const topic of availableTopics) {
    for (const difficulty of DIFFICULTIES) {
      const problems = buildWorksheet({ version: 1, difficulty, topics: [topic], seeds: PINNED_SEEDS });
      assert.deepEqual(problems.map(answerLine), PINS[topic][difficulty], `${topic} ${difficulty}`);
      for (const problem of problems) pinned.add(problem.templateId);
    }
  }
  const registered = Object.values(templatesByTopic).flatMap((templates) => templates.map((t) => t.id));
  assert.deepEqual([...pinned].sort(), registered.sort());
});

// By hand, with n3 the node between E1 and R3. E1 holds vₓ − n3 = 0.5vₓ, so n3 = vₓ/2. Around the
// supernode of E1's two ends, iₓ from R1 and 3iₓ from F1 come in, vₓ/2k leaves through R2 and the
// rest leaves through R3, with iₓ = (10 − vₓ)/2k from R1.
// Port open: R3 carries nothing, so 4iₓ = vₓ/2k, giving iₓ = 1 mA, vₓ = 8 V and V_Th = n3 = 4 V.
// Port shorted: R3 carries n3/1.8k = vₓ/3.6k, so 4iₓ = vₓ/2k + vₓ/3.6k, giving iₓ = 1.4 mA,
// vₓ = 7.2 V and I_N = 3.6 V / 1.8k = 2 mA.
// R_Th = 4 V / 2 mA = 2 kΩ, and P_max = (4 V)² / (4 · 2 kΩ) = 2 mW.
test("port answers of the reference draft match a hand analysis", () => {
  const answers = answerDraft(referenceDraft);
  if (answers === null) assert.fail("the reference draft is accepted");
  const expected: [number, Unit][] = [
    [4, "V"],
    [2000, "Ω"],
    [2e-3, "A"],
    [2e-3, "W"],
  ];
  assert.equal(answers.length, expected.length);
  answers.forEach((answer, k) => {
    const [want, unit] = expected[k] ?? assert.fail(`no answer ${k}`);
    assert.equal(answer.unit, unit);
    assert.ok(Math.abs(answer.value - want) <= 1e-9 * want, `${answer.question.label.main}: ${answer.value} vs ${want}`);
  });
  assert.deepEqual(
    answers.map((a) => formatValue(a.value, a.unit)),
    ["4.00 V", "2.00 kΩ", "2.00 mA", "2.00 mW"],
  );
});

function withPart(draft: Draft, id: PartId, change: (part: Part) => Part): Draft {
  const parts = draft.schematic.circuit.parts.map((p) => (p.id === id ? change(p) : p));
  return { ...draft, schematic: { ...draft.schematic, circuit: { parts } } };
}

test("a port no independent source drives, or one with a negative resistance, gets no answers", () => {
  const [, resistance, norton] = referenceDraft.questions;
  if (resistance === undefined || norton === undefined) assert.fail("the reference draft asks R_Th and I_N");
  const powered = (volts: number) => withPart(referenceDraft, "V1", (p) => (p.kind === "voltageSource" ? { ...p, volts } : p));
  assert.equal(answerDraft(powered(0)), null);
  // 10 μV still gives R_Th = 2 kΩ, but only through I_N = 2 nA, below the smallest current answer.
  assert.equal(answerDraft({ ...powered(10e-6), questions: [resistance] }), null);
  assert.notEqual(answerDraft({ ...powered(10e-3), questions: [resistance] }), null);
  // E1 = 7vₓ turns n3 to −6vₓ: V_Th = −48 V over R_Th = 1.8k − 6/2.5 mS = −600 Ω, so I_N = 80 mA.
  const negative = withPart(referenceDraft, "E1", (p) => (p.kind === "vcvs" ? { ...p, gain: 7 } : p));
  assert.equal(answerDraft(negative), null);
  assert.equal(answerDraft({ ...negative, questions: [norton] }), null);
  assert.notEqual(answerDraft({ ...referenceDraft, questions: [norton] }), null);
});
