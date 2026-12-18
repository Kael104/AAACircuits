import { formatGain, formatValue } from "../generator/format.ts";
import type { Label, Question, Schematic } from "../generator/model.ts";
import { controlMarksOf, pointOf, portsOf } from "../generator/schematic.ts";
import type { Point } from "../generator/schematic.ts";
import type { Part, PartId, PartKind } from "../solver/circuit.ts";
import { num, partLabel, textBounds, textSvg } from "./text.ts";
import type { Anchor, Run, TextSpec } from "./text.ts";

const MAX_UNIT = 40;
const SIDE_ROOM = 84;
// Above the highest ink, so nothing touches the figure's top edge.
const TOP_MARGIN = 4;
const STROKE_WIDTH = 1.5;
const LABEL_SIZE = 12;
const LABEL_LINE = 15;
// From a 12 px baseline to the visual middle of lowercase-and-digit text.
const HALF_X_HEIGHT = 4;
const SIGN_RADIUS = 3.5;
const ARROW_HALF_WIDTH = 3.5;
// Between a mark's label and the arrow or part it labels.
const MARK_CLEARANCE = 3.5;
// Between a voltage mark's label and its + and −.
const SIGN_CLEARANCE = 6;

type Outline = "zigzag" | "circle" | "diamond";
type Inner = "none" | "polarity" | "arrow";

const OUTLINE_SIZE: Record<Outline, { halfLength: number; halfWidth: number }> = {
  zigzag: { halfLength: 22, halfWidth: 7 },
  circle: { halfLength: 15, halfWidth: 15 },
  diamond: { halfLength: 18, halfWidth: 18 },
};

