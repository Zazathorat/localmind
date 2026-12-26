"use client";

import type { DocKind } from "./types";

export interface ParsedDoc {
  kind: DocKind;
  text: string;
  pageStarts?: number[];
}

export function kindOf(name: string): DocKind | null {
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "pdf") return "pdf";
  if (ext === "md" || ext === "markdown" || ext === "mdx") return "md";
  if (ext === "txt" || ext === "text" || ext === "csv" || ext === "json" || ext === "log") return "txt";
  return null;
}

/** Strip the noisiest Markdown syntax while keeping text offsets meaningful for humans. */
export function cleanMarkdown(md: string): string {
  return md
    .replace(/\r\n/g, "\n")
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```\w*/g, "")) // keep code content, drop fences
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1") // images -> alt
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // links -> text
    .replace(/^#{1,6}\s+/gm, "") // headings
    .replace(/^\s*[-*+]\s+/gm, "• ") // bullets
    .replace(/(\*\*|__)(.*?)\1/g, "$2") // bold
    .replace(/<[^>]+>/g, ""); // html tags
}

async function parsePdf(file: File): Promise<ParsedDoc> {
  const pdfjs = await import("pdfjs-dist");
  // Load the worker from a CDN pinned to the exact library version (no bundler config needed).
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  let text = "";
  const pageStarts: number[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    pageStarts.push(text.length);
    let line = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line += item.str;
      if (item.hasEOL) {
        text += line.trimEnd() + "\n";
        line = "";
      } else if (item.str && !item.str.endsWith(" ")) {
        line += " ";
      }
    }
    if (line) text += line.trimEnd() + "\n";
    text += "\n";
  }
  await task.destroy();
  // Re-join words hyphenated across line breaks.
  return { kind: "pdf", text: text.replace(/(\w)-\n(\w)/g, "$1$2"), pageStarts };
}

export async function parseFile(file: File): Promise<ParsedDoc> {
  const kind = kindOf(file.name);
  if (!kind) throw new Error(`Unsupported file type: ${file.name}. Use PDF, Markdown or text.`);
  if (kind === "pdf") return parsePdf(file);
  const raw = await file.text();
  return { kind, text: kind === "md" ? cleanMarkdown(raw) : raw.replace(/\r\n/g, "\n") };
}
