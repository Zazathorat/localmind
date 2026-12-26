"use client";

import type { ReactNode } from "react";
import type { Source } from "@/lib/types";

/**
 * Tiny, safe Markdown renderer (no dangerouslySetInnerHTML): paragraphs, bullet/numbered
 * lists, **bold**, `code`, and [n] citation chips that open the cited chunk.
 */
export function Markdown({
  text,
  sources,
  onCite,
}: {
  text: string;
  sources?: Source[];
  onCite?: (s: Source) => void;
}) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return (
    <div className="space-y-3 leading-relaxed">
      {blocks.map((block, bi) => {
        const lines = block.split("\n").filter((l) => l.trim().length);
        if (lines.length === 0) return null;
        const isList = lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));
        if (isList) {
          const ordered = /^\s*\d+[.)]/.test(lines[0]);
          const items = lines.map((l, i) => (
            <li key={i}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""), sources, onCite)}</li>
          ));
          return ordered ? (
            <ol key={bi} className="list-decimal space-y-1 pl-5">
              {items}
            </ol>
          ) : (
            <ul key={bi} className="list-disc space-y-1 pl-5">
              {items}
            </ul>
          );
        }
        return (
          <p key={bi}>
            {lines.map((l, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {inline(l, sources, onCite)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

function inline(s: string, sources?: Source[], onCite?: (s: Source) => void): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[\d+(?:\s*,\s*\d+)*\])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) out.push(<strong key={k++} className="font-semibold text-white">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`"))
      out.push(
        <code key={k++} className="rounded bg-white/10 px-1 py-0.5 font-mono text-[0.85em]">
          {tok.slice(1, -1)}
        </code>,
      );
    else {
      const nums = tok.slice(1, -1).split(",").map((x) => Number(x.trim()));
      for (const n of nums) {
        const src = sources?.find((x) => x.n === n);
        out.push(
          <button
            key={k++}
            type="button"
            disabled={!src}
            onClick={() => src && onCite?.(src)}
            title={src ? `${src.docName}${src.page ? ` · p.${src.page}` : ""} · score ${src.score.toFixed(3)}` : "Unknown source"}
            className="mx-0.5 inline-flex h-5 min-w-5 -translate-y-px items-center justify-center rounded-md bg-violet-500/20 px-1 align-middle text-[11px] font-semibold text-violet-200 ring-1 ring-violet-400/40 transition hover:bg-violet-500/40 disabled:opacity-40"
          >
            {n}
          </button>,
        );
      }
    }
    last = m.index + tok.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