function symbolOf(kind: PartKind): { outline: Outline; inner: Inner } {
  switch (kind) {
    case "resistor":
      return { outline: "zigzag", inner: "none" };
    case "voltageSource":
      return { outline: "circle", inner: "polarity" };
    case "currentSource":
      return { outline: "circle", inner: "arrow" };
    case "vcvs":
    case "ccvs":
      return { outline: "diamond", inner: "polarity" };
    case "vccs":
    case "cccs":
      return { outline: "diamond", inner: "arrow" };
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

// A dependent source reads as its gain times the label of its control mark: "2iₓ", "0.5vₓ".
function valueText(schematic: Schematic, part: Part): readonly Run[] {
  switch (part.kind) {
    case "resistor":
      return [formatValue(part.ohms, "Ω")];
    case "voltageSource":
      return [formatValue(part.volts, "V")];
    case "currentSource":
      return [formatValue(part.amps, "A")];
    case "vcvs":
    case "vccs":
    case "ccvs":
    case "cccs": {
      const [mark] = controlMarksOf(schematic, part) ?? [];
      if (mark === undefined) throw new Error(`${part.id} has no control mark`);
      return [formatGain(part.gain), mark.label];
    }
    default: {
      const _exhaustive: never = part;
      return _exhaustive;
    }
  }
}

type Path =
  | { kind: "line"; from: Point; to: Point }
  | { kind: "polyline" | "polygon"; points: readonly Point[] }
  | { kind: "circle"; center: Point; r: number };

// Terminals are painted white over the wire that ends in them.
type Ink = { strokes: Path[]; fills: Path[]; terminals: Path[]; texts: TextSpec[] };

// A part's own coordinates: t runs along the part from a to b, s runs toward its label side.
type Frame = { mid: Point; along: Point; out: Point; halfLength: number; halfWidth: number };

function at(f: Frame, t: number, s: number): Point {
  return { x: f.mid.x + f.along.x * t + f.out.x * s, y: f.mid.y + f.along.y * t + f.out.y * s };
}

const line = (from: Point, to: Point): Path => ({ kind: "line", from, to });
const circle = (center: Point, r: number): Path => ({ kind: "circle", center, r });

function pathSvg(path: Path, dy: number): string {
  switch (path.kind) {
    case "line": {
      const { from, to } = path;
      return `<line x1="${num(from.x)}" y1="${num(from.y + dy)}" x2="${num(to.x)}" y2="${num(to.y + dy)}"/>`;
    }
    case "polyline":
    case "polygon":
      return `<${path.kind} points="${path.points.map((p) => `${num(p.x)},${num(p.y + dy)}`).join(" ")}"/>`;
    case "circle":
      return `<circle cx="${num(path.center.x)}" cy="${num(path.center.y + dy)}" r="${num(path.r)}"/>`;
    default: {
      const _exhaustive: never = path;
      return _exhaustive;
    }
  }
}

function pathSpan(path: Path): { top: number; bottom: number } {
  switch (path.kind) {
    case "line":
      return { top: Math.min(path.from.y, path.to.y), bottom: Math.max(path.from.y, path.to.y) };
    case "polyline":
    case "polygon": {
      const ys = path.points.map((p) => p.y);
      return { top: Math.min(...ys), bottom: Math.max(...ys) };
    }
    case "circle":
      return { top: path.center.y - path.r, bottom: path.center.y + path.r };
    default: {
      const _exhaustive: never = path;
      return _exhaustive;
    }
  }
}

// The highest and lowest ink: strokes at their full width, text by its font metrics.
function verticalExtent(ink: Ink): { top: number; bottom: number } {
  const stroked = [...ink.strokes, ...ink.terminals].map(pathSpan).map(({ top, bottom }) => ({
    top: top - STROKE_WIDTH / 2,
    bottom: bottom + STROKE_WIDTH / 2,
  }));
  const spans = [...stroked, ...ink.fills.map(pathSpan), ...ink.texts.map(textBounds)];
  return { top: Math.min(...spans.map((s) => s.top)), bottom: Math.max(...spans.map((s) => s.bottom)) };
}

function plusSign(ink: Ink, c: Point): void {
  const r = SIGN_RADIUS;
  ink.strokes.push(line({ x: c.x - r, y: c.y }, { x: c.x + r, y: c.y }), line({ x: c.x, y: c.y - r }, { x: c.x, y: c.y + r }));
}

function minusSign(ink: Ink, c: Point): void {
  ink.strokes.push(line({ x: c.x - SIGN_RADIUS, y: c.y }, { x: c.x + SIGN_RADIUS, y: c.y }));
}

function arrow(ink: Ink, from: Point, to: Point): void {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const d = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const [head, half] = [7, ARROW_HALF_WIDTH];
  const base = { x: to.x - d.x * head, y: to.y - d.y * head };
  ink.strokes.push(line(from, base));
  ink.fills.push({
    kind: "polygon",
    points: [to, { x: base.x - d.y * half, y: base.y + d.x * half }, { x: base.x + d.y * half, y: base.y - d.x * half }],
  });
}

const labelText = (runs: readonly Run[], p: Point, anchor: Anchor): TextSpec => ({ runs, x: p.x, y: p.y, size: LABEL_SIZE, anchor });

function text(ink: Ink, runs: readonly Run[], p: Point, anchor: Anchor): void {
  ink.texts.push(labelText(runs, p, anchor));
}

// Lines of text beside the part on its label side, `gap` clear of the part's axis.
function textBeside(ink: Ink, f: Frame, gap: number, lines: readonly (readonly Run[])[]): void {
  if (f.out.y === 0) {
    const top = f.mid.y - (lines.length * LABEL_LINE) / 2 + LABEL_LINE - 3;
    lines.forEach((runs, i) => text(ink, runs, { x: f.mid.x + f.out.x * gap, y: top + i * LABEL_LINE }, f.out.x > 0 ? "start" : "end"));
    return;
  }
  const first = f.out.y > 0 ? f.mid.y + gap + 9 : f.mid.y - gap - 3 - (lines.length - 1) * LABEL_LINE;
  lines.forEach((runs, i) => text(ink, runs, { x: f.mid.x, y: first + i * LABEL_LINE }, "middle"));
}

const centeredText = (runs: readonly Run[], c: Point): TextSpec => labelText(runs, { x: c.x, y: c.y + HALF_X_HEIGHT }, "middle");

// How far a label centred on its point reaches from it along the unit axis `d`.
function reach(label: Label, d: Point): number {
  const box = textBounds(centeredText([label], { x: 0, y: 0 }));
  if (d.x !== 0) return d.x > 0 ? box.right : -box.left;
  return d.y > 0 ? box.bottom : -box.top;
}

function drawPart(ink: Ink, part: Part, value: readonly Run[], a: Point, b: Point, out: Point): Frame {
  const { outline, inner } = symbolOf(part.kind);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const f: Frame = {
    mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    along: { x: (b.x - a.x) / length, y: (b.y - a.y) / length },
    out,
    ...OUTLINE_SIZE[outline],
  };
  const { halfLength: hl, halfWidth: hw } = f;
  ink.strokes.push(line(a, at(f, -hl, 0)), line(at(f, hl, 0), b));
  if (outline === "zigzag") {
    const peaks = [-5, -3, -1, 1, 3, 5].map((k, i) => at(f, (k * hl) / 6, i % 2 === 0 ? hw : -hw));
    ink.strokes.push({ kind: "polyline", points: [at(f, -hl, 0), ...peaks, at(f, hl, 0)] });
  }
  if (outline === "circle") ink.strokes.push(circle(f.mid, hl));
  if (outline === "diamond") ink.strokes.push({ kind: "polygon", points: [at(f, -hl, 0), at(f, 0, hw), at(f, hl, 0), at(f, 0, -hw)] });
  if (inner === "polarity") {
    plusSign(ink, at(f, -0.45 * hl, 0));
    minusSign(ink, at(f, 0.45 * hl, 0));
  }
  if (inner === "arrow") arrow(ink, at(f, -0.62 * hl, 0), at(f, 0.62 * hl, 0));
  textBeside(ink, f, hw + 6, [[partLabel(part.id)], value]);
  return f;
}

// The arrow and the marks for asked quantities sit on the side away from the part's labels.
function drawCurrentMark(ink: Ink, f: Frame, label: Label): void {
  const s = -(f.halfWidth + 8);
  arrow(ink, at(f, -11, s), at(f, 11, s));
  ink.texts.push(centeredText([label], at(f, 0, s - ARROW_HALF_WIDTH - MARK_CLEARANCE - reach(label, f.out))));
}

// The + and − sit near the part's ends, or further out when the label would crowd them.
function drawVoltageMark(ink: Ink, f: Frame, label: Label): void {
  const s = -(f.halfWidth + MARK_CLEARANCE + reach(label, f.out));
  const halfLabel = Math.max(reach(label, f.along), reach(label, { x: -f.along.x, y: -f.along.y }));
  const t = Math.max(f.halfLength - 3, halfLabel + SIGN_CLEARANCE + SIGN_RADIUS);
  plusSign(ink, at(f, -t, s));
  minusSign(ink, at(f, t, s));
  ink.texts.push(centeredText([label], at(f, 0, s)));
}

function drawGround(ink: Ink, g: Point): void {
  ink.strokes.push(line(g, { x: g.x, y: g.y + 10 }));
  [11, 7, 3].forEach((half, i) => ink.strokes.push(line({ x: g.x - half, y: g.y + 10 + 4 * i }, { x: g.x + half, y: g.y + 10 + 4 * i })));
}

const TERMINAL_RADIUS = 3.5;
const RIGHT: Point = { x: 1, y: 0 };
const SIDES: readonly Point[] = [RIGHT, { x: -1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 1 }];

// An open terminal lettered on a side no part or wire leaves from, straight past the wire that
// ends in it when there is one. `taken` holds the unit directions of those parts and wires.
function drawTerminal(ink: Ink, p: Point, letter: string, taken: readonly Point[]): void {
  ink.terminals.push(circle(p, TERMINAL_RADIUS));
  const free = (side: Point) => !taken.some((t) => t.x === side.x && t.y === side.y);
  const side = [...taken.map((t) => ({ x: -t.x, y: -t.y })), ...SIDES].find(free) ?? RIGHT;
  const gap = TERMINAL_RADIUS + 4;
  if (side.y === 0) text(ink, [letter], { x: p.x + side.x * gap, y: p.y + HALF_X_HEIGHT }, side.x > 0 ? "start" : "end");
  else text(ink, [letter], { x: p.x, y: side.y > 0 ? p.y + gap + 9 : p.y - gap }, "middle");
}

function required<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) throw new Error(`the schematic has no ${String(key)}`);
  return value;
}

