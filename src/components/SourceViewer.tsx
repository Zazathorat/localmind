"use client";

import { useEffect, useRef } from "react";
import type { DocRecord, Source } from "@/lib/types";
import { IconX } from "./Icons";

const CONTEXT = 1500;

/** Shows the cited chunk highlighted inside its surrounding document text. */
export function SourceViewer({ source, doc, onClose }: { source: Source; doc?: DocRecord; onClose: () => void }) {
  const markRef = useRef<HTMLElement>(null);

  useEffect(() => {
    markRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [source.chunkId]);

  const text = doc?.text ?? source.text;
  const start = doc ? source.start : 0;
  const end = doc ? source.end : source.text.length;
  const from = Math.max(0, start - CONTEXT);
  const to = Math.min(text.length, end + CONTEXT);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-white/10 p-4">
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wider text-violet-300">Source [{source.n}]</div>
          <div className="truncate font-medium text-white" title={source.docName}>
            {source.docName}
          </div>
          <div className="mt-1 flex flex-wrap gap-2 text-xs text-zinc-400">
            {source.page && <span>page {source.page}</span>}
            <span>chars {source.start.toLocaleString()}–{source.end.toLocaleString()}</span>
            <span className="text-emerald-300">cosine {source.score.toFixed(3)}</span>
          </div>
        </div>
        <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white" aria-label="Close source">
          <IconX />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 font-[450] text-[13.5px] leading-relaxed whitespace-pre-wrap text-zinc-400">
        {from > 0 && <span className="text-zinc-600">… </span>}
        {text.slice(from, start)}
        <mark ref={markRef} className="rounded bg-amber-300/20 px-0.5 text-amber-100 ring-1 ring-amber-300/40 animate-[pulse_1.2s_ease-in-out_2]">
          {text.slice(start, end)}
        </mark>
        {text.slice(end, to)}
        {to < text.length && <span className="text-zinc-600"> …</span>}
      </div>
    </div>
  );
}
