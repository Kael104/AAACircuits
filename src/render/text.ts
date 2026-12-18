import type { Label } from "../generator/model.ts";

// A piece of typeset text: plain characters, or a name whose `sub` is lowered and smaller.
export type Run = string | Label;
export type Anchor = "start" | "middle" | "end";

const FONT_FAMILY = "Noto Sans";
const SUB_SCALE = 0.72;
const SUB_DROP = 0.28;

const XML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => XML_ESCAPES[c] ?? c);
}

// One decimal is finer than a printed stroke and keeps the markup short.
export function num(value: number): string {
  return String(Math.round(value * 10) / 10);
}

export function partLabel(id: string): Label {
  const match = /^([A-Za-z]+)(\d+)$/.exec(id);
  return match?.[1] !== undefined && match[2] !== undefined ? { main: match[1], sub: match[2] } : { main: id };
}

// Subscripts are tspans shifted down and back up, never Unicode subscript characters: the PDF
// font path drops those silently.
export function textSvg({
  runs,
  x,
  y,
  size,
  anchor = "start",
}: {
  runs: readonly Run[];
  x: number;
  y: number;
  size: number;
  anchor?: Anchor;
}): string {
  const drop = num(size * SUB_DROP);
  const lift = num(-size * SUB_DROP);
  let body = "";
  let lowered = false;
  for (const run of runs) {
    const pieces = typeof run === "string" ? [{ text: run, sub: false }] : [{ text: run.main, sub: false }, { text: run.sub ?? "", sub: true }];
    for (const { text, sub } of pieces) {
      if (text === "") continue;
      if (sub) {
        body += `<tspan font-size="${num(size * SUB_SCALE)}"${lowered ? "" : ` dy="${drop}"`}>${escapeXml(text)}</tspan>`;
      } else {
        body += lowered ? `<tspan dy="${lift}">${escapeXml(text)}</tspan>` : escapeXml(text);
      }
      lowered = sub;
    }
  }
  const anchorAttribute = anchor === "start" ? "" : ` text-anchor="${anchor}"`;
  return `<text x="${num(x)}" y="${num(y)}" font-family="${FONT_FAMILY}" font-size="${num(size)}" fill="black" xml:space="preserve"${anchorAttribute}>${body}</text>`;
}

export function svgDocument(width: number, height: number, body: string): string {
  const [w, h] = [num(width), num(height)];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
}
