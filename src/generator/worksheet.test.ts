import assert from "node:assert/strict";
import { test } from "node:test";
import { generateProblem } from "./generate.ts";
import type { WorksheetSpec } from "./model.ts";
import { availableTopics, templatesByTopic } from "./templates/index.ts";
import { buildWorksheet, newWorksheet, parseWorksheetSpec, worksheetSearch } from "./worksheet.ts";

const roundTrip = (spec: WorksheetSpec) => parseWorksheetSpec(new URLSearchParams(worksheetSearch(spec)));

test("a spec is written as a short query string", () => {
  const spec: WorksheetSpec = { version: 1, difficulty: "medium", topics: ["dcResistive"], seeds: [0, 35, 36, 0xffffffff] };
  // 2^32 − 1 = 1·36^6 + 35·36^5 + 1·36^4 + 4·36^3 + 1·36^2 + 35·36 + 3
  assert.equal(worksheetSearch(spec), "v=1&d=m&t=dcResistive&s=0.z.10.1z141z3");
  const longest = worksheetSearch({ ...spec, seeds: Array.from({ length: 10 }, () => 0xffffffff) });
  assert.ok(longest.length <= 110, `${longest.length} characters`);
});

test("every spec survives the round trip through the URL", () => {
  const specs: WorksheetSpec[] = [
    { version: 1, difficulty: "easy", topics: ["dcResistive"], seeds: [1] },
    { version: 1, difficulty: "medium", topics: ["dcResistive"], seeds: [0, 1, 2, 3, 4, 5, 6, 7, 8, 0xffffffff] },
    { version: 1, difficulty: "hard", topics: ["dcResistive"], seeds: [123456789, 987654321] },
  ];
  for (const spec of specs) assert.deepEqual(roundTrip(spec), spec);
  for (let i = 0; i < 50; i++) {
    const spec = newWorksheet({ difficulty: "hard", topics: ["dcResistive"], count: 10 });
    assert.deepEqual(roundTrip(spec), spec);
  }
});

test("the parser rejects anything that is not a canonical spec", () => {
  const rejected = [
    "",
    "d=m&t=dcResistive&s=1",
    "v=2&d=m&t=dcResistive&s=1",
    "v=1&d=x&t=dcResistive&s=1",
    "v=1&d=medium&t=dcResistive&s=1",
    "v=1&t=dcResistive&s=1",
    "v=1&d=m&t=&s=1",
    "v=1&d=m&s=1",
    "v=1&d=m&t=ohmsLaw&s=1",
    "v=1&d=m&t=dcResistive.ohmsLaw&s=1",
    "v=1&d=m&t=dcResistive.dcResistive&s=1",
    "v=1&d=m&t=dcResistive",
    "v=1&d=m&t=dcResistive&s=",
    "v=1&d=m&t=dcResistive&s=1..2",
    "v=1&d=m&t=dcResistive&s=1.",
    "v=1&d=m&t=dcResistive&s=-1",
    "v=1&d=m&t=dcResistive&s=1Z",
    "v=1&d=m&t=dcResistive&s=01",
    "v=1&d=m&t=dcResistive&s=1z141z4",
    "v=1&d=m&t=dcResistive&s=zzzzzzz",
    "v=1&d=m&t=dcResistive&s=1,2",
    "v=1&d=m&t=dcResistive&s=+1",
    "v=1&d=m&t=dcResistive&s=0.1.2.3.4.5.6.7.8.9.a",
  ];
  for (const search of rejected) assert.equal(parseWorksheetSpec(new URLSearchParams(search)), null, search);
  assert.notEqual(parseWorksheetSpec(new URLSearchParams("v=1&d=m&t=dcResistive&s=1z141z3&utm_source=x")), null);
});

test("a worksheet has one problem per seed, in seed order", () => {
  const spec: WorksheetSpec = { version: 1, difficulty: "hard", topics: ["dcResistive"], seeds: [5, 6, 7] };
  const problems = buildWorksheet(spec);
  assert.deepEqual(
    problems,
    spec.seeds.map((seed) => generateProblem({ topic: "dcResistive", seed, difficulty: "hard" })),
  );
});

test("a new worksheet has the requested number of fresh 32-bit seeds", () => {
  const spec = newWorksheet({ difficulty: "easy", topics: ["dcResistive"], count: 7 });
  assert.equal(spec.seeds.length, 7);
  for (const seed of spec.seeds) assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff);
  assert.ok(new Set(spec.seeds).size > 1);
  assert.equal(buildWorksheet(spec).length, 7);
});

test("only topics with a template are offered, and each template sits under its own topic", () => {
  assert.deepEqual(availableTopics, ["dcResistive", "nodalMesh", "thevenin", "dependentSources"]);
  for (const [topic, templates] of Object.entries(templatesByTopic)) {
    for (const template of templates) assert.equal(template.topic, topic);
  }
});
