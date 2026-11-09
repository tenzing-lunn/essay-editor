// Browser only. The worker and character maps are served from this origin (scripts/copy-pdf-worker.cjs).
// pdf.js 6 never evaluates generated code, so it runs under a CSP without 'unsafe-eval'.
import type { Section } from "./sources";

// Citations need the page number printed in the book, not the PDF's page index. A number at the start or end of one of a page's
// first or last lines ("12", "12 Zora Neale Hurston", "Chapter 1 | 11", "Their Eyes Were Watching God 13") counts only when a
// nearby page carries the number in sequence with it, so a year or a chapter number does not. A page with no number of its own
// (a chapter opener) counts on from the nearest page that has one; front matter before page 1 keeps its PDF page.
const ends = (list: string[]) => list.length > 6 ? [...list.slice(0, 3), ...list.slice(-3)] : list;
/** The strings a printed page number can sit in: the first and last lines of the page text, and the first and last text runs. */
export const pageEdges = (text: string, runs: string[] = []) => [...ends(text.split("\n").map((s) => s.trim()).filter(Boolean)), ...ends(runs)];

const numbersAt = (edges: string[]) => new Set(edges.flatMap((s) => [s.match(/^\W*(\d{1,4})\b/)?.[1], s.match(/\b(\d{1,4})\W*$/)?.[1]])
  .flatMap((n) => n && Number(n) > 0 ? [Number(n)] : []));

/** The printed page number of each page, given in PDF order with its PDF page index; undefined where there is none. */
export function printedPages(pages: { index: number; edges: string[] }[]): (number | undefined)[] {
  const found = pages.map((p) => numbersAt(p.edges));
  const confirmed = pages.map((p, i) => [...found[i]].find((n) => {
    for (let j = Math.max(0, i - 3); j <= Math.min(pages.length - 1, i + 3); j++) {
      const gap = pages[j].index - p.index;
      if (j !== i && Math.abs(gap) <= 3 && found[j].has(n + gap)) return true;
    }
    return false;
  }));
  if (confirmed.every((n) => n === undefined)) return confirmed;
  return pages.map((p, i) => {
    if (confirmed[i] !== undefined) return confirmed[i];
    for (let d = 1; ; d++) for (const j of [i - d, i + d]) {
      const n = confirmed[j];
      if (n !== undefined) { const page = n + p.index - pages[j].index; return page > 0 ? page : undefined; }
    }
  });
}

const label = (printed: number | undefined, index: number) => printed ? `p. ${printed}` : `PDF p. ${index}`;

/** Stored labels can be the PDF's page index (books added before 2026-11-02 say "p. 13" for the book's page 7, later ones "PDF p. 13"),
 *  so every PDF book is labeled again from its text when it loads. A stored number that does not count up is not an index. */
export function relabelPdfSections(sections: Section[]): Section[] {
  let index = 0;
  const pages = sections.map((s) => {
    const stored = Number(s.location.match(/^(?:PDF )?p\. (\d+)$/)?.[1]);
    return { index: index = stored > index ? stored : index + 1, edges: pageEdges(s.text) };
  });
  const printed = printedPages(pages);
  return sections.map((s, i) => ({ ...s, location: label(printed[i], pages[i].index) }));
}

export async function pdfSections(data: ArrayBuffer, onProgress?: (done: number, total: number) => void): Promise<Section[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(data), disableFontFace: true, cMapUrl: "/pdfjs/cmaps/", cMapPacked: true });
  try {
    const doc = await task.promise;
    const pages: { index: number; edges: string[]; text: string }[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
      pages.push({ index: i, text, edges: pageEdges(text, content.items.flatMap((item) => "str" in item && item.str.trim() ? [item.str.trim()] : [])) });
      page.cleanup();
      onProgress?.(i, doc.numPages);
    }
    const printed = printedPages(pages);
    return pages.map((p, i) => ({ location: label(printed[i], p.index), text: p.text }));
  } finally { await task.destroy(); }
}
