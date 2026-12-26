"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { ArrowUpRight, Check, Copy, FileText, RotateCcw, Search, Sparkles, TriangleAlert, X } from "lucide-react";
import type { ChatMessage, Source } from "@/lib/types";
import { Markdown } from "./Markdown";
import { CountUp } from "./fx/CountUp";
import { pop, spring, stagger } from "./fx/Springy";
import { IconBrain } from "./Icons";

export function UserBubble({ m }: { m: ChatMessage }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.92 }}
      style={{ originX: 1, originY: 1 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={spring.bouncy}
      className="flex justify-end"
    >
      <div className="max-w-[85%] rounded-3xl rounded-br-lg bg-gradient-to-br from-violet-500/90 to-fuchsia-500/80 px-4 py-2.5 text-[15px] text-white shadow-[0_10px_30px_-12px_rgba(168,85,247,0.8)]">
        {m.content}
      </div>
    </motion.div>
  );
}

export function AssistantMessage({
  m,
  streaming,
  searchedCount,
  onOpenSource,
  onHow,
  onRetry,
}: {
  m: ChatMessage;
  streaming: boolean;
  searchedCount: number;
  onOpenSource: (s: Source) => void;
  onHow: () => void;
  onRetry?: () => void;
}) {
  const [open, setOpen] = useState<Source | null>(null);
  const [copied, setCopied] = useState(false);
  const toggle = (s: Source) => setOpen((cur) => (cur?.chunkId === s.chunkId ? null : s));
  const s = m.stats;

  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      style={{ originX: 0, originY: 0 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={spring.bouncy}
      className="group/msg flex gap-3"
    >
      <motion.div
        className="mt-1 grid size-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-400 to-emerald-300 text-zinc-950 shadow-[0_6px_20px_-6px_rgba(139,92,246,0.8)]"
        animate={streaming ? { rotate: [0, -8, 8, 0] } : { rotate: 0 }}
        transition={streaming ? { duration: 1.6, repeat: Infinity, ease: "easeInOut" } : spring.snappy}
      >
        <IconBrain width={16} height={16} />
      </motion.div>

      <div className="min-w-0 flex-1">
        <div className="glass rounded-3xl rounded-tl-lg px-4 py-3.5 text-[15px] text-zinc-200 sm:px-5">
          {m.error ? (
            <ErrorState message={m.error} onRetry={onRetry} />
          ) : m.content ? (
            <>
              {s?.mode === "extractive" && (
                <div className="mb-2.5 inline-flex items-center gap-1.5 rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[11px] text-amber-200 ring-1 ring-amber-300/25">
                  <Search className="size-3" /> Retrieval-only answer (no WebGPU): the most relevant passages
                </div>
              )}
              <Markdown text={m.content} sources={m.sources} onCite={toggle} activeCite={open?.chunkId} streaming={streaming} />
            </>
          ) : (
            <Thinking phase={m.sources ? "generate" : "retrieve"} searched={searchedCount} />
          )}

          {/* expanded source chunk */}
          <AnimatePresence initial={false}>
            {open && (
              <motion.div
                key={open.chunkId}
                initial={{ opacity: 0, height: 0, scale: 0.96 }}
                animate={{ opacity: 1, height: "auto", scale: 1 }}
                exit={{ opacity: 0, height: 0, scale: 0.96 }}
                transition={spring.soft}
                className="overflow-hidden"
              >
                <CitationCard s={open} onClose={() => setOpen(null)} onOpen={() => onOpenSource(open)} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* sources */}
        {m.sources && m.sources.length > 0 && (
          <motion.div variants={stagger(0.05, 0.05)} initial="hidden" animate="show" className="mt-2.5 flex flex-wrap gap-1.5">
            {m.sources.map((src) => {
              const active = open?.chunkId === src.chunkId;
              return (
                <motion.button
                  key={src.chunkId}
                  variants={pop}
                  whileHover={{ y: -2, scale: 1.04 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => toggle(src)}
                  className={`flex max-w-full items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs ring-1 transition-colors ${
                    active ? "bg-violet-500/25 text-violet-50 ring-violet-400/60" : "glass text-zinc-400 hover:text-zinc-100"
                  }`}
                  title={src.text.slice(0, 220)}
                >
                  <span className="grid size-4 place-items-center rounded bg-violet-500/30 font-mono text-[10px] font-semibold text-violet-100">{src.n}</span>
                  <span className="max-w-36 truncate">{src.docName}</span>
                  {src.page && <span className="text-zinc-500">p.{src.page}</span>}
                  <ScorePip score={src.score} />
                </motion.button>
              );
            })}
          </motion.div>
        )}

        {/* stats + actions */}
        <AnimatePresence>
          {s && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-500"
            >
              <button onClick={onHow} className="flex flex-wrap gap-x-3 gap-y-1 hover:text-zinc-300" title="Open “How it works”">
                <span>
                  embed <CountUp value={s.embedMs} />
                  ms
                </span>
                <span>
                  search <CountUp value={s.searchMs} decimals={2} />
                  ms · {s.searched} chunks
                </span>
                {s.ttftMs ? (
                  <span>
                    first token <CountUp value={s.ttftMs / 1000} decimals={2} />s
                  </span>
                ) : null}
                {s.decodeTokPerSec ? (
                  <span className="text-emerald-400/90">
                    <CountUp value={s.decodeTokPerSec} decimals={1} /> tok/s
                  </span>
                ) : null}
                {s.model && <span>{s.model}</span>}
              </button>
              {m.content && (
                <motion.button
                  whileTap={{ scale: 0.85 }}
                  onClick={() => {
                    navigator.clipboard?.writeText(m.content).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1400);
                    });
                  }}
                  className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 opacity-0 transition-opacity group-hover/msg:opacity-100 hover:bg-white/5 hover:text-zinc-300 focus-visible:opacity-100 max-sm:opacity-100"
                  aria-label="Copy answer"
                >
                  {copied ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
                  {copied ? "copied" : "copy"}
                </motion.button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

function ScorePip({ score }: { score: number }) {
  return (
    <span className="flex items-center gap-1 font-mono text-[10px] text-emerald-300/90">
      <span className="h-1 w-6 overflow-hidden rounded-full bg-white/10">
        <motion.span
          className="block h-full origin-left rounded-full bg-gradient-to-r from-violet-400 to-emerald-300"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: Math.max(0.05, Math.min(1, score)) }}
          transition={{ ...spring.soft, delay: 0.2 }}
        />
      </span>
      {score.toFixed(2)}
    </span>
  );
}

function CitationCard({ s, onClose, onOpen }: { s: Source; onClose: () => void; onOpen: () => void }) {
  return (
    <div className="mt-3 rounded-2xl border border-violet-400/25 bg-violet-500/[0.07] p-3.5">
      <div className="mb-2 flex items-center gap-2 text-xs">
        <span className="grid size-5 place-items-center rounded-md bg-violet-400 font-mono text-[10.5px] font-bold text-zinc-950">{s.n}</span>
        <FileText className="size-3.5 text-violet-200" />
        <span className="truncate font-medium text-zinc-200">{s.docName}</span>
        {s.page && <span className="text-zinc-500">page {s.page}</span>}
        <span className="font-mono text-emerald-300">cos {s.score.toFixed(3)}</span>
        <button onClick={onClose} className="ml-auto rounded-md p-0.5 text-zinc-500 hover:bg-white/10 hover:text-zinc-200" aria-label="Collapse source">
          <X className="size-3.5" />
        </button>
      </div>
      <p className="max-h-48 overflow-y-auto text-[13.5px] leading-relaxed whitespace-pre-wrap text-zinc-300">{s.text}</p>
      <motion.button
        whileHover={{ x: 2 }}
        whileTap={{ scale: 0.96 }}
        onClick={onOpen}
        className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-violet-200 hover:text-white"
      >
        See it highlighted in the document <ArrowUpRight className="size-3.5" />
      </motion.button>
    </div>
  );
}

function Thinking({ phase, searched }: { phase: "retrieve" | "generate"; searched: number }) {
  const steps = [
    { key: "retrieve", label: `Searching ${searched} chunks` },
    { key: "generate", label: "Reading the top passages" },
  ];
  return (
    <div className="space-y-3 py-0.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
        {steps.map((st, i) => {
          const done = phase === "generate" && i === 0;
          const active = (phase === "retrieve" && i === 0) || (phase === "generate" && i === 1);
          return (
            <motion.span
              key={st.key}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: done || active ? 1 : 0.4, x: 0 }}
              transition={{ ...spring.soft, delay: i * 0.08 }}
              className="flex items-center gap-1.5"
            >
              {done ? (
                <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring.bouncy}>
                  <Check className="size-3.5 text-emerald-400" />
                </motion.span>
              ) : active ? (
                <Sparkles className="size-3.5 animate-pulse text-violet-300" />
              ) : (
                <span className="size-3.5 rounded-full border border-zinc-600" />
              )}
              <span className={active ? "shimmer-text font-medium" : "text-zinc-400"}>{st.label}</span>
            </motion.span>
          );
        })}
      </div>
      <div className="space-y-2">
        {[92, 78, 54].map((w, i) => (
          <motion.div
            key={i}
            className="shimmer-bg h-3 rounded-full"
            style={{ width: `${w}%`, originX: 0 }}
            initial={{ opacity: 0, scaleX: 0.6 }}
            animate={{ opacity: 1, scaleX: 1 }}
            transition={{ ...spring.soft, delay: 0.1 + i * 0.07 }}
          />
        ))}
      </div>
    </div>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <motion.div initial={{ x: -6 }} animate={{ x: [0, -5, 5, -3, 3, 0] }} transition={{ duration: 0.45 }} className="flex items-start gap-3">
      <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30">
        <TriangleAlert className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-medium text-rose-100">That didn&apos;t work</div>
        <p className="mt-0.5 text-sm break-words text-rose-200/70">{message}</p>
        {onRetry && (
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.95 }}
            onClick={onRetry}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1 text-xs text-zinc-200 ring-1 ring-white/10 hover:bg-white/10"
          >
            <RotateCcw className="size-3.5" /> Try again
          </motion.button>
        )}
      </div>
    </motion.div>
  );
}
