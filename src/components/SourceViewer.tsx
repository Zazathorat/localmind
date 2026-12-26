"use client";

import { motion } from "motion/react";
import { useEffect, useRef } from "react";
import { FileText, X } from "lucide-react";
import type { DocRecord, Source } from "@/lib/types";
import { spring } from "./fx/Springy";

const CONTEXT = 1500;

/** Shows the cited chunk highlighted inside its surrounding document text. */
export function SourceViewer({ source, doc, onClose }: { source: Source; doc?: DocRecord; onClose: () => void }) {
  const markRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const t = setTimeout(() => markRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }), 120);
    return () => clearTimeout(t);
  }, [source.chunkId]);

  const text = doc?.text ?? source.text;
  const start = doc ? source.start : 0;
  const end = doc ? source.end : source.text.length;
  const from = Math.max(0, start - CONTEXT);
  const to = Math.min(text.length, end + CONTEXT);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-white/8 px-5 py-4">
        <div className="min-w-0">
          <div className="text-[11px] font-medium tracking-[0.14em] text-violet-300 uppercase">Source [{source.n}]</div>
          <div className="mt-0.5 flex items-center gap-2 truncate font-display text-2xl text-white" title={source.docName}>
            <FileText className="size-4 shrink-0 text-violet-200" />
            <span className="truncate">{source.docName}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[11px] text-zinc-400">
            {source.page && <span className="rounded-md bg-white/5 px-1.5 py-0.5">page {source.page}</span>}
            <span className="rounded-md bg-white/5 px-1.5 py-0.5">
              chars {source.start.toLocaleString()}–{source.end.toLocaleString()}
            </span>
            <span className="rounded-md bg-emerald-400/10 px-1.5 py-0.5 text-emerald-300">cosine {source.score.toFixed(3)}</span>
          </div>
        </div>
        <motion.button whileHover={{ rotate: 90 }} whileTap={{ scale: 0.85 }} onClick={onClose} className="rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white" aria-label="Close source">
          <X className="size-4" />
        </motion.button>
      </div>
      <div className="relative flex-1 overflow-y-auto px-5 py-5 text-[14px] leading-[1.75] whitespace-pre-wrap text-zinc-500">
        {from > 0 && <span className="text-zinc-700">… </span>}
        {text.slice(from, start)}
        <motion.mark
          key={source.chunkId}
          ref={markRef}
          initial={{ backgroundColor: "rgba(252,211,77,0)", color: "rgb(161,161,170)" }}
          animate={{ backgroundColor: "rgba(252,211,77,0.14)", color: "rgb(254,243,199)" }}
          transition={{ ...spring.soft, delay: 0.25 }}
          className="rounded-[3px] px-0.5 [box-decoration-break:clone]"
        >
          {text.slice(start, end)}
        </motion.mark>
        {text.slice(end, to)}
        {to < text.length && <span className="text-zinc-700"> …</span>}
      </div>
    </div>
  );
}
