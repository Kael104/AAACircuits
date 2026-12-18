import assert from "node:assert/strict";
import { test } from "node:test";
import { generateProblem } from "../generator/generate.ts";
import type { Difficulty, Problem } from "../generator/model.ts";
import { answerKeySvg, problemSvg } from "../render/problemSvg.ts";
import type { RenderedSvg } from "../render/problemSvg.ts";
import { PAPER_SIZE, layoutWorksheet } from "./layout.ts";
import type { Box, Paper, Size } from "./layout.ts";

const PAPERS: readonly Paper[] = ["a4", "letter"];
const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
// About 1.4 in under every problem for the student's work.
const WORKING_SPACE = 100;

type Item = Size & { id: string };

const item = (id: string, width = 500, height = 260): Item => ({ id, width, height });
const bottom = (box: Box) => box.y + box.height;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

function problems(difficulty: Difficulty, count: number): Problem[] {
  return Array.from({ length: count }, (_, i) => {
    const problem = generateProblem({ topic: "dcResistive", seed: 1000 + i, difficulty });
    if (problem === null) assert.fail(`no ${difficulty} problem for seed ${1000 + i}`);
    return problem;
  });
}

test("problems go two to a page in order, then the answer key gets a page of its own", () => {
  for (let count = 1; count <= 10; count++) {
    const items = Array.from({ length: count }, (_, i) => item(`p${i}`));
    const { pages } = layoutWorksheet({ paper: "a4", problems: items, answerKey: item("key") });
    const problemPages = pages.slice(0, -1).map((page) => (page.kind === "problems" ? page.problems.map((p) => p.item.id) : []));
    const expected = Array.from({ length: Math.ceil(count / 2) }, (_, page) => items.slice(page * 2, page * 2 + 2).map((p) => p.id));
    assert.deepEqual(problemPages, expected, `${count} problems`);
    const last = pages.at(-1);
    assert.equal(last?.kind, "answers");
    assert.equal(last.answerKey.item.id, "key");
  }
});

test("real problems keep their working space and stay inside the frame on both papers", () => {
  for (const paper of PAPERS) {
    for (const difficulty of DIFFICULTIES) {
      const worksheet = problems(difficulty, 10);
      const svgs = worksheet.map((p, i) => problemSvg(p, { number: i + 1 }));
      const { size, frame, pages } = layoutWorksheet({ paper, problems: svgs, answerKey: answerKeySvg(worksheet) });
      assert.deepEqual(size, PAPER_SIZE[paper]);
      assert.ok(frame.left >= 36 && frame.right <= size.width - 36, `${paper} side margins`);
      assert.ok(frame.headerBaseline < frame.ruleY && frame.ruleY < frame.contentTop, `${paper} header`);
      assert.ok(frame.contentBottom < frame.footerBaseline && frame.footerBaseline <= size.height - 24, `${paper} footer`);

      const placed: { item: RenderedSvg; box: Box; room: number }[] = pages.flatMap((page) =>
        page.kind === "problems"
          ? page.problems.map(({ item, box }, i) => ({ item, box, room: (page.problems[i + 1]?.box.y ?? frame.contentBottom) - bottom(box) }))
          : [],
      );
      assert.deepEqual(placed.map((p) => p.item), svgs);
      for (const { item, box, room } of placed) {
        const where = `${paper} ${difficulty} problem at y=${box.y}`;
        assert.ok(box.x >= frame.left && box.x + box.width <= frame.right, where);
        assert.ok(box.y >= frame.contentTop && bottom(box) <= frame.contentBottom, where);
        assert.ok(room >= WORKING_SPACE || near(room, WORKING_SPACE), `${where}: ${room} pt of working space`);
        assert.ok(near(box.width / box.height, item.width / item.height), `${where} keeps its shape`);
        assert.ok(box.width <= item.width, `${where} is never enlarged`);
      }
      const answers = pages.at(-1);
      assert.equal(answers?.kind, "answers");
      assert.ok(answers.headingBaseline > frame.contentTop && answers.headingBaseline < answers.answerKey.box.y);
      assert.ok(bottom(answers.answerKey.box) <= frame.contentBottom);
    }
  }
});

test("on A4 every real problem and the answer key print at full size, 1 px to 1 pt", () => {
  for (const difficulty of DIFFICULTIES) {
    const worksheet = problems(difficulty, 10);
    const svgs = worksheet.map((p, i) => problemSvg(p, { number: i + 1 }));
    const { pages } = layoutWorksheet({ paper: "a4", problems: svgs, answerKey: answerKeySvg(worksheet) });
    for (const page of pages) {
      const placed = page.kind === "problems" ? page.problems : [page.answerKey];
      for (const { item, box } of placed) assert.deepEqual([box.width, box.height], [item.width, item.height], difficulty);
    }
  }
});

test("an item too big for its room shrinks to fit, centred in the column", () => {
  for (const paper of PAPERS) {
    const { frame, pages } = layoutWorksheet({
      paper,
      problems: [item("tall", 500, 900), item("wide", 800, 100)],
      answerKey: item("key", 500, 2000),
    });
    const [page, answers] = pages;
    assert.equal(page?.kind, "problems");
    const [tall, wide] = page.problems;
    if (tall === undefined || wide === undefined) assert.fail("both problems are placed");
    assert.ok(near(wide.box.y - bottom(tall.box), WORKING_SPACE));
    assert.ok(near(tall.box.width / tall.box.height, 500 / 900));
    assert.ok(near(tall.box.x + tall.box.width / 2, (frame.left + frame.right) / 2));
    assert.deepEqual([wide.box.x, wide.box.width, wide.box.height], [frame.left, 500, 62.5]);
    assert.equal(answers?.kind, "answers");
    assert.ok(near(bottom(answers.answerKey.box), frame.contentBottom));
  }
});
