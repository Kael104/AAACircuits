import assert from "node:assert/strict";
import { test } from "node:test";
import { formatGain, formatValue } from "./format.ts";

const MU = "\u03bc";
const MINUS = "\u2212";

test("three significant figures, an engineering prefix, a space, then the unit", () => {
  const cases: [number, Parameters<typeof formatValue>[1], string][] = [
    [4.95e-3, "A", "4.95 mA"],
    [12, "V", "12.0 V"],
    [-1.38, "V", `${MINUS}1.38 V`],
    [4700, "Ω", "4.70 kΩ"],
    [470, "Ω", "470 Ω"],
    [1000, "Ω", "1.00 kΩ"],
    [2.2e6, "Ω", "2.20 MΩ"],
    [0.1, "V", "100 mV"],
    [1e-6, "A", `1.00 ${MU}A`],
    [4.7e-8, "A", "47.0 nA"],
    [3.3e-12, "A", "3.30 pA"],
    [-4.567e-4, "W", `${MINUS}457 ${MU}W`],
    [12.345, "V", "12.3 V"],
    [0.0123456, "W", "12.3 mW"],
    [123456, "Ω", "123 kΩ"],
  ];
  for (const [value, unit, expected] of cases) assert.equal(formatValue(value, unit), expected, `${value} ${unit}`);
});

test("rounding up carries across a prefix boundary", () => {
  assert.equal(formatValue(0.9996, "A"), "1.00 A");
  assert.equal(formatValue(999.6e-3, "A"), "1.00 A");
  assert.equal(formatValue(999.5, "Ω"), "1.00 kΩ");
  assert.equal(formatValue(-999.96e-6, "A"), `${MINUS}1.00 mA`);
  assert.equal(formatValue(9.996e-7, "V"), `1.00 ${MU}V`);
  assert.equal(formatValue(99.96, "V"), "100 V");
});

test("zero has no sign and no prefix", () => {
  assert.equal(formatValue(0, "V"), "0.00 V");
  assert.equal(formatValue(-0, "A"), "0.00 A");
});

test("a gain prints up to three significant figures with no trailing zeros and no unit", () => {
  const cases: [number, string][] = [
    [2, "2"],
    [0.5, "0.5"],
    [500, "500"],
    [0.02, "0.02"],
    [1e-3, "0.001"],
    [2.5, "2.5"],
    [0.0333333, "0.0333"],
    [1234, "1230"],
    [-4, `${MINUS}4`],
  ];
  for (const [gain, expected] of cases) assert.equal(formatGain(gain), expected, String(gain));
});

test("the minus is U+2212 and micro is Greek mu U+03BC, never the hyphen or the micro sign", () => {
  const text = formatValue(-2.5e-6, "A");
  assert.equal(text, `${MINUS}2.50 ${MU}A`);
  assert.ok(!text.includes("-") && !text.includes("\u00b5"));
});
