"use client";

import { useMemo } from "react";
import { pca2 } from "@/lib/vector";
import type { AnswerStats, RetrievalTrace, Source } from "@/lib/types";
import { IconX } from "./Icons";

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
    // Sample for speed but always keep the retrieved chunks.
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
    const sx = (x: number) => 8 + ((x - minX) / (maxX - minX || 1)) * 284;
    const sy = (y: number) => 8 + ((y - minY) / (maxY - minY || 1)) * 184;
    const q = pts[pts.length - 1];
    return {
      points: idx.map((i, j) => ({ id: ids[i], x: sx(pts[j][0]), y: sy(pts[j][1]), hit: hitIds.has(ids[i]) })),
      query: { x: sx(q[0]), y: sy(q[1]) },
    };
    // getVectors is stable for a given trace; recompute only when the query changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trace]);

  const hist = useMemo(() => {
    if (!trace || trace.allScores.length === 0) return null;
    const bins = new Array(24).fill(0);
    const lo = Math.min(...trace.allScores);
    const hi = Math.max(...trace.allScores);
    for (const s of trace.allScores) bins[Math.min(23, Math.floor(((s - lo) / (hi - lo || 1)) * 24))]++;
    const kth = trace.hits.at(-1)?.score ?? hi;
    return { bins, max: Math.max(...bins), lo, hi, cut: (kth - lo) / (hi - lo || 1) };
  }, [trace]);

  const steps = [
    { k: "Parse", d: "pdf.js / text decoder", v: `${docCount} doc${docCount === 1 ? "" : "s"}` },
    { k: "Chunk", d: "800 chars, 150 overlap, sentence-aware", v: `${chunkCount} chunks` },
    { k: "Embed", d: `all-MiniLM-L6-v2 · 384-d · ${embedDevice?.toUpperCase() ?? "…"}`, v: "Web Worker" },
    { k: "Store", d: "Float32Array + IndexedDB", v: "on-device" },
    { k: "Query", d: "embed the question", v: trace ? `${trace.embedMs.toFixed(0)} ms` : "—" },
    { k: "Search", d: "cosine top-5, brute force", v: trace ? `${trace.searchMs.toFixed(2)} ms` : "—" },
    {
      k: "Generate",
      d: stats?.mode === "extractive" ? "extractive fallback (no WebGPU)" : `${modelLabel} · WebLLM / WebGPU`,
      v: stats?.decodeTokPerSec ? `${stats.decodeTokPerSec.toFixed(1)} tok/s` : "—",
    },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/10 p-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-violet-300">Under the hood</div>
          <div className="font-medium text-white">How it works</div>
        </div>
        <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white" aria-label="Close panel">
          <IconX />
        </button>
      </div>
      <div className="flex-1 space-y-6 overflow-y-auto p-4 text-sm">
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">RAG pipeline (all in your browser)</h3>
          <ol className="relative space-y-1.5 border-l border-violet-500/30 pl-4">
            {steps.map((s, i) => (
              <li key={s.k} className="relative">
                <span className={`absolute top-2 -left-[21px] h-2.5 w-2.5 rounded-full ${i >= 4 && trace ? "bg-violet-400 shadow-[0_0_10px] shadow-violet-400" : "bg-zinc-600"}`} />
                <div className="flex items-baseline justify-between gap-2 rounded-lg bg-white/[0.03] px-3 py-1.5 ring-1 ring-white/5">
                  <div className="min-w-0">
                    <span className="font-medium text-zinc-100">{s.k}</span>
                    <span className="ml-2 text-xs text-zinc-500">{s.d}</span>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-emerald-300">{s.v}</span>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {!trace && <p className="rounded-lg bg-white/[0.03] p-3 text-zinc-400 ring-1 ring-white/5">Ask a question to see which chunks were retrieved and why.</p>}

        {trace && (
          <>
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">Top-{trace.hits.length} retrieved chunks</h3>
              <div className="space-y-1.5">
                {trace.hits.map((h) => (
                  <button
                    key={h.chunkId}
                    onClick={() => onCite(h)}
                    className="group block w-full rounded-lg bg-white/[0.03] p-2 text-left ring-1 ring-white/5 transition hover:bg-white/[0.06] hover:ring-violet-400/40"
                  >
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="truncate text-zinc-300">
                        <span className="mr-1.5 font-semibold text-violet-300">[{h.n}]</span>
                        {h.docName}
                        {h.page ? ` · p.${h.page}` : ""}
                      </span>
                      <span className="font-mono text-emerald-300">{h.score.toFixed(3)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                      <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-400" style={{ width: `${Math.max(4, h.score * 100)}%` }} />
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs text-zinc-500 group-hover:text-zinc-400">{h.text}</p>
                  </button>
                ))}
              </div>
            </section>

            {hist && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Similarity of all {trace.allScores.length} chunks
                </h3>
                <svg viewBox="0 0 300 90" className="w-full rounded-lg bg-white/[0.03] ring-1 ring-white/5">
                  {hist.bins.map((b, i) => {
                    const h = (b / (hist.max || 1)) * 64;
                    const selected = (i + 1) / 24 > hist.cut;
                    return <rect key={i} x={10 + i * 11.7} y={74 - h} width={9.5} height={h} rx={1.5} className={selected ? "fill-violet-400" : "fill-zinc-600"} />;
                  })}
                  <text x={10} y={86} className="fill-zinc-500 text-[8px]">{hist.lo.toFixed(2)}</text>
                  <text x={290} y={86} textAnchor="end" className="fill-zinc-500 text-[8px]">{hist.hi.toFixed(2)}</text>
                  <text x={150} y={86} textAnchor="middle" className="fill-zinc-500 text-[8px]">cosine similarity → purple = retrieved</text>
                </svg>
              </section>
            )}

            {map && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">Embedding space (PCA → 2D)</h3>
                <svg viewBox="0 0 300 200" className="w-full rounded-lg bg-white/[0.03] ring-1 ring-white/5">
                  {map.points.filter((p) => !p.hit).map((p) => (
                    <circle key={p.id} cx={p.x} cy={p.y} r={2} className="fill-zinc-500/50" />
                  ))}
                  {map.points.filter((p) => p.hit).map((p) => (
                    <line key={`l${p.id}`} x1={map.query.x} y1={map.query.y} x2={p.x} y2={p.y} className="stroke-violet-400/40" strokeWidth={1} />
                  ))}
                  {map.points.filter((p) => p.hit).map((p) => (
                    <circle key={p.id} cx={p.x} cy={p.y} r={4} className="fill-violet-400" />
                  ))}
                  <circle cx={map.query.x} cy={map.query.y} r={6} className="fill-amber-300 stroke-amber-100" strokeWidth={1.5} />
                </svg>
                <p className="mt-1.5 text-xs text-zinc-500">
                  <span className="text-amber-300">●</span> your question · <span className="text-violet-300">●</span> retrieved · <span className="text-zinc-400">●</span> other chunks. 2D is a lossy view of 384 dimensions.
                </p>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
