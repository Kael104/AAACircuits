import assert from "node:assert/strict";
import { test } from "node:test";
import { DOMParser, Element, onWarningStopParsing } from "@xmldom/xmldom";
import type { Node } from "@xmldom/xmldom";
import { formatValue } from "../generator/format.ts";
import { answerDraft } from "../generator/generate.ts";
import { createRng } from "../generator/rng.ts";
import { availableTopics, templatesByTopic } from "../generator/templates/index.ts";
import type { Difficulty, Label, Problem } from "../generator/model.ts";
import { referenceDraft } from "../generator/testing/referenceDraft.ts";
import { answerKeySvg, problemSvg } from "./problemSvg.ts";

const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
const UNICODE_SUBSCRIPTS = /[\u2080-\u209f]/;

const SEEDS_PER_TEMPLATE = 50;

// Every registered template at every difficulty, built directly so each template is drawn
// however generateProblem happens to pick among a topic's templates.
function problems(): Problem[] {
  return availableTopics.flatMap((topic) =>
    templatesByTopic[topic].flatMap((template) =>
      DIFFICULTIES.flatMap((difficulty) =>
        Array.from({ length: SEEDS_PER_TEMPLATE }, (_, i): Problem[] => {
          const seed = i + 1;
          const draft = template.build(createRng(seed), difficulty);
          const answers = answerDraft(draft);
          if (answers === null) return [];
          return [{ topic, templateId: template.id, seed, difficulty, schematic: draft.schematic, answers }];
        }).flat(),
      ),
    ),
  );
}

function children(node: Node): Element[] {
  return Array.from(node.childNodes).filter((child) => child instanceof Element);
}

function descendants(node: Node): Element[] {
  return children(node).flatMap((child) => [child, ...descendants(child)]);
}

// A <text> as a reader sees it, with lowered tspans written as _{...}: "Find i_{x}, the current through R_{3}".
function typeset(text: Element): string {
  return Array.from(text.childNodes)
    .map((node) => {
      if (!(node instanceof Element)) return node.nodeValue ?? "";
      const lowered = Number(node.getAttribute("dy") ?? 0) > 0;
      return lowered ? `_{${node.textContent ?? ""}}` : (node.textContent ?? "");
    })
    .join("");
}

const written = (label: Label) => (label.sub === undefined ? label.main : `${label.main}_{${label.sub}}`);

// Parses the markup strictly and checks what holds for every rendered SVG; returns its texts.
function parsed({ svg, width, height }: { svg: string; width: number; height: number }): string[] {
  assert.doesNotMatch(svg, UNICODE_SUBSCRIPTS);
  const root = new DOMParser({ onError: onWarningStopParsing }).parseFromString(svg, "image/svg+xml").documentElement;
  if (root === null) assert.fail("no root element");
  assert.equal(root.tagName, "svg");
  assert.equal(root.getAttribute("width"), String(width));
  assert.equal(root.getAttribute("height"), String(height));
  assert.equal(root.getAttribute("viewBox"), `0 0 ${width} ${height}`);
  const elements = descendants(root);
  for (const element of elements) {
    assert.equal(element.getAttribute("class"), null);
    assert.equal(element.getAttribute("style"), null);
    for (const paint of ["fill", "stroke"]) {
      const value = element.getAttribute(paint);
      assert.ok(value === null || value === "black" || value === "none" || (paint === "fill" && value === "white"), `${paint}="${value}"`);
    }
  }
  const texts = elements.filter((e) => e.tagName === "text");
  for (const text of texts) assert.equal(text.getAttribute("font-family"), "Noto Sans");
  return texts.map(typeset);
}

test("problem SVGs are well-formed, self-contained and label every part and every asked quantity", () => {
  for (const problem of problems()) {
    const rendered = problemSvg(problem, { number: 7 });
    assert.equal(rendered.width, 500);
    const texts = parsed(rendered);
    for (const part of problem.schematic.circuit.parts) {
      const name = written({ main: part.id.slice(0, 1), sub: part.id.slice(1) });
      assert.ok(texts.includes(name), `${name} is drawn`);
    }
    for (const { question } of problem.answers) {
      const label = written(question.label);
      if ("port" in question.quantity) assert.ok(texts.includes("a") && texts.includes("b"), "the port is lettered");
      else if (question.quantity.kind !== "power") assert.ok(texts.includes(label), `${label} is drawn`);
      assert.ok(texts.some((t) => t.startsWith(`Find ${label}, `)), `${label} is asked`);
    }
    assert.ok(texts.includes("7."));
  }
});

