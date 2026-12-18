export type Paper = "a4" | "letter";
export type Size = { width: number; height: number };
export type Box = { x: number; y: number; width: number; height: number };
export type Placed<T> = { item: T; box: Box };

// In pt, y growing downward from the top edge of the page.
export type Frame = {
  left: number;
  right: number;
  headerBaseline: number;
  ruleY: number;
  contentTop: number;
  contentBottom: number;
  footerBaseline: number;
};

export type Page<T> =
  | { kind: "problems"; problems: readonly Placed<T>[] }
  | { kind: "answers"; headingBaseline: number; answerKey: Placed<T> };

export type WorksheetLayout<T> = { size: Size; frame: Frame; pages: readonly Page<T>[] };

export const PAPER_SIZE: Record<Paper, Size> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

// The SVGs are 500 px wide and drawn 1 px to 1 pt, so the column is centred at that width.
const COLUMN_WIDTH = 500;
const HEADER_BASELINE = 36;
const RULE_Y = 44;
const CONTENT_TOP = 56;
const CONTENT_BOTTOM_MARGIN = 44;
const FOOTER_BASELINE_MARGIN = 28;
const PROBLEMS_PER_PAGE = 2;
const MIN_WORKING_SPACE = 100;
const ANSWER_HEADING_BASELINE = 16;
const ANSWER_KEY_TOP = 32;

// Each problem gets the top of half the content area; the rest of that half is working space.
// An item too big for its room shrinks to fit, keeping its shape; nothing is ever enlarged.
export function layoutWorksheet<T extends Size>({
  paper,
  problems,
  answerKey,
}: {
  paper: Paper;
  problems: readonly T[];
  answerKey: T;
}): WorksheetLayout<T> {
  const size = PAPER_SIZE[paper];
  const left = (size.width - COLUMN_WIDTH) / 2;
  const frame: Frame = {
    left,
    right: left + COLUMN_WIDTH,
    headerBaseline: HEADER_BASELINE,
    ruleY: RULE_Y,
    contentTop: CONTENT_TOP,
    contentBottom: size.height - CONTENT_BOTTOM_MARGIN,
    footerBaseline: size.height - FOOTER_BASELINE_MARGIN,
  };
  const place = (item: T, top: number, maxHeight: number): Placed<T> => {
    const scale = Math.min(1, COLUMN_WIDTH / item.width, maxHeight / item.height);
    const width = item.width * scale;
    return { item, box: { x: left + (COLUMN_WIDTH - width) / 2, y: top, width, height: item.height * scale } };
  };

  const slotHeight = (frame.contentBottom - frame.contentTop) / PROBLEMS_PER_PAGE;
  const pages: Page<T>[] = [];
  for (let first = 0; first < problems.length; first += PROBLEMS_PER_PAGE) {
    const onPage = problems.slice(first, first + PROBLEMS_PER_PAGE);
    pages.push({
      kind: "problems",
      problems: onPage.map((item, slot) => place(item, frame.contentTop + slot * slotHeight, slotHeight - MIN_WORKING_SPACE)),
    });
  }
  const answerTop = frame.contentTop + ANSWER_KEY_TOP;
  pages.push({
    kind: "answers",
    headingBaseline: frame.contentTop + ANSWER_HEADING_BASELINE,
    answerKey: place(answerKey, answerTop, frame.contentBottom - answerTop),
  });
  return { size, frame, pages };
}
