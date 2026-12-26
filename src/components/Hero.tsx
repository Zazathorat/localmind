"use client";

import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Cpu, FileSearch, Lock, Scissors, Search, Sparkles, Upload, Zap, Quote } from "lucide-react";
import { CountUp } from "./fx/CountUp";
import { Lift, MotionButton, pressable, rise, stagger, spring } from "./fx/Springy";

const HEADLINE_1 = ["Ask", "your", "documents"];
const HEADLINE_2 = ["anything,"];

const PIPELINE = ["Parse", "Chunk", "Embed", "Search", "Generate"];

export function Hero({ onSample, onUpload, loadingSamples }: { onSample: () => void; onUpload: () => void; loadingSamples: boolean }) {
  return (
    <motion.section variants={stagger(0.08, 0.05)} initial="hidden" animate="show" className="mx-auto flex max-w-4xl flex-col items-center px-4 pt-8 pb-16 text-center sm:pt-16">
      <motion.div variants={rise} className="glass mb-7 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs text-zinc-300">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-70" />
          <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
        </span>
        Runs 100% in your browser · WebGPU · no API keys
      </motion.div>

      <h1 className="font-display text-[44px] leading-[0.95] tracking-tight text-white sm:text-7xl md:text-[88px]">
        <AnimatedWords words={HEADLINE_1} />
        <br />
        <AnimatedWords words={HEADLINE_2} offset={HEADLINE_1.length} />{" "}
        <motion.span
          className="text-gradient inline-block pr-2 italic"
          initial={{ opacity: 0, y: 30, rotate: -4, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
          transition={{ ...spring.bouncy, delay: 0.42 }}
        >
          privately.
        </motion.span>
      </h1>

      <motion.p variants={rise} className="mt-6 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
        LocalMind runs a complete RAG pipeline (PDF parsing, embeddings, vector search and a 4-bit LLM) on your own GPU. Your files never leave this tab.
      </motion.p>

      <motion.div variants={rise} className="mt-9 flex flex-col items-center gap-3 sm:flex-row">
        <MotionButton
          {...pressable}
          size="lg"
          onClick={onSample}
          disabled={loadingSamples}
          className="group h-12 rounded-2xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-6 text-[15px] font-semibold text-white shadow-[0_10px_40px_-10px_rgba(139,92,246,0.9)] hover:from-violet-400 hover:to-fuchsia-400"
        >
          <Sparkles className="size-4" />
          {loadingSamples ? "Indexing samples…" : "Try it with sample docs"}
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
        </MotionButton>
        <MotionButton {...pressable} size="lg" variant="ghost" onClick={onUpload} className="glass h-12 rounded-2xl px-6 text-[15px] text-zinc-200">
          <Upload className="size-4" /> Upload your own
        </MotionButton>
      </motion.div>
      <motion.p variants={rise} className="mt-3 text-xs text-zinc-500">
        PDF, Markdown or text. Drag and drop anywhere.
      </motion.p>

      <motion.div variants={rise} className="mt-12 w-full">
        <PipelineStrip />
      </motion.div>

      <motion.div variants={stagger(0.07)} className="mt-6 grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat value={0} label="bytes uploaded" suffix="" />
        <Stat value={384} label="dim embeddings" />
        <Stat value={64} label="tok/s on a laptop GPU" prefix="~" />
        <Stat value={1} label="ms vector search" prefix="<" />
      </motion.div>

      <motion.div variants={stagger(0.08)} className="mt-6 grid w-full gap-3 text-left sm:grid-cols-3">
        <Feature icon={<Lock className="size-4" />} title="Private by design" text="Parsing, embeddings and the LLM all run on-device. Stored in IndexedDB." />
        <Feature icon={<Quote className="size-4" />} title="Grounded answers" text="Every claim cites the exact chunk it came from. Click to see it highlighted." />
        <Feature icon={<Zap className="size-4" />} title="Free to run" text="No servers, no API keys. Your GPU does the work through WebGPU." />
      </motion.div>
    </motion.section>
  );
}

function AnimatedWords({ words, offset = 0 }: { words: string[]; offset?: number }) {
  return (
    <>
      {words.map((w, i) => (
        <span key={w + i} className="inline-block overflow-hidden pb-2 align-bottom">
          <motion.span
            className="inline-block pr-[0.25em]"
            initial={{ y: "110%", rotate: 6 }}
            animate={{ y: "0%", rotate: 0 }}
            transition={{ ...spring.bouncy, delay: 0.06 + (i + offset) * 0.08 }}
          >
            {w}
          </motion.span>
        </span>
      ))}
    </>
  );
}

function Stat({ value, label, prefix = "", suffix = "" }: { value: number; label: string; prefix?: string; suffix?: string }) {
  return (
    <motion.div variants={rise}>
      <Lift className="glass h-full rounded-2xl px-4 py-3 text-left">
        <div className="font-mono text-2xl font-semibold text-white">
          {prefix}
          <CountUp value={value} duration={1.4} suffix={suffix} />
        </div>
        <div className="mt-0.5 text-xs text-zinc-400">{label}</div>
      </Lift>
    </motion.div>
  );
}

function Feature({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <motion.div variants={rise}>
      <Lift className="glass group h-full rounded-2xl p-4">
        <div className="mb-3 grid size-8 place-items-center rounded-lg bg-violet-500/15 text-violet-200 ring-1 ring-violet-400/30 transition-colors group-hover:bg-violet-500/25">
          {icon}
        </div>
        <div className="font-medium text-zinc-100">{title}</div>
        <div className="mt-1 text-sm leading-relaxed text-zinc-400">{text}</div>
      </Lift>
    </motion.div>
  );
}

/** Five pipeline nodes with a glowing packet travelling between them. */
function PipelineStrip() {
  const reduce = useReducedMotion();
  const icons = [<FileSearch key="p" />, <Scissors key="c" />, <Cpu key="e" />, <Search key="s" />, <Sparkles key="g" />];
  return (
    <div className="glass relative overflow-hidden rounded-2xl px-3 py-4 sm:px-6">
      <div className="relative flex items-center justify-between">
        <div className="absolute top-[18px] right-6 left-6 h-px bg-gradient-to-r from-violet-500/0 via-violet-400/40 to-emerald-300/0" />
        {!reduce && (
          // Full-width track translated by its own width: the dot rides along with transforms only.
          <motion.div
            className="pointer-events-none absolute top-0 right-6 left-6 h-9"
            animate={{ x: ["0%", "100%"], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut", times: [0, 0.1, 0.9, 1] }}
          >
            <span className="absolute top-1/2 left-0 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_14px_4px_rgba(167,139,250,0.9)]" />
          </motion.div>
        )}
        {PIPELINE.map((p, i) => (
          <motion.div
            key={p}
            className="relative z-10 flex flex-col items-center gap-1.5"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ ...spring.bouncy, delay: 0.5 + i * 0.08 }}
          >
            <div className="grid size-9 place-items-center rounded-xl bg-zinc-900/80 text-violet-200 ring-1 ring-white/10 [&_svg]:size-4">{icons[i]}</div>
            <span className="text-[11px] font-medium text-zinc-400">{p}</span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
