"use client";

import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";
import { CountUp } from "./fx/CountUp";

export interface OrbProgress {
  progress: number; // 0..1
  text: string;
  modelLabel: string;
  sizeLabel: string;
}

type Stage = { key: string; label: string; hint: string };

/** Turn WebLLM's free-text progress report into a stage + structured detail. */
export function parseReport(text: string): { stage: Stage; mb?: number; shard?: string; secs?: number } {
  const mb = /(\d+(?:\.\d+)?)\s*MB fetched/i.exec(text)?.[1];
  const shard = /\[(\d+\/\d+)\]/.exec(text)?.[1];
  const secs = /(\d+)\s*secs? elapsed/i.exec(text)?.[1];
  let stage: Stage = { key: "start", label: "Preparing", hint: "Resolving model files" };
  if (/compiling gpu kernels|warm-up/i.test(text)) stage = { key: "warm", label: "Compiling GPU kernels", hint: "One-time shader warm-up so your first answer is instant" };
  else if (/loading model from cache|finish loading|loading gpu shader/i.test(text)) stage = { key: "gpu", label: "Loading onto GPU", hint: "Moving weights into VRAM" };
  else if (/fetching param cache/i.test(text) && /from cache/i.test(text)) stage = { key: "gpu", label: "Loading from cache", hint: "Weights already on this device" };
  else if (/fetch/i.test(text)) stage = { key: "dl", label: "Downloading weights", hint: "One-time download, cached by your browser" };
  return { stage, mb: mb ? Number(mb) : undefined, shard, secs: secs ? Number(secs) : undefined };
}

const PARTICLES = 16;

/** Glowing orb that fills as the model streams in, with particles being pulled into it. */
export function ModelOrb({ progress, text, modelLabel, sizeLabel }: OrbProgress) {
  const reduce = useReducedMotion();
  const info = parseReport(text);
  const pct = Math.round(progress * 100);
  const particles = useMemo(
    () =>
      Array.from({ length: PARTICLES }, (_, i) => {
        const a = (i / PARTICLES) * Math.PI * 2 + (i % 3) * 0.3;
        const r = 62 + (i % 4) * 8;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r, d: 1.4 + (i % 5) * 0.25, delay: (i * 0.13) % 1.6, s: 2 + (i % 3) };
      }),
    [],
  );

  return (
    <div className="glass-strong relative flex items-center gap-5 overflow-hidden rounded-3xl !bg-[oklch(0.17_0.022_285)] p-4 pr-6 sm:gap-6 sm:p-5 sm:pr-8">
      {/* orb */}
      <div className="relative grid size-28 shrink-0 place-items-center sm:size-32">
        {!reduce &&
          particles.map((p, i) => (
            <motion.span
              key={i}
              className="absolute rounded-full bg-violet-200 shadow-[0_0_8px_2px_rgba(167,139,250,0.7)]"
              style={{ width: p.s, height: p.s }}
              initial={{ x: p.x, y: p.y, opacity: 0, scale: 1 }}
              animate={{ x: 0, y: 0, opacity: [0, 1, 0], scale: [1, 1, 0.2] }}
              transition={{ duration: p.d, delay: p.delay, repeat: Infinity, ease: "easeIn" }}
            />
          ))}
        <svg viewBox="0 0 120 120" className="absolute inset-0 size-full -rotate-90">
          <circle cx="60" cy="60" r="54" className="fill-none stroke-white/8" strokeWidth="4" />
          <motion.circle
            cx="60"
            cy="60"
            r="54"
            fill="none"
            stroke="url(#orb-ring)"
            strokeWidth="4"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: Math.max(0.02, progress) }}
            transition={{ type: "spring", stiffness: 60, damping: 18 }}
          />
          <defs>
            <linearGradient id="orb-ring" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#a78bfa" />
              <stop offset="100%" stopColor="#6ee7b7" />
            </linearGradient>
          </defs>
        </svg>
        <motion.div
          className="relative size-[68%] overflow-hidden rounded-full"
          animate={reduce ? undefined : { scale: [1, 1.05, 1] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          style={{
            background: "radial-gradient(circle at 35% 30%, #ede9fe 0%, #a78bfa 28%, #6d28d9 62%, #1e1036 100%)",
            boxShadow: `0 0 ${20 + progress * 40}px ${4 + progress * 10}px rgba(139,92,246,${0.35 + progress * 0.35})`,
          }}
        >
          {/* liquid fill level */}
          <motion.div
            className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-emerald-300/70 to-emerald-200/10"
            initial={{ height: "0%" }}
            animate={{ height: `${progress * 100}%` }}
            transition={{ type: "spring", stiffness: 50, damping: 16 }}
          />
          <div className="animate-spin-slow absolute inset-0 bg-[conic-gradient(from_0deg,transparent,rgba(255,255,255,0.35),transparent_30%)] mix-blend-overlay" />
          <div className="absolute inset-0 grid place-items-center">
            <span className="font-mono text-lg font-semibold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
              <CountUp value={pct} suffix="%" duration={0.6} />
            </span>
          </div>
        </motion.div>
      </div>

      {/* details */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.14em] text-violet-200/80 uppercase">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-violet-400 opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-violet-400" />
          </span>
          {info.stage.label}
        </div>
        <div className="mt-1 font-display text-2xl leading-tight text-white sm:text-[28px]">
          {modelLabel} <span className="text-muted-foreground italic">· {sizeLabel}</span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{info.stage.hint}</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-zinc-400">
          {info.mb !== undefined && (
            <span>
              <CountUp value={info.mb} className="text-zinc-200" /> MB
            </span>
          )}
          {info.shard && <span>shard {info.shard}</span>}
          {info.secs !== undefined && <span>{info.secs}s elapsed</span>}
          <span className="text-emerald-300/90">stays on this device</span>
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/6">
          <motion.div
            className="h-full origin-left rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-400 to-emerald-300"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: Math.max(0.02, progress) }}
            transition={{ type: "spring", stiffness: 60, damping: 18 }}
          />
        </div>
      </div>
    </div>
  );
}
