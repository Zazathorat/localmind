// Embedding worker: runs all-MiniLM-L6-v2 via transformers.js (WebGPU if available, else WASM)
// off the main thread so the UI stays responsive while indexing.
import { pipeline, env } from "@huggingface/transformers";

const EMBED_MODEL = "Xenova/all-MiniLM-L6-v2";
const BATCH = 16;

env.allowLocalModels = false;

type Tensorish = { tolist(): number[][]; dims: number[] };
type Extractor = (texts: string[], opts: { pooling: "mean"; normalize: boolean }) => Promise<Tensorish>;

let extractor: Extractor | null = null;
let device: "webgpu" | "wasm" = "wasm";
let loading: Promise<void> | null = null;

const post = (msg: unknown) => (self as unknown as { postMessage(m: unknown): void }).postMessage(msg);

async function hasWebGPU(): Promise<boolean> {
  const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return false;
  try {
    return !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

async function load(forceWasm = false): Promise<void> {
  const progress_callback = (p: { status: string; file?: string; progress?: number; loaded?: number; total?: number }) => {
    if (p.status === "progress") post({ type: "load-progress", file: p.file, progress: (p.progress ?? 0) / 100, loaded: p.loaded, total: p.total });
  };
  const create = (dev: "webgpu" | "wasm") =>
    (pipeline as unknown as (task: string, model: string, opts: object) => Promise<Extractor>)("feature-extraction", EMBED_MODEL, {
      device: dev,
      dtype: dev === "webgpu" ? "fp32" : "q8",
      progress_callback,
    });

  if (!forceWasm && (await hasWebGPU())) {
    try {
      extractor = await create("webgpu");
      device = "webgpu";
    } catch (e) {
      console.warn("[embed] WebGPU failed, falling back to WASM", e);
    }
  }
  if (!extractor) {
    extractor = await create("wasm");
    device = "wasm";
  }
  // Warm-up so the first real query isn't paying for shader compilation.
  const t0 = performance.now();
  await extractor(["warm up"], { pooling: "mean", normalize: true });
  post({ type: "ready", device, model: EMBED_MODEL, warmupMs: performance.now() - t0 });
}

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data as ({ id: number; type: "init" } | { id: number; type: "embed"; texts: string[] }) & { forceWasm?: boolean };
  try {
    if (!loading) loading = load(msg.forceWasm);
    await loading;
    if (msg.type === "init") {
      post({ id: msg.id, type: "result", vectors: [], dim: 0, device });
      return;
    }
    const out: number[][] = [];
    const t0 = performance.now();
    for (let i = 0; i < msg.texts.length; i += BATCH) {
      const batch = msg.texts.slice(i, i + BATCH);
      const res = await extractor!(batch, { pooling: "mean", normalize: true });
      out.push(...res.tolist());
      post({ id: msg.id, type: "batch", done: Math.min(i + BATCH, msg.texts.length), total: msg.texts.length });
    }
    post({ id: msg.id, type: "result", vectors: out, dim: out[0]?.length ?? 0, device, ms: performance.now() - t0 });
  } catch (err) {
    loading = null;
    post({ id: msg.id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
