import { GROUND } from "./circuit.ts";
import type { Circuit, NodeId, Part, PartId, Solution, SolveError, SolveResult } from "./circuit.ts";

// constant + Σ coef·v(node) + Σ coef·i(part)
type Expr = {
  constant: number;
  volts: readonly (readonly [NodeId, number])[];
  amps: readonly (readonly [PartId, number])[];
};

// Each part fixes either its own a→b current or its own voltage v(a) - v(b).
// A part that fixes its voltage leaves its current as a free unknown for KCL to settle.
type Law = { fixes: "current" | "voltage"; value: Expr };

function expr({ constant = 0, volts = [], amps = [] }: Partial<Expr>): Expr {
  return { constant, volts, amps };
}

function lawOf(part: Part): Law {
  switch (part.kind) {
    case "resistor":
      return { fixes: "current", value: expr({ volts: [[part.a, 1 / part.ohms], [part.b, -1 / part.ohms]] }) };
    case "currentSource":
      return { fixes: "current", value: expr({ constant: part.amps }) };
    case "vccs":
      return { fixes: "current", value: expr({ volts: [[part.controlA, part.gain], [part.controlB, -part.gain]] }) };
    case "cccs":
      return { fixes: "current", value: expr({ amps: [[part.controlPart, part.gain]] }) };
    case "voltageSource":
      return { fixes: "voltage", value: expr({ constant: part.volts }) };
    case "vcvs":
      return { fixes: "voltage", value: expr({ volts: [[part.controlA, part.gain], [part.controlB, -part.gain]] }) };
    case "ccvs":
      return { fixes: "voltage", value: expr({ amps: [[part.controlPart, part.gain]] }) };
    default: {
      const _exhaustive: never = part;
      return _exhaustive;
    }
  }
}

function hasBadValue(part: Part): boolean {
  switch (part.kind) {
    case "resistor":
      return !(Number.isFinite(part.ohms) && part.ohms > 0);
    case "voltageSource":
      return !Number.isFinite(part.volts);
    case "currentSource":
      return !Number.isFinite(part.amps);
    case "vcvs":
    case "vccs":
    case "ccvs":
    case "cccs":
      return !Number.isFinite(part.gain);
    default: {
      const _exhaustive: never = part;
      return _exhaustive;
    }
  }
}

function required<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) throw new Error(`missing entry ${String(key)}`);
  return value;
}

function findInputError(parts: readonly Part[], laws: ReadonlyMap<PartId, Law>): SolveError | null {
  if (!parts.some((p) => p.a === GROUND || p.b === GROUND)) return { kind: "noGround" };
  const seen = new Set<PartId>();
  for (const { id } of parts) {
    if (seen.has(id)) return { kind: "duplicatePartId", id };
    seen.add(id);
  }
  for (const [part, law] of laws) {
    for (const [controlPart] of law.value.amps) {
      if (!laws.has(controlPart)) return { kind: "unknownControlPart", part, controlPart };
    }
  }
  const bad = parts.find(hasBadValue);
  if (bad !== undefined) return { kind: "badValue", part: bad.id };
  const cycle = findControlCycle(laws);
  if (cycle !== null) return { kind: "controlCycle", parts: cycle };
  return null;
}

// Only current-fixing parts can chain: a voltage-fixing part's current is its own unknown.
function findControlCycle(laws: ReadonlyMap<PartId, Law>): PartId[] | null {
  const settled = new Set<PartId>();
  const visit = (id: PartId, path: readonly PartId[]): PartId[] | null => {
    if (settled.has(id)) return null;
    const repeatAt = path.indexOf(id);
    if (repeatAt >= 0) return path.slice(repeatAt);
    const law = required(laws, id);
    if (law.fixes === "current") {
      for (const [next] of law.value.amps) {
        const cycle = visit(next, [...path, id]);
        if (cycle !== null) return cycle;
      }
    }
    settled.add(id);
    return null;
  };
  for (const id of laws.keys()) {
    const cycle = visit(id, []);
    if (cycle !== null) return cycle;
  }
  return null;
}

// constant + Σ coeffs[column]·x[column]; a missing column has coefficient zero.
type Form = { coeffs: Map<number, number>; constant: number };

function form(coeffs: Iterable<readonly [number, number]> = [], constant = 0): Form {
  return { coeffs: new Map(coeffs), constant };
}

function addScaled(into: Form, from: Form, k: number): void {
  for (const [column, c] of from.coeffs) into.coeffs.set(column, (into.coeffs.get(column) ?? 0) + k * c);
  into.constant += k * from.constant;
}

function evaluate(f: Form, x: ReadonlyMap<number, number>): number {
  let sum = f.constant;
  for (const [column, c] of f.coeffs) sum += c * required(x, column);
  return sum;
}

