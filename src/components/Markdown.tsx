"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import type { Source } from "@/lib/types";
import { spring } from "./fx/Springy";

/**
 * Tiny, safe Markdown renderer (no dangerouslySetInnerHTML): paragraphs, bullet/numbered
 * lists, **bold**, `code`, and [n] citation chips that pop in and open the cited chunk.
 * While `streaming`, the last few words get a moving shimmer.
 */
export function Markdown({
  text,
  sources,
  onCite,
  activeCite,
  streaming = false,
}: {
  text: string;
  sources?: Source[];
  onCite?: (s: Source) => void;
  activeCite?: string | null;
  streaming?: boolean;
}) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/).filter((b) => b.trim().length);
  const ctx: Ctx = { sources, onCite, activeCite };
  return (
    <div className="space-y-3 leading-[1.7]">
      {blocks.map((block, bi) => {
        const lines = block.split("\n").filter((l) => l.trim().length);
        const isLastBlock = bi === blocks.length - 1;
        const isList = lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));
        if (isList) {
          const ordered = /^\s*\d+[.)]/.test(lines[0]);
          const items = lines.map((l, i) => (
            <li key={i} className="pl-1 marker:text-violet-300/70">
              {renderLine(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""), ctx, streaming && isLastBlock && i === lines.length - 1)}
            </li>
          ));
          return ordered ? (
            <ol key={bi} className="list-decimal space-y-1.5 pl-5">
              {items}
            </ol>
          ) : (
            <ul key={bi} className="list-disc space-y-1.5 pl-5">
              {items}
            </ul>
          );
        }
        return (
          <p key={bi}>
            {lines.map((l, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {renderLine(l, ctx, streaming && isLastBlock && i === lines.length - 1)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

type Ctx = { sources?: Source[]; onCite?: (s: Source) => void; activeCite?: string | null };

/** Render a line; if `tail`, the last ~4 words shimmer (the text that just streamed in). */
function renderLine(line: string, ctx: Ctx, tail: boolean): ReactNode {
  if (!tail) return inline(line, ctx);
  const cut = tailStart(line);
  return (
    <>
      {inline(line.slice(0, cut), ctx)}
      <span className="shimmer-text">{line.slice(cut)}</span>
      <motion.span
        aria-hidden
        className="ml-0.5 inline-block h-[1.05em] w-[3px] translate-y-[0.18em] rounded-full bg-violet-300 shadow-[0_0_8px_rgba(196,181,253,0.9)]"
        animate={{ opacity: [1, 0.25, 1] }}
        transition={{ duration: 0.9, repeat: Infinity }}
      />
    </>
  );
}

function tailStart(line: string): number {
  let i = line.length;
  let words = 0;
  while (i > 0 && words < 4) {
    i--;
    if (line[i] === " ") words++;
  }
  // Completed citation / bold / code tokens stay in the rendered part.
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[\d+(?:\s*,\s*\d+)*\])/g;
  let lastEnd = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) lastEnd = m.index + m[0].length;
  return Math.max(i, lastEnd);
}

function inline(s: string, { sources, onCite, activeCite }: Ctx): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[\d+(?:\s*,\s*\d+)*\])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**"))
      out.push(
        <strong key={k++} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>,
      );
    else if (tok.startsWith("`"))
      out.push(
        <code key={k++} className="rounded-md bg-white/8 px-1.5 py-0.5 font-mono text-[0.85em] text-violet-100">
          {tok.slice(1, -1)}
        </code>,
      );
    else {
      const nums = tok.slice(1, -1).split(",").map((x) => Number(x.trim()));
      for (const n of nums) {
        const src = sources?.find((x) => x.n === n);
        const active = src && activeCite === src.chunkId;
        out.push(
          <motion.button
            key={`c${k++}`}
            type="button"
            disabled={!src}
            onClick={() => src && onCite?.(src)}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            whileHover={{ scale: 1.18, y: -1 }}
            whileTap={{ scale: 0.9 }}
            transition={spring.bouncy}
            title={src ? `${src.docName}${src.page ? ` · p.${src.page}` : ""} · similarity ${src.score.toFixed(3)}` : "Unknown source"}
            className={`mx-0.5 inline-flex h-[18px] min-w-[18px] -translate-y-px items-center justify-center rounded-md px-1 align-middle font-mono text-[10.5px] font-semibold ring-1 transition-colors disabled:opacity-40 ${
              active
                ? "bg-violet-400 text-zinc-950 ring-violet-300 shadow-[0_0_14px_rgba(167,139,250,0.8)]"
                : "bg-violet-500/20 text-violet-100 ring-violet-400/40 hover:bg-violet-500/40"
            }`}
          >
            {n}
          </motion.button>,
        );
      }
    }
    last = m.index + tok.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
