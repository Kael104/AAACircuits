import type { Unit } from "./model.ts";

type Prefix = { scale: number; symbol: string };

const NONE: Prefix = { scale: 1, symbol: "" };
const PICO: Prefix = { scale: 1e-12, symbol: "p" };
const PREFIXES: readonly Prefix[] = [
  { scale: 1e6, symbol: "M" },
  { scale: 1e3, symbol: "k" },
  NONE,
  { scale: 1e-3, symbol: "m" },
  { scale: 1e-6, symbol: "\u03bc" },
  { scale: 1e-9, symbol: "n" },
  PICO,
];

const MINUS = "\u2212";

// Exactly three significant figures with an engineering prefix: "4.70 kΩ", "12.0 V", "−1.38 mA".
// Rounding happens before the prefix is chosen, so 0.9996 A becomes "1.00 A", not "1000 mA".
export function formatValue(value: number, unit: Unit): string {
  const rounded = Number(Math.abs(value).toPrecision(3));
  const prefix = rounded === 0 ? NONE : (PREFIXES.find((p) => rounded >= p.scale) ?? PICO);
  const mantissa = rounded / prefix.scale;
  const digits = mantissa < 1000 ? mantissa.toPrecision(3) : mantissa.toFixed(0);
  const sign = value < 0 && rounded !== 0 ? MINUS : "";
  return `${sign}${digits} ${prefix.symbol}${unit}`;
}

// A dependent source's gain as it prefixes the controlling quantity: "2", "0.5", "−0.02".
// Up to three significant figures with trailing zeros dropped, and no unit.
export function formatGain(gain: number): string {
  const rounded = Number(Math.abs(gain).toPrecision(3));
  return `${gain < 0 && rounded !== 0 ? MINUS : ""}${rounded}`;
}