test("question sentences name the part and the sense", () => {
  const texts = parsed(problemSvg(problems().find((p) => p.difficulty === "hard") ?? assert.fail(), { number: 1 }));
  assert.ok(texts.some((t) => /^Find i_\{x\}, the current through R_\{\d\} in the direction shown\.$/.test(t)), texts.join("\n"));
  assert.ok(texts.some((t) => /^Find v_\{o\}, the voltage across R_\{\d\} with the polarity shown\.$/.test(t)), texts.join("\n"));
  assert.ok(texts.some((t) => /^Find p_\{s\}, the power delivered by [VI]_\{1\}\.$/.test(t)), texts.join("\n"));
});

test("the answer key lists every answer by its label", () => {
  const all = problems();
  const rendered = answerKeySvg(all.slice(0, 10));
  const texts = parsed(rendered);
  all.slice(0, 10).forEach((problem, i) => {
    assert.ok(texts.includes(`${i + 1}.`));
    const line = problem.answers.map((a) => `${written(a.question.label)} = ${formatValue(a.value, a.unit)}`).join(", ");
    assert.ok(texts.includes(line), `missing "${line}"`);
  });
});

test("every part kind, control marks, a node voltage and text needing escapes render well-formed", () => {
  const problem: Problem = {
    topic: "dependentSources",
    templateId: "handDrawn",
    seed: 0,
    difficulty: "hard",
    schematic: {
      circuit: {
        parts: [
          { kind: "voltageSource", id: "V1", a: "0,0", b: "0,3", volts: 12 },
          { kind: "ccvs", id: "H1", a: "0,0", b: "3,0", controlPart: "R1", gain: 1000 },
          { kind: "vcvs", id: "E1", a: "3,0", b: "3,3", controlA: "0,0", controlB: "0,3", gain: 2 },
          { kind: "cccs", id: "F1", a: "3,0", b: "6,0", controlPart: "R1", gain: 3 },
          { kind: "vccs", id: "G1", a: "6,3", b: "6,0", controlA: "0,0", controlB: "0,3", gain: 1e-3 },
          { kind: "currentSource", id: "I1", a: "9,0", b: "6,0", amps: 2e-3 },
          { kind: "resistor", id: "R1", a: "9,0", b: "9,3", ohms: 4700 },
        ],
      },
      wires: [
        ["0,3", "3,3"],
        ["3,3", "6,3"],
        ["6,3", "9,3"],
      ],
      ground: "0,3",
      controlMarks: [
        { label: { main: "i", sub: "x" }, quantity: { kind: "current", part: "R1" } },
        { label: { main: "v", sub: "x" }, quantity: { kind: "voltage", part: "V1" } },
      ],
    },
    answers: [
      { question: { label: { main: "v", sub: "a" }, quantity: { kind: "nodeVoltage", node: "3,0" } }, value: 1, unit: "V" },
      { question: { label: { main: "<i&", sub: "\"'>" }, quantity: { kind: "current", part: "I1" } }, value: 1e-3, unit: "A" },
    ],
  };
  const texts = parsed(problemSvg(problem, { number: 10 }));
  const expected = ["V_{1}", "H_{1}", "E_{1}", "F_{1}", "G_{1}", "I_{1}", "R_{1}", "v_{a}", `<i&_{"'>}`, "4.70 kΩ", "2.00 mA", "10."];
  const dependentValues = ["1000i_{x}", "2v_{x}", "3i_{x}", "0.001v_{x}", "i_{x}", "v_{x}"];
  for (const name of [...expected, ...dependentValues]) {
    assert.ok(texts.includes(name), `${name} is drawn`);
  }
  assert.ok(texts.includes("Find v_{a}, the voltage at the marked node with respect to ground."));
});

// V1 and I1 carry voltage marks. I1 and R3 lie on the bottom rail, so their names and values print below it.
const bottomRail: Problem = {
  topic: "nodalMesh",
  templateId: "handDrawn",
  seed: 0,
  difficulty: "hard",
  schematic: {
    circuit: {
      parts: [
        { kind: "voltageSource", id: "V1", a: "0,0", b: "0,3", volts: 12 },
        { kind: "resistor", id: "R1", a: "0,0", b: "3,0", ohms: 1000 },
        { kind: "resistor", id: "R2", a: "3,0", b: "3,3", ohms: 2200 },
        { kind: "currentSource", id: "I1", a: "3,3", b: "0,3", amps: 2e-3 },
        { kind: "resistor", id: "R3", a: "3,3", b: "6,3", ohms: 1500 },
        { kind: "resistor", id: "R4", a: "6,0", b: "6,3", ohms: 4700 },
      ],
    },
    wires: [["3,0", "6,0"]],
    ground: "0,3",
    controlMarks: [],
  },
  answers: [
    { question: { label: { main: "v", sub: "o" }, quantity: { kind: "voltage", part: "I1" } }, value: 1, unit: "V" },
    { question: { label: { main: "v", sub: "s" }, quantity: { kind: "voltage", part: "V1" } }, value: 1, unit: "V" },
    { question: { label: { main: "i", sub: "x" }, quantity: { kind: "current", part: "R3" } }, value: 1e-3, unit: "A" },
  ],
};

