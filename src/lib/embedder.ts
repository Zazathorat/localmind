"use client";

type WorkerMsg =
  | { type: "load-progress"; file?: string; progress: number; loaded?: number; total?: number }
  | { type: "ready"; device: "webgpu" | "wasm"; model: string; warmupMs: number }
  | { id: number; type: "batch"; done: number; total: number }
  | { id: number; type: "result"; vectors: number[][]; dim: number; device: string; ms?: number }
  | { id: number; type: "error"; message: string };

export interface EmbedderStatus {
  stage: "idle" | "loading" | "ready" | "error";
  progress: number;
  device?: "webgpu" | "wasm";
  text: string;
}

export const EMBED_MODEL_ID = "Xenova/all-MiniLM-L6-v2";
export const EMBED_DIM = 384;

/** Promise-based RPC client for the embedding Web Worker. */
export class Embedder {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<
    number,
    { resolve: (v: number[][]) => void; reject: (e: Error) => void; onBatch?: (d: number, t: number) => void }
  >();
  private forceWasm = false;
  /** Set after a WebGPU failure (e.g. device lost): the replacement worker runs on WASM. */
  private wasmFallback = false;
  private files = new Map<string, { loaded: number; total: number }>();
  status: EmbedderStatus = { stage: "idle", progress: 0, text: "Embedding model not loaded" };
  onStatus: (s: EmbedderStatus) => void = () => {};

  private ensure(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL("../workers/embed.worker.ts", import.meta.url), { type: "module" });
    const urlNoGpu = typeof location !== "undefined" && new URLSearchParams(location.search).has("nogpu");
    w.onmessage = (e: MessageEvent<WorkerMsg>) => this.handle(e.data);
    w.onerror = (e) => this.setStatus({ stage: "error", progress: 0, text: `Embedding worker crashed: ${e.message}` });
    this.worker = w;
    this.forceWasm = urlNoGpu || this.wasmFallback;
    this.setStatus({ stage: "loading", progress: 0, text: "Downloading embedding model (all-MiniLM-L6-v2)…" });
    return w;
  }

  private setStatus(s: EmbedderStatus) {
    this.status = s;
    this.onStatus(s);
  }

  private handle(m: WorkerMsg) {
    if (m.type === "load-progress") {
      if (m.file && m.total) this.files.set(m.file, { loaded: m.loaded ?? 0, total: m.total });
      let loaded = 0;
      let total = 0;
      for (const f of this.files.values()) {
        loaded += f.loaded;
        total += f.total;
      }
      this.setStatus({
        stage: "loading",
        progress: total ? loaded / total : m.progress,
        text: `Downloading embedding model… ${(loaded / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB`,
      });
      return;
    }
    if (m.type === "ready") {
      this.setStatus({ stage: "ready", progress: 1, device: m.device, text: `Embeddings ready on ${m.device.toUpperCase()}` });
      return;
    }
    const p = this.pending.get(m.id);
    if (!p) return;
    if (m.type === "batch") p.onBatch?.(m.done, m.total);
    else if (m.type === "result") {
      this.pending.delete(m.id);
      p.resolve(m.vectors);
    } else if (m.type === "error") {
      this.pending.delete(m.id);
      if (this.status.stage !== "ready") this.setStatus({ stage: "error", progress: 0, text: m.message });
      p.reject(new Error(m.message));
    }
  }

  private call(msg: object, onBatch?: (d: number, t: number) => void): Promise<number[][]> {
    const w = this.ensure();
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onBatch });
      w.postMessage({ id, forceWasm: this.forceWasm, ...msg });
    });
  }

  init(): Promise<number[][]> {
    return this.call({ type: "init" });
  }

  async embed(texts: string[], onBatch?: (done: number, total: number) => void): Promise<number[][]> {
    if (texts.length === 0) return [];
    try {
      return await this.call({ type: "embed", texts }, onBatch);
    } catch (e) {
      if (this.wasmFallback) throw e;
      // WebGPU sessions can die (device lost, driver reset, GPU contention). Restart once on WASM.
      console.warn("[LocalMind] embedding failed, restarting worker on WASM:", e);
      this.restart(true);
      return this.call({ type: "embed", texts }, onBatch);
    }
  }

  /** Terminate the worker (rejecting in-flight calls) so the next call starts a fresh one. */
  restart(wasm: boolean) {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(new Error("Embedding worker restarted"));
    this.pending.clear();
    this.files.clear();
    this.wasmFallback = this.wasmFallback || wasm;
  }
}
