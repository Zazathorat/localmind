"use client";

import { motion } from "motion/react";
import { useMemo } from "react";
import { pca2 } from "@/lib/vector";
import type { AnswerStats, RetrievalTrace, Source } from "@/lib/types";
import { CountUp } from "./fx/CountUp";
import { rise, spring, stagger } from "./fx/Springy";
import { X } from "lucide-react";

const MAX_POINTS = 1200;

export function HowItWorks({
  trace,
  stats,
  getVectors,
  chunkCount,
  docCount,
  embedDevice,
  modelLabel,
  onCite,
  onClose,
}: {
  trace: RetrievalTrace | null;
  stats?: AnswerStats;
  getVectors: () => { ids: string[]; vecs: Float32Array[] };
  chunkCount: number;
  docCount: number;
  embedDevice?: string;
  modelLabel: string;
  onCite: (s: Source) => void;
  onClose: () => void;
}) {
  const map = useMemo(() => {
    if (!trace) return null;
    const { ids, vecs } = getVectors();
    if (ids.length === 0) return null;
    const hitIds = new Set(trace.hits.map((h) => h.chunkId));
    let idx = ids.map((_, i) => i);
    if (idx.length > MAX_POINTS) {
      const step = idx.length / MAX_POINTS;
      const keep = new Set<number>();
      for (let i = 0; i < MAX_POINTS; i++) keep.add(Math.floor(i * step));
      ids.forEach((id, i) => hitIds.has(id) && keep.add(i));
      idx = [...keep];
    }
    const pts = pca2([...idx.map((i) => vecs[i]), trace.queryVec]);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const sx = (x: number) => 14 + ((x - minX) / (maxX - minX || 1)) * 272;
    const sy = (y: number) => 14 + ((y - minY) / (maxY - minY || 1)) * 172;
    const q = pts[pts.length - 1];
    const rank = new Map(trace.hits.map((h) => [h.chunkId, h.n]));
    return {
      points: idx.map((i, j) => ({ id: ids[i], x: sx(pts[j][0]), y: sy(pts[j][1]), rank: rank.get(ids[i]) })),
      query: { x: sx(q[0]), y: sy(q[1]) },
    };
    // getVectors is stable for a given trace; recompute only when the query changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trace]);

  const hist = useMemo(() => {
    if (!trace || trace.allScores.length === 0) return null;
    const B = 24;
    const bins = new Array(B).fill(0);
    const lo = Math.min(...trace.allScores);
    const hi = Math.max(...trace.allScores);
    for (const s of trace.allScores) bins[Math.min(B - 1, Math.floor(((s - lo) / (hi - lo || 1)) * B))]++;
    const kth = trace.hits.at(-1)?.score ?? hi;
    return { bins, max: Math.max(...bins), lo, hi, cut: (kth - lo) / (hi - lo || 1), B };
  }, [trace]);

  const steps: { k: string; d: string; v: React.ReactNode; live?: boolean }[] = [
    { k: "Parse", d: "pdf.js / text decoder", v: <><CountUp value={docCount} /> docs</> },
    { k: "Chunk", d: "800 chars · 150 overlap · sentence-aware", v: <><CountUp value={chunkCount} /> chunks</> },
    { k: "Embed", d: `MiniLM-L6 · 384-d · ${embedDevice?.toUpperCase() ?? "…"}`, v: "worker" },
    { k: "Store", d: "Float32Array + IndexedDB", v: "on-device" },
    { k: "Query", d: "embed your question", v: trace ? <><CountUp value={trace.embedMs} /> ms</> : "—", live: !!trace },
    { k: "Search", d: "cosine top-5 · brute force", v: trace ? <><CountUp value={trace.searchMs} decimals={2} /> ms</> : "—", live: !!trace },
    {
      k: "Generate",
      d: stats?.mode === "extractive" ? "extractive fallback (no WebGPU)" : `${modelLabel} · WebLLM`,
      v: stats?.decodeTokPerSec ? <><CountUp value={stats.decodeTokPerSec} decimals={1} /> tok/s</> : "—",
      live: !!stats?.decodeTokPerSec,
    },
  ];

  const key = trace?.query ?? "idle";

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
        <div>
          <div className="text-[11px] font-medium tracking-[0.14em] text-violet-300 uppercase">Under the hood</div>
          <div className="font-display text-2xl text-white">How it works</div>
        </div>
        <motion.button whileHover={{ rotate: 90 }} whileTap={{ scale: 0.85 }} onClick={onClose} className="rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white" aria-label="Close panel">
          <X className="size-4" />
        </motion.button>
      </div>

      <div className="flex-1 space-y-7 overflow-y-auto px-5 py-5 text-sm">
        <section>
          <h3 className="mb-3 text-[11px] font-semibold tracking-[0.12em] text-zinc-500 uppercase">RAG pipeline · all in this tab</h3>
          <motion.ol variants={stagger(0.05)} initial="hidden" animate="show" className="relative space-y-1.5 pl-5">
            <div className="absolute top-2 bottom-2 left-[5px] w-px bg-gradient-to-b from-violet-500/50 via-violet-400/30 to-emerald-400/40" />
            {steps.map((s) => (
              <motion.li key={s.k} variants={rise} className="relative">
                <span className={`absolute top-1/2 -left-[19px] size-2.5 -translate-y-1/2 rounded-full ${s.live ? "bg-violet-400 shadow-[0_0_10px_2px_rgba(167,139,250,0.7)]" : "bg-zinc-700"}`}>
                  {s.live && <span className="absolute inset-0 animate-ping rounded-full bg-violet-400/60" />}
                </span>
                <div className="glass flex items-center justify-between gap-2 rounded-xl px-3 py-2">
                  <div className="min-w-0">
                    <span className="font-medium text-zinc-100">{s.k}</span>
                    <span className="ml-2 text-xs text-zinc-500">{s.d}</span>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-emerald-300">{s.v}</span>
                </div>
              </motion.li>
            ))}
          </motion.ol>
        </section>

        {!trace && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-2xl p-4 text-zinc-400">
            Ask a question to watch retrieval happen: which chunks win, by how much, and where your question lands in embedding space.
          </motion.div>
        )}

        {trace && (
          <div key={key} className="space-y-7">
            <section>
              <h3 className="mb-3 text-[11px] font-semibold tracking-[0.12em] text-zinc-500 uppercase">
                Top-{trace.hits.length} for <span className="text-zinc-300 normal-case">“{trace.query.length > 40 ? trace.query.slice(0, 40) + "…" : trace.query}”</span>
              </h3>
              <motion.div variants={stagger(0.07)} initial="hidden" animate="show" className="space-y-2">
                {trace.hits.map((h) => (
                  <motion.button
                    key={h.chunkId}
                    variants={rise}
                    whileHover={{ x: 3, scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onCite(h)}
                    className="glass group block w-full rounded-xl p-2.5 text-left transition-colors hover:border-violet-400/40"
                  >
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="truncate text-zinc-300">
                        <span className="mr-1.5 font-mono font-semibold text-violet-300">[{h.n}]</span>
                        {h.docName}
                        {h.page ? ` · p.${h.page}` : ""}
                      </span>
                      <span className="font-mono text-emerald-300">
                        <CountUp value={h.score} decimals={3} />
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                      <motion.div
                        className="h-full origin-left rounded-full bg-gradient-to-r from-violet-500 to-emerald-300"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: Math.max(0.04, h.score) }}
                        transition={{ ...spring.soft, delay: 0.15 + h.n * 0.06 }}
                      />
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs text-zinc-500 group-hover:text-zinc-400">{h.text}</p>
                  </motion.button>
                ))}
              </motion.div>
            </section>

            {hist && (
              <section>
                <h3 className="mb-3 text-[11px] font-semibold tracking-[0.12em] text-zinc-500 uppercase">
                  Similarity of all {trace.allScores.length} chunks
                </h3>
                <div className="glass rounded-xl p-3">
                  <svg viewBox="0 0 300 96" className="w-full">
                    {hist.bins.map((b, i) => {
                      const h = (b / (hist.max || 1)) * 66;
                      const selected = (i + 1) / hist.B > hist.cut;
                      return (
                        <motion.rect
                          key={i}
                          x={8 + i * 11.8}
                          y={74 - h}
                          width={9.4}
                          height={Math.max(h, 0.001)}
                          rx={2}
                          className={selected ? "fill-violet-400" : "fill-zinc-600/70"}
                          style={{ originY: 1, transformBox: "fill-box" }}
                          initial={{ scaleY: 0 }}
                          animate={{ scaleY: 1 }}
                          transition={{ ...spring.bouncy, delay: 0.05 + i * 0.018 }}
                        />
                      );
                    })}
                    <line x1="6" x2="294" y1="75" y2="75" className="stroke-white/10" />
                    <text x={8} y={90} className="fill-zinc-500 font-mono text-[8px]">{hist.lo.toFixed(2)}</text>
                    <text x={292} y={90} textAnchor="end" className="fill-zinc-500 font-mono text-[8px]">{hist.hi.toFixed(2)}</text>
                    <text x={150} y={90} textAnchor="middle" className="fill-zinc-500 text-[8px]">cosine similarity → violet = retrieved</text>
                  </svg>
                </div>
              </section>
            )}

            {map && (
              <section>
                <h3 className="mb-3 text-[11px] font-semibold tracking-[0.12em] text-zinc-500 uppercase">Embedding space · PCA → 2D</h3>
                <div className="glass overflow-hidden rounded-xl">
                  <svg viewBox="0 0 300 200" className="w-full">
                    <defs>
                      <radialGradient id="q-glow">
                        <stop offset="0%" stopColor="#fcd34d" stopOpacity="0.55" />
                        <stop offset="100%" stopColor="#fcd34d" stopOpacity="0" />
                      </radialGradient>
                    </defs>
                    {map.points
                      .filter((p) => !p.rank)
                      .map((p, i) =>
                        map.points.length > 300 ? (
                          // Large libraries: static dots keep the panel at 60 fps.
                          <circle key={p.id} cx={p.x} cy={p.y} r={1.8} className="fill-zinc-400/40" />
                        ) : (
                        <motion.circle
                          key={p.id}
                          r={2.2}
                          className="fill-zinc-400/45"
                          initial={{ cx: map.query.x, cy: map.query.y, opacity: 0 }}
                          animate={{ cx: p.x, cy: p.y, opacity: 1 }}
                          transition={{ ...spring.soft, delay: Math.min(0.6, i * 0.004) }}
                        />
                        ),
                      )}
                    {map.points
                      .filter((p) => p.rank)
                      .map((p) => (
                        <motion.line
                          key={`l${p.id}`}
                          x1={map.query.x}
                          y1={map.query.y}
                          x2={p.x}
                          y2={p.y}
                          className="stroke-violet-300/60"
                          strokeWidth={1}
                          strokeDasharray="3 3"
                          initial={{ pathLength: 0, opacity: 0 }}
                          animate={{ pathLength: 1, opacity: 1 }}
                          transition={{ duration: 0.6, delay: 0.35 + (p.rank ?? 0) * 0.08, ease: "easeOut" }}
                        />
                      ))}
                    {map.points
                      .filter((p) => p.rank)
                      .map((p) => (
                        <motion.g key={p.id} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...spring.bouncy, delay: 0.45 + (p.rank ?? 0) * 0.08 }} style={{ originX: `${p.x}px`, originY: `${p.y}px`, transformBox: "view-box" }}>
                          <circle cx={p.x} cy={p.y} r={5} className="fill-violet-400 stroke-violet-100/70" strokeWidth={1} />
                          <text x={p.x} y={p.y + 2.6} textAnchor="middle" className="fill-zinc-950 font-mono text-[6.5px] font-bold">
                            {p.rank}
                          </text>
                        </motion.g>
                      ))}
                    <circle cx={map.query.x} cy={map.query.y} r={22} fill="url(#q-glow)" />
                    <motion.circle
                      cx={map.query.x}
                      cy={map.query.y}
                      r={6}
                      className="fill-none stroke-amber-300"
                      strokeWidth={1.2}
                      animate={{ r: [6, 16], opacity: [0.9, 0] }}
                      transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }}
                    />
                    <circle cx={map.query.x} cy={map.query.y} r={5.5} className="fill-amber-300 stroke-amber-50" strokeWidth={1.5} />
                  </svg>
                </div>
                <p className="mt-2 text-xs text-zinc-500">
                  <span className="text-amber-300">●</span> your question · <span className="text-violet-300">●</span> retrieved ·{" "}
                  <span className="text-zinc-400">●</span> other chunks. A lossy 2D view of 384 dimensions.
                </p>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
