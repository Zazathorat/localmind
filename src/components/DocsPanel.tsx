"use client";

import { AnimatePresence, motion } from "motion/react";
import { FileText, FileType2, Hash, Sparkles, Trash2, UploadCloud } from "lucide-react";
import type { DocRecord } from "@/lib/types";
import type { IndexProgress } from "@/lib/rag";
import { Skeleton } from "@/components/ui/skeleton";
import { CountUp } from "./fx/CountUp";
import { spring } from "./fx/Springy";

export function DocsPanel({
  docs,
  hydrated,
  chunkCount,
  indexing,
  dragging,
  embedDevice,
  onPick,
  onRemove,
  onSamples,
  onWipe,
}: {
  docs: DocRecord[];
  hydrated: boolean;
  chunkCount: number;
  indexing: IndexProgress | null;
  dragging: boolean;
  embedDevice?: string;
  onPick: () => void;
  onRemove: (id: string) => void;
  onSamples: () => void;
  onWipe: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <motion.button
          onClick={onPick}
          whileHover={{ y: -2, scale: 1.01 }}
          whileTap={{ scale: 0.97 }}
          animate={dragging ? { scale: 1.03 } : { scale: 1 }}
          transition={spring.snappy}
          className={`group relative flex w-full flex-col items-center gap-2 overflow-hidden rounded-2xl border border-dashed px-3 py-6 text-center transition-colors ${
            dragging ? "border-violet-300 bg-violet-500/15" : "border-white/15 bg-white/[0.02] hover:border-violet-400/60 hover:bg-violet-500/[0.06]"
          }`}
        >
          <motion.div
            className="grid size-10 place-items-center rounded-xl bg-violet-500/15 text-violet-200 ring-1 ring-violet-400/30"
            animate={dragging ? { y: [0, -4, 0] } : { y: 0 }}
            transition={dragging ? { duration: 0.8, repeat: Infinity } : spring.snappy}
          >
            <UploadCloud className="size-5 transition-transform group-hover:-translate-y-0.5" />
          </motion.div>
          <span className="text-sm font-medium text-zinc-100">{dragging ? "Release to index" : "Drop files or browse"}</span>
          <span className="text-xs text-zinc-500">PDF · Markdown · TXT · stays on device</span>
        </motion.button>
      </div>

      <div className="flex items-center justify-between px-4 pt-1 pb-2 text-[11px] font-semibold tracking-[0.12em] text-zinc-500 uppercase">
        <span>Library</span>
        <span className="flex items-center gap-1 font-mono tracking-normal normal-case">
          <Hash className="size-3" />
          <CountUp value={chunkCount} /> chunks
        </span>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-2">
        {!hydrated &&
          [0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 px-2 py-2">
              <Skeleton className="size-8 rounded-lg bg-white/5" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3 w-3/4 bg-white/5" />
                <Skeleton className="h-2.5 w-1/2 bg-white/5" />
              </div>
            </div>
          ))}

        {hydrated && docs.length === 0 && !indexing && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="glass m-1 rounded-2xl p-4 text-center">
            <div className="mx-auto mb-2 grid size-9 place-items-center rounded-xl bg-white/5 text-zinc-400">
              <FileText className="size-4" />
            </div>
            <div className="text-sm text-zinc-300">Your library is empty</div>
            <motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.95 }} onClick={onSamples} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-violet-300 hover:text-violet-200">
              <Sparkles className="size-3" /> Load two sample docs
            </motion.button>
          </motion.div>
        )}

        <AnimatePresence initial={false}>
          {indexing && (
            <motion.div
              key="indexing"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="m-1 rounded-xl border border-violet-400/30 bg-violet-500/[0.08] p-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-violet-100">{indexing.name}</span>
                  <span className="shimmer-text shrink-0 pl-2 font-medium capitalize">{indexing.phase}</span>
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                  <motion.div
                    className="h-full origin-left rounded-full bg-gradient-to-r from-violet-400 to-emerald-300"
                    animate={{ scaleX: indexing.total ? Math.max(0.05, indexing.done / indexing.total) : 0.05 }}
                    transition={spring.soft}
                  />
                </div>
                {indexing.phase === "embedding" && (
                  <div className="mt-1 font-mono text-[10px] text-zinc-400">
                    {indexing.done}/{indexing.total} chunks embedded
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {docs.map((d, i) => (
            <motion.div
              key={d.id}
              layout
              initial={{ opacity: 0, x: -16, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -24, scale: 0.9, transition: { duration: 0.18 } }}
              transition={{ ...spring.bouncy, delay: hydrated ? 0 : i * 0.04 }}
              whileHover={{ x: 2 }}
              className="group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/[0.045]"
            >
              <div className={`grid size-8 shrink-0 place-items-center rounded-lg ring-1 ${d.kind === "pdf" ? "bg-rose-500/10 text-rose-200 ring-rose-400/25" : "bg-violet-500/10 text-violet-200 ring-violet-400/25"}`}>
                {d.kind === "pdf" ? <FileType2 className="size-4" /> : <FileText className="size-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-zinc-200" title={d.name}>
                  {d.name}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {d.kind.toUpperCase()} · {fmtBytes(d.size)} · {d.chunkCount} chunks
                  {d.timings ? ` · ${fmtMs(d.timings.embedMs)}` : ""}
                </div>
              </div>
              <motion.button
                whileHover={{ scale: 1.15 }}
                whileTap={{ scale: 0.85 }}
                onClick={() => onRemove(d.id)}
                className="rounded-lg p-1.5 text-zinc-600 opacity-0 transition group-hover:opacity-100 hover:bg-rose-500/10 hover:text-rose-300 focus-visible:opacity-100 max-md:opacity-100"
                aria-label={`Remove ${d.name}`}
              >
                <Trash2 className="size-3.5" />
              </motion.button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="space-y-2.5 border-t border-white/8 p-3 text-xs text-zinc-500">
        <div className="flex items-center justify-between">
          <span>Embeddings</span>
          <span className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] ${embedDevice ? "bg-emerald-400/10 text-emerald-300" : "bg-white/5 text-zinc-500"}`}>
            {embedDevice ? `MiniLM · ${embedDevice.toUpperCase()}` : "loads on first use"}
          </span>
        </div>
        <div className="flex gap-2">
          {docs.length > 0 && (
            <motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.95 }} onClick={onSamples} className="flex-1 rounded-xl px-2 py-1.5 ring-1 ring-white/10 hover:bg-white/5 hover:text-zinc-200">
              + Samples
            </motion.button>
          )}
          <motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.95 }} onClick={onWipe} className="flex-1 rounded-xl px-2 py-1.5 ring-1 ring-white/10 hover:bg-rose-500/10 hover:text-rose-300">
            Clear all data
          </motion.button>
        </div>
      </div>
    </div>
  );
}

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function fmtMs(ms: number) {
  return ms < 999.5 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}
