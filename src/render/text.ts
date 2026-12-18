import type { Label } from "../generator/model.ts";

// A piece of typeset text: plain characters, or a name whose `sub` is lowered and smaller.
export type Run = string | Label;
export type Anchor = "start" | "middle" | "end";

const FONT_FAMILY = "Noto Sans";
const SUB_SCALE = 0.72;
const SUB_DROP = 0.28;
// Noto Sans ink in ems: the top of an ascender and the bottom of a descender. The advance is wider
// than most glyphs, so a measured box errs toward more room.
const ASCENT = 0.76;
const DESCENT = 0.24;
const ADVANCE = 0.6;
const DESCENDERS = /[gjpqyμ]/;

export type TextSpec = { runs: readonly Run[]; x: number; y: number; size: number; anchor?: Anchor };
export type Bounds = { left: number; right: number; top: number; bottom: number };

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

function pieces(runs: readonly Run[]): { text: string; sub: boolean }[] {
  return runs
    .flatMap((run) => (typeof run === "string" ? [{ text: run, sub: false }] : [{ text: run.main, sub: false }, { text: run.sub ?? "", sub: true }]))
    .filter(({ text }) => text !== "");
}

// Subscripts are tspans shifted down and back up, never Unicode subscript characters: the PDF
// font path drops those silently.
export function textSvg({ runs, x, y, size, anchor = "start" }: TextSpec): string {
  const drop = num(size * SUB_DROP);
  const lift = num(-size * SUB_DROP);
  let body = "";
  let lowered = false;
  for (const { text, sub } of pieces(runs)) {
    if (sub) {
      body += `<tspan font-size="${num(size * SUB_SCALE)}"${lowered ? "" : ` dy="${drop}"`}>${escapeXml(text)}</tspan>`;
    } else {
      body += lowered ? `<tspan dy="${lift}">${escapeXml(text)}</tspan>` : escapeXml(text);
    }
    lowered = sub;
  }
  const anchorAttribute = anchor === "start" ? "" : ` text-anchor="${anchor}"`;
  return `<text x="${num(x)}" y="${num(y)}" font-family="${FONT_FAMILY}" font-size="${num(size)}" fill="black" xml:space="preserve"${anchorAttribute}>${body}</text>`;
}

// The box textSvg's ink fits in, from font metrics rather than a renderer.
export function textBounds({ runs, x, y, size, anchor = "start" }: TextSpec): Bounds {
  let width = 0;
  let bottom = y;
  for (const { text, sub } of pieces(runs)) {
    const glyphSize = sub ? size * SUB_SCALE : size;
    width += text.length * ADVANCE * glyphSize;
    bottom = Math.max(bottom, y + (sub ? size * SUB_DROP : 0) + (DESCENDERS.test(text) ? DESCENT * glyphSize : 0));
  }
  const left = anchor === "start" ? x : anchor === "middle" ? x - width / 2 : x - width;
  return { left, right: left + width, top: y - ASCENT * size, bottom };
}

export function svgDocument(width: number, height: number, body: string): string {
  const [w, h] = [num(width), num(height)];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
}
