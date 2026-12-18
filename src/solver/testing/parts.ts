import type { NodeId, Part, PartId } from "../circuit.ts";

export const R = (id: PartId, a: NodeId, b: NodeId, ohms: number): Part => ({ kind: "resistor", id, a, b, ohms });
export const V = (id: PartId, a: NodeId, b: NodeId, volts: number): Part => ({ kind: "voltageSource", id, a, b, volts });
export const I = (id: PartId, a: NodeId, b: NodeId, amps: number): Part => ({ kind: "currentSource", id, a, b, amps });
export const E = (id: PartId, a: NodeId, b: NodeId, controlA: NodeId, controlB: NodeId, gain: number): Part => ({
  kind: "vcvs",
  id,
  a,
  b,
  controlA,
  controlB,
  gain,
});
export const G = (id: PartId, a: NodeId, b: NodeId, controlA: NodeId, controlB: NodeId, gain: number): Part => ({
  kind: "vccs",
  id,
  a,
  b,
  controlA,
  controlB,
  gain,
});
export const H = (id: PartId, a: NodeId, b: NodeId, controlPart: PartId, gain: number): Part => ({
  kind: "ccvs",
  id,
  a,
  b,
  controlPart,
  gain,
});
export const F = (id: PartId, a: NodeId, b: NodeId, controlPart: PartId, gain: number): Part => ({
  kind: "cccs",
  id,
  a,
  b,
  controlPart,
  gain,
});
