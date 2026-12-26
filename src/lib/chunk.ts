// Pure, dependency-free text chunker. Runs in the browser and under `node --test`.

export interface Chunk {
  /** Index of the chunk within its document. */
  index: number;
  /** The chunk text (trimmed). */
  text: string;
  /** Inclusive start offset into the original document text. */
  start: number;
  /** Exclusive end offset into the original document text. */
  end: number;
  /** 1-based page number (PDFs only). */
  page?: number;
}

export interface ChunkOptions {
  /** Target max characters per chunk. */
  size?: number;
  /** Characters of overlap between consecutive chunks. */
  overlap?: number;
  /** Start offsets of each page (PDFs). pageStarts[0] must be 0. */
  pageStarts?: number[];
}

const BREAKS: { re: RegExp; keep: number }[] = [
  { re: /\n\s*\n/g, keep: 0 }, // paragraph
  { re: /[.!?]["')\]]?\s/g, keep: 1 }, // sentence end (keep the punctuation)
  { re: /\n/g, keep: 0 }, // line
  { re: /[;:,]\s/g, keep: 1 }, // clause
  { re: /\s/g, keep: 0 }, // word
];

/** Find the best place to cut `text` in the window [lo, hi). Returns an absolute offset. */
export function findBreak(text: string, lo: number, hi: number): number {
  const window = text.slice(lo, hi);
  for (const { re, keep } of BREAKS) {
    let last = -1;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(window)) !== null) {
      last = m.index + keep;
      if (m[0].length === 0) re.lastIndex++;
    }
    if (last > 0) return lo + last;
  }
  return hi;
}

export function pageAt(offset: number, pageStarts?: number[]): number | undefined {
  if (!pageStarts || pageStarts.length === 0) return undefined;
  let lo = 0;
  let hi = pageStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pageStarts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/**
 * Split text into overlapping chunks that prefer natural boundaries
 * (paragraph > sentence > line > clause > word). Offsets always point back
 * into the original string so a citation can highlight the exact passage.
 */
export function chunkText(text: string, opts: ChunkOptions = {}): Chunk[] {
  const size = Math.max(50, opts.size ?? 800);
  const overlap = Math.min(Math.max(0, opts.overlap ?? 150), Math.floor(size / 2));
  const chunks: Chunk[] = [];
  const len = text.length;
  let start = 0;

  while (start < len) {
    let end = Math.min(start + size, len);
    if (end < len) {
      // Only accept a break in the second half of the window so chunks stay reasonably sized.
      end = findBreak(text, start + Math.floor(size / 2), end);
    }

    // Trim whitespace but keep offsets exact.
    let s = start;
    let e = end;
    while (s < e && /\s/.test(text[s])) s++;
    while (e > s && /\s/.test(text[e - 1])) e--;
    if (e > s) {
      chunks.push({
        index: chunks.length,
        text: text.slice(s, e),
        start: s,
        end: e,
        page: pageAt(s, opts.pageStarts),
      });
    }

    if (end >= len) break;

    // Step back by `overlap`, then snap forward to a word boundary.
    let next = end - overlap;
    if (next <= start) next = end;
    else {
      while (next < end && !/\s/.test(text[next - 1] ?? " ")) next++;
    }
    start = next;
  }

  return chunks;
}