// The schematic laid out in a box `width` wide, with its control marks and the marks for the asked
// questions. The box ends at the lowest ink.
export function schematicFigure(
  schematic: Schematic,
  questions: readonly Question[],
  width: number,
): { body: string; height: number } {
  const { parts } = schematic.circuit;
  const segments = [...parts.map((p): readonly [string, string] => [p.a, p.b]), ...schematic.wires];
  const ends = segments.flat();
  const grid = [...ends, schematic.ground].map(pointOf);
  const [minX, maxX] = [Math.min(...grid.map((p) => p.x)), Math.max(...grid.map((p) => p.x))];
  const [minY, maxY] = [Math.min(...grid.map((p) => p.y)), Math.max(...grid.map((p) => p.y))];
  const unit = Math.min(MAX_UNIT, (width - 2 * SIDE_ROOM) / Math.max(maxX - minX, 1));
  const left = (width - (maxX - minX) * unit) / 2;
  const toPx = (key: string): Point => {
    const p = pointOf(key);
    return { x: left + (p.x - minX) * unit, y: (p.y - minY) * unit };
  };

  const ink: Ink = { strokes: [], fills: [], terminals: [], texts: [] };
  for (const [p, q] of schematic.wires) ink.strokes.push(line(toPx(p), toPx(q)));
  const frames = new Map<PartId, Frame>(
    parts.map((part) => {
      const [a, b] = [pointOf(part.a), pointOf(part.b)];
      const out = a.x === b.x ? { x: a.x === minX ? -1 : 1, y: 0 } : { x: 0, y: a.y === maxY ? 1 : -1 };
      return [part.id, drawPart(ink, part, valueText(schematic, part), toPx(part.a), toPx(part.b), out)];
    }),
  );
  const degree = new Map<string, number>();
  for (const end of ends) degree.set(end, (degree.get(end) ?? 0) + 1);
  for (const [point, count] of degree) if (count >= 3) ink.fills.push(circle(toPx(point), 3));
  drawGround(ink, toPx(schematic.ground));

  for (const { label, quantity } of [...schematic.controlMarks, ...questions]) {
    switch (quantity.kind) {
      case "current":
        drawCurrentMark(ink, required(frames, quantity.part), label);
        break;
      case "voltage":
        drawVoltageMark(ink, required(frames, quantity.part), label);
        break;
      case "power":
        break;
      case "nodeVoltage": {
        const p = toPx(quantity.node);
        ink.fills.push(circle(p, 3.5));
        text(ink, [label], { x: p.x + 6, y: p.y - 7 }, "start");
        break;
      }
      case "theveninVoltage":
      case "theveninResistance":
      case "nortonCurrent":
      case "maxPower":
        break;
      default: {
        const _exhaustive: never = quantity;
        return _exhaustive;
      }
    }
  }

  const directionsFrom = (key: string): Point[] =>
    segments
      .flatMap(([p, q]) => (p === key ? [q] : q === key ? [p] : []))
      .map((other) => {
        const [from, to] = [pointOf(key), pointOf(other)];
        return { x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) };
      });
  const terminal = (key: string, letter: string) => drawTerminal(ink, toPx(key), letter, directionsFrom(key));
  for (const { a, b } of portsOf(questions)) {
    terminal(a, "a");
    terminal(b, "b");
  }

  // Laid out with the top row at y = 0, then moved down to sit TOP_MARGIN under the figure's top edge.
  const { top, bottom } = verticalExtent(ink);
  const dy = TOP_MARGIN - top;
  const paths = (list: readonly Path[]) => list.map((p) => pathSvg(p, dy)).join("");
  const body =
    `<g fill="none" stroke="black" stroke-width="${STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round">${paths(ink.strokes)}</g>` +
    `<g fill="black" stroke="none">${paths(ink.fills)}</g>` +
    (ink.terminals.length > 0 ? `<g fill="white" stroke="black" stroke-width="${STROKE_WIDTH}">${paths(ink.terminals)}</g>` : "") +
    ink.texts.map((t) => textSvg({ ...t, y: t.y + dy })).join("");
  return { body, height: Math.ceil(bottom + dy) };
}
