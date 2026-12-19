import { jsPDF } from "jspdf";
import "svg2pdf.js";
import type { WorksheetSpec } from "../generator/model.ts";
import { buildWorksheet } from "../generator/worksheet.ts";
import { worksheetTitle } from "../render/names.ts";
import { answerKeySvg, problemSvg } from "../render/problemSvg.ts";
import type { RenderedSvg } from "../render/problemSvg.ts";
import { layoutWorksheet } from "./layout.ts";
import type { Frame, Paper, Placed } from "./layout.ts";

const FONT_URL = "/fonts/NotoSans-Regular.ttf";
const FONT_FILE = "NotoSans-Regular.ttf";
// The SVG text names this family; svg2pdf.js only uses the embedded font when the names match.
const FONT = "Noto Sans";
const LINK_TEXT = "Open this worksheet online";
const LINK_COLOR: [number, number, number] = [31, 95, 191];
const TITLE_SIZE = 10;
const TITLE_LINE_HEIGHT = 12;
const LINK_SIZE = 9;
// Room kept between the end of the title and the link.
const HEADER_GAP = 16;

async function fontBase64(): Promise<string> {
  const response = await fetch(FONT_URL);
  if (!response.ok) throw new Error(`could not load the font (HTTP ${response.status})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fileName(spec: WorksheetSpec): string {
  const count = spec.seeds.length;
  return `aaacircuits-${spec.difficulty}-${count}-problem${count === 1 ? "" : "s"}.pdf`;
}

async function drawSvg(doc: jsPDF, { item, box }: Placed<RenderedSvg>): Promise<void> {
  const element = new DOMParser().parseFromString(item.svg, "image/svg+xml").documentElement;
  await doc.svg(element, box);
}

function drawFrame(doc: jsPDF, frame: Frame, { title, url, page, pages }: { title: string; url: string; page: number; pages: number }) {
  doc.setFont(FONT, "normal");
  doc.setFontSize(LINK_SIZE);
  const linkWidth = doc.getTextWidth(LINK_TEXT);
  doc.setTextColor(...LINK_COLOR);
  doc.textWithLink(LINK_TEXT, frame.right - linkWidth, frame.headerBaseline, { url });
  // A long title wraps to fit left of the link; extra lines stack upward so the last sits on the baseline.
  doc.setFontSize(TITLE_SIZE);
  doc.setTextColor(0);
  const lines: string[] = doc.splitTextToSize(title, frame.right - frame.left - linkWidth - HEADER_GAP);
  for (const [i, line] of lines.entries()) {
    doc.text(line, frame.left, frame.headerBaseline - (lines.length - 1 - i) * TITLE_LINE_HEIGHT);
  }
  doc.setDrawColor(160);
  doc.setLineWidth(0.5);
  doc.line(frame.left, frame.ruleY, frame.right, frame.ruleY);
  doc.setTextColor(90);
  doc.text(`Page ${page} of ${pages}`, (frame.left + frame.right) / 2, frame.footerBaseline, { align: "center" });
}

// Browser only: svg2pdf.js needs a real DOM.
export async function downloadWorksheetPdf({ spec, url, paper }: { spec: WorksheetSpec; url: string; paper: Paper }): Promise<void> {
  const problems = buildWorksheet(spec);
  const layout = layoutWorksheet({
    paper,
    problems: problems.map((problem, i) => problemSvg(problem, { number: i + 1 })),
    answerKey: answerKeySvg(problems),
  });
  const format = [layout.size.width, layout.size.height];
  const doc = new jsPDF({ unit: "pt", format });
  doc.addFileToVFS(FONT_FILE, await fontBase64());
  doc.addFont(FONT_FILE, FONT, "normal");
  const title = worksheetTitle(spec);
  for (const [i, page] of layout.pages.entries()) {
    if (i > 0) doc.addPage(format);
    if (page.kind === "problems") {
      for (const placed of page.problems) await drawSvg(doc, placed);
    } else {
      await drawSvg(doc, page.answerKey);
      doc.setFont(FONT, "normal");
      doc.setFontSize(16);
      doc.setTextColor(0);
      doc.text("Answer key", layout.frame.left, page.headingBaseline);
    }
    drawFrame(doc, layout.frame, { title, url, page: i + 1, pages: layout.pages.length });
  }
  doc.save(fileName(spec));
}
