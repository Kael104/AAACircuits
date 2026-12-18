// The circuit model shared by the solver, the generator and the drawer.
//
// Conventions, the same for every part:
// - Every part has two terminals, `a` and `b`.
// - The part's voltage is v(a) - v(b).
// - The part's current is the current flowing through it from `a` to `b`.
// - So the power a part absorbs is always voltage * current (passive sign convention).

export const GROUND = "0";

export type NodeId = string;
export type PartId = string;

type TwoTerminal = { id: PartId; a: NodeId; b: NodeId };

export type Part =
  | (TwoTerminal & { kind: "resistor"; ohms: number })
  // v(a) - v(b) = volts
  | (TwoTerminal & { kind: "voltageSource"; volts: number })
  // current from a to b through the source = amps
  | (TwoTerminal & { kind: "currentSource"; amps: number })
  // v(a) - v(b) = gain * (v(controlA) - v(controlB))
  | (TwoTerminal & { kind: "vcvs"; gain: number; controlA: NodeId; controlB: NodeId })
  // current from a to b = gain * (v(controlA) - v(controlB)), gain in siemens
  | (TwoTerminal & { kind: "vccs"; gain: number; controlA: NodeId; controlB: NodeId })
  // v(a) - v(b) = gain * current(controlPart), gain in ohms
  | (TwoTerminal & { kind: "ccvs"; gain: number; controlPart: PartId })
  // current from a to b = gain * current(controlPart)
  | (TwoTerminal & { kind: "cccs"; gain: number; controlPart: PartId });

export type PartKind = Part["kind"];

export type Circuit = { parts: readonly Part[] };

export type Solution = {
  // Every node that appears in the circuit, ground included (always 0).
  nodeVoltage: ReadonlyMap<NodeId, number>;
  // Every part, current from its `a` terminal to its `b` terminal.
  partCurrent: ReadonlyMap<PartId, number>;
};

export type SolveError =
  | { kind: "noGround" }
  | { kind: "duplicatePartId"; id: PartId }
  | { kind: "unknownControlPart"; part: PartId; controlPart: PartId }
  | { kind: "controlCycle"; parts: readonly PartId[] }
  | { kind: "badValue"; part: PartId }
  // No unique solution: a floating node, a loop of voltage sources, a cut set of current sources...
  | { kind: "singular" };

export type SolveResult = { ok: true; solution: Solution } | { ok: false; error: SolveError };