type Placed = { text: string; x: number; y: number };
type Line = { x1: number; y1: number; x2: number; y2: number };

function geometry(svg: string): { texts: Placed[]; lines: Line[] } {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement ?? assert.fail("no root element");
  const elements = descendants(root);
  const at = (e: Element, name: string) => Number(e.getAttribute(name));
  return {
    texts: elements.filter((e) => e.tagName === "text").map((e) => ({ text: typeset(e), x: at(e, "x"), y: at(e, "y") })),
    lines: elements.filter((e) => e.tagName === "line").map((e) => ({ x1: at(e, "x1"), y1: at(e, "y1"), x2: at(e, "x2"), y2: at(e, "y2") })),
  };
}

test("labels under the bottom rail stay clear of the first question", () => {
  const { texts } = geometry(problemSvg(bottomRail, { number: 1 }).svg);
  const question = (t: Placed) => t.text.startsWith("Find ") || t.text === "1.";
  const firstQuestion = Math.min(...texts.filter(question).map((t) => t.y));
  // 13 px capitals rise 10 px above their baseline and a label's descender drops 3 px, leaving 12 px of air.
  for (const label of texts.filter((t) => !question(t))) assert.ok(firstQuestion - label.y >= 25, `${label.text} at y=${label.y}, question at ${firstQuestion}`);
});

test("a voltage mark on a source keeps its + and − clear of its label", () => {
  const { texts, lines } = geometry(problemSvg(bottomRail, { number: 1 }).svg);
  for (const name of ["v_{o}", "v_{s}"]) {
    const label = texts.find((t) => t.text === name) ?? assert.fail(`${name} is drawn`);
    const centre = { x: label.x, y: label.y - 4 };
    const signs = lines
      .filter((l) => Math.hypot(l.x2 - l.x1, l.y2 - l.y1) === 7)
      .map((l) => ({ x: (l.x1 + l.x2) / 2 - centre.x, y: (l.y1 + l.y2) / 2 - centre.y }))
      .filter((d) => (Math.abs(d.x) < 0.1 || Math.abs(d.y) < 0.1) && Math.hypot(d.x, d.y) < 30);
    assert.ok(signs.length >= 3, `${name} has a + and a −`);
    // Half a label, a 3.5 px sign and 4 px of air.
    for (const d of signs) assert.ok(Math.hypot(d.x, d.y) >= 15, `${name}: a sign ${Math.hypot(d.x, d.y).toFixed(1)} px from the label's centre`);
  }
});

test("the reference draft shows gains on its control marks, one lettered port, and the port questions", () => {
  const answers = answerDraft(referenceDraft) ?? assert.fail("the reference draft is accepted");
  const problem: Problem = { topic: "thevenin", templateId: "reference", seed: 0, difficulty: "hard", schematic: referenceDraft.schematic, answers };
  const texts = parsed(problemSvg(problem, { number: 1 }));
  const count = (text: string) => texts.filter((t) => t === text).length;
  for (const text of ["3i_{x}", "0.5v_{x}", "i_{x}", "v_{x}", "a", "b"]) assert.equal(count(text), 1, `${text} is drawn once`);
  for (const sentence of [
    "1.",
    "Find V_{Th}, the Thévenin voltage between terminals a and b.",
    "Find R_{Th}, the Thévenin resistance seen from terminals a and b.",
    "Find I_{N}, the Norton current from a to b.",
    "Find P_{max}, the most power a load resistor across a and b can absorb.",
  ]) {
    assert.ok(texts.includes(sentence), `missing "${sentence}"`);
  }
  assert.ok(parsed(answerKeySvg([problem])).includes("V_{Th} = 4.00 V, R_{Th} = 2.00 kΩ, I_{N} = 2.00 mA, P_{max} = 2.00 mW"));
});
