import { formatValue } from "../generator/format.ts";
import type { Answer, Problem, Question } from "../generator/model.ts";
import { schematicFigure } from "./schematicSvg.ts";
import { partLabel, svgDocument, textSvg } from "./text.ts";
import type { Run } from "./text.ts";

// Sized in px to drop 1:1 into a PDF content column measured in pt.
const WIDTH = 500;
const TEXT_SIZE = 13;
const LINE = 20;
const INDENT = 30;
const FIRST_BASELINE = 14;
// From the drawing's lowest ink to the top of the first question line, whose capitals start 4 px lower.
const FIGURE_GAP = 16;
// Room under the last baseline for a descender below a lowered subscript.
const BOTTOM_PADDING = 6;

export type RenderedSvg = { svg: string; width: number; height: number };

function questionRuns({ label, quantity }: Question): Run[] {
  switch (quantity.kind) {
    case "current":
      return ["Find ", label, ", the current through ", partLabel(quantity.part), " in the direction shown."];
    case "voltage":
      return ["Find ", label, ", the voltage across ", partLabel(quantity.part), " with the polarity shown."];
    case "power":
      return ["Find ", label, `, the power ${quantity.sense} by `, partLabel(quantity.part), "."];
    case "nodeVoltage":
      return ["Find ", label, ", the voltage at the marked node with respect to ground."];
    case "theveninVoltage":
      return ["Find ", label, ", the Thévenin voltage between terminals a and b."];
    case "theveninResistance":
      return ["Find ", label, ", the Thévenin resistance seen from terminals a and b."];
    case "nortonCurrent":
      return ["Find ", label, ", the Norton current from a to b."];
    case "maxPower":
      return ["Find ", label, ", the most power a load resistor across a and b can absorb."];
    default: {
      const _exhaustive: never = quantity;
      return _exhaustive;
    }
  }
}

// Numbers right-aligned against the indent, so "9." and "10." line up.
function numberedLines(top: number, number: number, lines: readonly (readonly Run[])[]): string {
  const label = textSvg({ runs: [`${number}.`], x: INDENT - 6, y: top + FIRST_BASELINE, size: TEXT_SIZE, anchor: "end" });
  return label + lines.map((runs, i) => textSvg({ runs, x: INDENT, y: top + FIRST_BASELINE + i * LINE, size: TEXT_SIZE })).join("");
}

// The schematic with every question's marks, then the questions, the first one numbered.
export function problemSvg(problem: Problem, { number }: { number: number }): RenderedSvg {
  const questions = problem.answers.map((a) => a.question);
  const figure = schematicFigure(problem.schematic, questions, WIDTH);
  const top = figure.height + FIGURE_GAP;
  const height = top + questions.length * LINE + BOTTOM_PADDING;
  const body = figure.body + numberedLines(top, number, questions.map(questionRuns));
  return { svg: svgDocument(WIDTH, height, body), width: WIDTH, height };
}

function answerRuns(answers: readonly Answer[]): Run[] {
  return answers.flatMap((a, i) => [i === 0 ? "" : ", ", a.question.label, ` = ${formatValue(a.value, a.unit)}`]);
}

// One SVG with a line per problem, "1. i_x = 2.45 mA, v_o = −3.10 V" typeset with subscripts. Ten lines fit on one page.
export function answerKeySvg(problems: readonly Problem[]): RenderedSvg {
  const height = problems.length * LINE + BOTTOM_PADDING;
  const body = problems.map((p, i) => numberedLines(i * LINE, i + 1, [answerRuns(p.answers)])).join("");
  return { svg: svgDocument(WIDTH, height, body), width: WIDTH, height };
}