// Genuine pivots from realistic parts stay above ~1e-9 of the largest entry (a 100 kΩ conductance
// against a 10 kΩ transresistance), while a singular system leaves only rounding noise near 1e-16.
const PIVOT_TOLERANCE = 1e-12;

// Gaussian elimination with partial pivoting on rows meaning `row = 0`; null when singular.
function solveRows(rows: readonly Form[]): Map<number, number> | null {
  const largest = Math.max(0, ...rows.flatMap((r) => [...r.coeffs.values()].map(Math.abs)));
  const remaining = rows.map((r) => form(r.coeffs, r.constant));
  const pivots: { column: number; row: Form }[] = [];
  for (let column = 0; column < rows.length; column++) {
    const magnitude = (r: Form) => Math.abs(r.coeffs.get(column) ?? 0);
    const pivotRow = remaining.reduce((best, r) => (magnitude(r) > magnitude(best) ? r : best));
    if (!(magnitude(pivotRow) > PIVOT_TOLERANCE * largest)) return null;
    remaining.splice(remaining.indexOf(pivotRow), 1);
    const pivot = required(pivotRow.coeffs, column);
    for (const r of remaining) {
      const c = r.coeffs.get(column);
      if (c === undefined) continue;
      addScaled(r, pivotRow, -c / pivot);
      r.coeffs.delete(column);
    }
    pivots.push({ column, row: pivotRow });
  }
  const x = new Map<number, number>();
  for (const { column, row } of pivots.reverse()) {
    const pivot = required(row.coeffs, column);
    row.coeffs.delete(column);
    x.set(column, -evaluate(row, x) / pivot);
  }
  return x;
}

export function solve(circuit: Circuit): SolveResult {
  const { parts } = circuit;
  const laws = new Map(parts.map((p) => [p.id, lawOf(p)]));
  const error = findInputError(parts, laws);
  if (error !== null) return { ok: false, error };

  const nodes = [
    ...new Set([GROUND, ...parts.flatMap((p) => [p.a, p.b, ...required(laws, p.id).value.volts.map(([n]) => n)])]),
  ];
  const nodeColumn = new Map(nodes.filter((n) => n !== GROUND).map((n, i) => [n, i]));
  const voltageFixing = parts.filter((p) => required(laws, p.id).fixes === "voltage");
  const branchColumn = new Map(voltageFixing.map((p, i) => [p.id, nodeColumn.size + i]));

  const voltageForm = (node: NodeId): Form => (node === GROUND ? form() : form([[required(nodeColumn, node), 1]]));
  const exprForm = (e: Expr): Form => {
    const f = form([], e.constant);
    for (const [node, coef] of e.volts) addScaled(f, voltageForm(node), coef);
    for (const [id, coef] of e.amps) addScaled(f, currentForm(id), coef);
    return f;
  };
  const currentForms = new Map<PartId, Form>();
  const currentForm = (id: PartId): Form => {
    const known = currentForms.get(id);
    if (known !== undefined) return known;
    const branch = branchColumn.get(id);
    const f = branch === undefined ? exprForm(required(laws, id).value) : form([[branch, 1]]);
    currentForms.set(id, f);
    return f;
  };

  const kcl = new Map([...nodeColumn.keys()].map((n) => [n, form()]));
  for (const p of parts) {
    const current = currentForm(p.id);
    if (p.a !== GROUND) addScaled(required(kcl, p.a), current, 1);
    if (p.b !== GROUND) addScaled(required(kcl, p.b), current, -1);
  }
  const constraints = voltageFixing.map((p) => {
    const row = form();
    addScaled(row, voltageForm(p.a), 1);
    addScaled(row, voltageForm(p.b), -1);
    addScaled(row, exprForm(required(laws, p.id).value), -1);
    return row;
  });

  const x = solveRows([...kcl.values(), ...constraints]);
  if (x === null) return { ok: false, error: { kind: "singular" } };
  return {
    ok: true,
    solution: {
      nodeVoltage: new Map(nodes.map((n) => [n, evaluate(voltageForm(n), x)])),
      partCurrent: new Map(parts.map((p) => [p.id, evaluate(currentForm(p.id), x)])),
    },
  };
}

export function partVoltage(circuit: Circuit, solution: Solution, id: PartId): number {
  const part = circuit.parts.find((p) => p.id === id);
  if (part === undefined) throw new Error(`no part with id ${id}`);
  return required(solution.nodeVoltage, part.a) - required(solution.nodeVoltage, part.b);
}

export function absorbedPower(circuit: Circuit, solution: Solution, id: PartId): number {
  return partVoltage(circuit, solution, id) * required(solution.partCurrent, id);
}
