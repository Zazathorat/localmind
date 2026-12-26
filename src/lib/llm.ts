"use client";

import type { MLCEngineInterface, InitProgressReport, ChatCompletionMessageParam } from "@mlc-ai/web-llm";

export interface ModelOption {
  id: string; // base id without the quantisation suffix
  label: string;
  sizeMB: number;
  note: string;
}

export const MODELS: ModelOption[] = [
  { id: "Llama-3.2-1B-Instruct", label: "Llama 3.2 1B", sizeMB: 880, note: "Best quality/speed balance" },
  { id: "Qwen2.5-1.5B-Instruct", label: "Qwen 2.5 1.5B", sizeMB: 1630, note: "Smartest, needs more VRAM" },
  { id: "Qwen2.5-0.5B-Instruct", label: "Qwen 2.5 0.5B", sizeMB: 950, note: "Fastest, lighter answers" },
  { id: "SmolLM2-360M-Instruct", label: "SmolLM2 360M", sizeMB: 380, note: "Tiny, for weak GPUs" },
];

export interface GPUInfo {
  ok: boolean;
  f16: boolean;
  reason?: string;
  adapter?: string;
}

interface GPUAdapterLike {
  features: { has(f: string): boolean };
  info?: { vendor?: string; architecture?: string; description?: string };
}

/** `?nogpu` in the URL simulates a browser without WebGPU (handy for demoing the fallback). */
export function forceNoGPU(): boolean {
  return typeof location !== "undefined" && new URLSearchParams(location.search).has("nogpu");
}

export async function detectWebGPU(): Promise<GPUInfo> {
  if (typeof navigator === "undefined") return { ok: false, f16: false, reason: "Not in a browser" };
  if (forceNoGPU()) return { ok: false, f16: false, reason: "WebGPU was disabled with ?nogpu (simulating an unsupported browser)." };
  const gpu = (navigator as unknown as { gpu?: { requestAdapter(o?: object): Promise<GPUAdapterLike | null> } }).gpu;
  if (!gpu) {
    return {
      ok: false,
      f16: false,
      reason: "Your browser doesn't expose WebGPU (navigator.gpu is missing).",
    };
  }
  try {
    const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) return { ok: false, f16: false, reason: "WebGPU is present but no GPU adapter was available." };
    const info = adapter.info;
    const name = [info?.vendor, info?.architecture || info?.description].filter(Boolean).join(" ");
    return { ok: true, f16: adapter.features.has("shader-f16"), adapter: name || "GPU" };
  } catch (e) {
    return { ok: false, f16: false, reason: `WebGPU adapter request failed: ${(e as Error).message}` };
  }
}

/** WebLLM prebuilt model id for a base model, picking f16 shaders when the GPU supports them. */
export function mlcModelId(base: string, f16: boolean): string {
  return `${base}-${f16 ? "q4f16_1" : "q4f32_1"}-MLC`;
}

export interface GenerateResult {
  text: string;
  ttftMs: number;
  totalMs: number;
  decodeTokPerSec?: number;
  prefillTokPerSec?: number;
  completionTokens?: number;
  promptTokens?: number;
}

export class LocalLLM {
  private engine: MLCEngineInterface | null = null;
  modelId: string | null = null;
  warmupMs = 0;
  private loadingId: string | null = null;

  get ready() {
    return this.engine !== null && this.loadingId === null;
  }

  async load(modelId: string, onProgress: (r: InitProgressReport) => void): Promise<void> {
    if (this.modelId === modelId && this.engine) return;
    this.loadingId = modelId;
    try {
      const webllm = await import("@mlc-ai/web-llm");
      if (this.engine) {
        this.engine.setInitProgressCallback(onProgress);
        await this.engine.reload(modelId);
      } else {
        const worker = new Worker(new URL("../workers/llm.worker.ts", import.meta.url), { type: "module" });
        this.engine = await webllm.CreateWebWorkerMLCEngine(worker, modelId, { initProgressCallback: onProgress });
      }
      // Warm-up: compiles the WebGPU prefill/decode pipelines now (behind the progress bar)
      // instead of making the first real question wait ~30 s for shader compilation.
      onProgress({ progress: 0.99, timeElapsed: 0, text: "Compiling GPU kernels (one-time warm-up)…" });
      const t0 = performance.now();
      await this.engine.chat.completions.create({
        messages: [{ role: "user", content: "Reply with OK." }],
        max_tokens: 4,
        temperature: 0,
      });
      this.warmupMs = performance.now() - t0;
      console.info(`[LocalMind] ${modelId} warm-up took ${this.warmupMs.toFixed(0)} ms`);
      await this.engine.resetChat();
      this.modelId = modelId;
    } finally {
      this.loadingId = null;
    }
  }

  async interrupt() {
    this.engine?.interruptGenerate();
  }

  async generate(
    messages: ChatCompletionMessageParam[],
    onToken: (textSoFar: string) => void,
  ): Promise<GenerateResult> {
    if (!this.engine) throw new Error("Model not loaded");
    const t0 = performance.now();
    let ttft = 0;
    let text = "";
    let usage: { prompt_tokens?: number; completion_tokens?: number; extra?: { decode_tokens_per_s?: number; prefill_tokens_per_s?: number } } | undefined;
    const stream = await this.engine.chat.completions.create({
      messages,
      stream: true,
      stream_options: { include_usage: true },
      temperature: 0.2,
      top_p: 0.9,
      frequency_penalty: 0.5, // small models loop on list items without this
      max_tokens: 640,
    });
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content ?? "";
      if (delta) {
        if (!ttft) ttft = performance.now() - t0;
        text += delta;
        onToken(text);
      }
      if (chunk.usage) usage = chunk.usage as typeof usage;
    }
    return {
      text,
      ttftMs: ttft,
      totalMs: performance.now() - t0,
      decodeTokPerSec: usage?.extra?.decode_tokens_per_s,
      prefillTokPerSec: usage?.extra?.prefill_tokens_per_s,
      completionTokens: usage?.completion_tokens,
      promptTokens: usage?.prompt_tokens,
    };
  }
}
