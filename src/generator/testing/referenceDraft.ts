import type { Draft, Port } from "../model.ts";

// Every step 4 feature in one hand-checkable draft: a cccs with its current mark, a vcvs with its
// voltage mark, and a port asked all four port questions.
//
// (0,0) ─ R1 2k ─ (3,0) ─ E1 0.5vₓ ─ (6,0) ─ R3 1.8k ─ (9,0) ── (10,0) o a
//   │      iₓ →      │                   │
//   V1 10 V          R2 2k, vₓ + at top  F1 3iₓ, upward
//   │                │                   │
// (0,3) ─────────── (3,3) ─────────────── (6,3) ──────────────── (10,3) o b, ground at (0,3)
export const referencePort: Port = { a: "10,0", b: "10,3" };

export const referenceDraft: Draft = {
  schematic: {
    circuit: {
      parts: [
        { kind: "voltageSource", id: "V1", a: "0,0", b: "0,3", volts: 10 },
        { kind: "resistor", id: "R1", a: "0,0", b: "3,0", ohms: 2000 },
        { kind: "resistor", id: "R2", a: "3,0", b: "3,3", ohms: 2000 },
        { kind: "vcvs", id: "E1", a: "3,0", b: "6,0", controlA: "3,0", controlB: "3,3", gain: 0.5 },
        { kind: "cccs", id: "F1", a: "6,3", b: "6,0", controlPart: "R1", gain: 3 },
        { kind: "resistor", id: "R3", a: "6,0", b: "9,0", ohms: 1800 },
      ],
    },
    wires: [
      ["0,3", "3,3"],
      ["3,3", "6,3"],
      ["6,3", "10,3"],
      ["9,0", "10,0"],
    ],
    ground: "0,3",
    controlMarks: [
      { label: { main: "i", sub: "x" }, quantity: { kind: "current", part: "R1" } },
      { label: { main: "v", sub: "x" }, quantity: { kind: "voltage", part: "R2" } },
    ],
  },
  questions: [
    { label: { main: "V", sub: "Th" }, quantity: { kind: "theveninVoltage", port: referencePort } },
    { label: { main: "R", sub: "Th" }, quantity: { kind: "theveninResistance", port: referencePort } },
    { label: { main: "I", sub: "N" }, quantity: { kind: "nortonCurrent", port: referencePort } },
    { label: { main: "P", sub: "max" }, quantity: { kind: "maxPower", port: referencePort } },
  ],
};
