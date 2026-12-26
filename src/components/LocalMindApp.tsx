"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import type { InitProgressReport } from "@mlc-ai/web-llm";
import { Embedder, type EmbedderStatus } from "@/lib/embedder";
import { detectWebGPU, LocalLLM, MODELS, mlcModelId, type GPUInfo } from "@/lib/llm";
import { RagIndex, type IndexProgress } from "@/lib/rag";
import { buildMessages, cleanAnswer, extractiveAnswer, fitToBudget, type ChatTurn } from "@/lib/prompt";
import { clearDocs, deleteDoc, loadAll, loadChat, saveChat, saveDoc, uid } from "@/lib/db";
import { kindOf } from "@/lib/parse";
import type { ChatMessage, DocRecord, LoadProgress, RetrievalTrace, Source } from "@/lib/types";
import { Markdown } from "./Markdown";
import { SourceViewer } from "./SourceViewer";
import { HowItWorks } from "./HowItWorks";
import { IconBrain, IconCpu, IconFile, IconGithub, IconSend, IconShield, IconSpark, IconStop, IconTrash, IconUpload } from "./Icons";

const REPO_URL = "https://github.com/Zazathorat/localmind";
const SAMPLES = ["/samples/acme-orbital-handbook.md", "/samples/webgpu-field-notes.md"];
const SUGGESTIONS = [
  "How many vacation days do new employees get?",
  "What is the policy for working remotely from another country?",
  "Why is WebGPU faster than WebGL for ML inference?",
  "Summarise the expense reimbursement rules.",
];
const MODEL_KEY = "localmind:model";

type Panel = { kind: "source"; source: Source } | { kind: "how" } | null;

export default function LocalMindApp() {
  const embedderRef = useRef<Embedder | null>(null);
  const llmRef = useRef<LocalLLM | null>(null);
  const indexRef = useRef<RagIndex | null>(null);

  const [gpu, setGpu] = useState<GPUInfo | null>(null);
  const [docs, setDocs] = useState<DocRecord[]>([]);
  const [chunkCount, setChunkCount] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [indexing, setIndexing] = useState<IndexProgress | null>(null);
  const [embedStatus, setEmbedStatus] = useState<EmbedderStatus>({ stage: "idle", progress: 0, text: "" });
  const [llmStatus, setLlmStatus] = useState<LoadProgress>({ stage: "idle", progress: 0, text: "" });
  const [modelBase, setModelBase] = useState(MODELS[0].id);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [trace, setTrace] = useState<RetrievalTrace | null>(null);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [liveTps, setLiveTps] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const index = () => (indexRef.current ??= new RagIndex());
  const embedder = () => {
    if (!embedderRef.current) {
      const e = new Embedder();
      e.onStatus = setEmbedStatus;
      embedderRef.current = e;
    }
    return embedderRef.current;
  };
  const llm = () => (llmRef.current ??= new LocalLLM());

  // ---- boot: detect WebGPU, restore persisted docs + chat ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = localStorage.getItem(MODEL_KEY);
      const [info, store, chat] = await Promise.all([detectWebGPU(), loadAll().catch(() => ({ docs: [], chunks: [] })), loadChat().catch(() => [])]);
      if (cancelled) return;
      if (saved && MODELS.some((m) => m.id === saved)) setModelBase(saved);
      setGpu(info);
      index().hydrate(store.docs, store.chunks);
      setDocs(store.docs);
      setChunkCount(index().store.size);
      setMessages(chat);
      setHydrated(true);
      // Pre-load the small embedding model in the background so the first query is fast.
      if (store.docs.length) embedder().init().catch(() => {});
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (hydrated) saveChat(messages).catch(() => {});
  }, [messages, hydrated]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // ---- documents ----
  const addFiles = useCallback(async (files: File[]) => {
    const ok = files.filter((f) => kindOf(f.name));
    if (ok.length < files.length) setToast("Skipped unsupported files — use PDF, Markdown or .txt");
    for (const file of ok) {
      try {
        const { doc, stored } = await index().addFile(file, embedder(), setIndexing);
        await saveDoc(doc, stored);
        setDocs((d) => [...d, doc]);
        setChunkCount(index().store.size);
      } catch (e) {
        setToast(`Couldn't index ${file.name}: ${(e as Error).message}`);
      }
    }
    setIndexing(null);
  }, []);

  const loadSamples = async () => {
    const files = await Promise.all(
      SAMPLES.map(async (url) => {
        const res = await fetch(url);
        const blob = await res.blob();
        return new File([blob], url.split("/").pop()!, { type: "text/markdown" });
      }),
    );
    const existing = new Set(docs.map((d) => d.name));
    await addFiles(files.filter((f) => !existing.has(f.name)));
  };

  const removeDoc = async (id: string) => {
    index().remove(id);
    await deleteDoc(id);
    setDocs((d) => d.filter((x) => x.id !== id));
    setChunkCount(index().store.size);
    if (panel?.kind === "source" && panel.source.docId === id) setPanel(null);
  };

  const wipe = async () => {
    if (!confirm("Delete all documents and chat history from this browser?")) return;
    index().clear();
    await clearDocs();
    setDocs([]);
    setChunkCount(0);
    setMessages([]);
    setTrace(null);
    setPanel(null);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    addFiles(Array.from(e.dataTransfer.files));
  };

  // ---- model ----
  const modelId = gpu ? mlcModelId(modelBase, gpu.f16) : null;
  const modelLabel = MODELS.find((m) => m.id === modelBase)?.label ?? modelBase;

  const ensureModel = async (): Promise<boolean> => {
    if (!gpu?.ok || !modelId) return false;
    if (llm().ready && llm().modelId === modelId) return true;
    setLlmStatus({ stage: "loading", progress: 0, text: `Preparing ${modelLabel}…` });
    try {
      await llm().load(modelId, (r: InitProgressReport) =>
        setLlmStatus({ stage: "loading", progress: r.progress, text: r.text }),
      );
      setLlmStatus({ stage: "ready", progress: 1, text: `${modelLabel} ready` });
      return true;
    } catch (e) {
      setLlmStatus({ stage: "error", progress: 0, text: (e as Error).message });
      return false;
    }
  };

  const changeModel = (id: string) => {
    setModelBase(id);
    localStorage.setItem(MODEL_KEY, id);
    if (llmStatus.stage === "ready") setLlmStatus({ stage: "idle", progress: 0, text: "" });
  };

  // ---- ask ----
  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    if (index().store.size === 0) {
      setToast("Add a document first (or load the sample docs).");
      return;
    }
    setInput("");
    setBusy(true);
    const userMsg: ChatMessage = { id: uid(), role: "user", content: question, createdAt: Date.now() };
    const botId = uid();
    const history: ChatTurn[] = messages
      .filter((m) => !m.error)
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((m) => [...m, userMsg, { id: botId, role: "assistant", content: "", createdAt: Date.now() }]);
    const patch = (p: Partial<ChatMessage>) => setMessages((ms) => ms.map((m) => (m.id === botId ? { ...m, ...p } : m)));

    try {
      const tr = await index().retrieve(question, embedder());
      setTrace(tr);
      const sources = fitToBudget(tr.hits, 1400).map((h, i) => ({ ...h, n: i + 1 }));
      const base = { embedMs: tr.embedMs, searchMs: tr.searchMs, searched: tr.allScores.length };
      patch({ sources });

      const canGenerate = await ensureModel();
      if (!canGenerate) {
        patch({
          content: extractiveAnswer(question, sources),
          stats: { mode: "extractive", ...base },
        });
        return;
      }

      const t0 = performance.now();
      let tokens = 0;
      const res = await llm().generate(buildMessages(question, sources, history) as never, (text) => {
        tokens++;
        const dt = (performance.now() - t0) / 1000;
        if (dt > 0.3) setLiveTps(tokens / dt);
        patch({ content: text });
      });
      setLiveTps(null);
      patch({
        content: cleanAnswer(res.text) || "(no answer)",
        stats: {
          mode: "llm",
          model: modelLabel,
          ...base,
          ttftMs: res.ttftMs,
          totalMs: res.totalMs,
          decodeTokPerSec: res.decodeTokPerSec,
          prefillTokPerSec: res.prefillTokPerSec,
          completionTokens: res.completionTokens,
          promptTokens: res.promptTokens,
        },
      });
    } catch (e) {
      patch({ error: (e as Error).message, content: "" });
    } finally {
      setBusy(false);
      setLiveTps(null);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    ask(input);
  };

  const lastStats = [...messages].reverse().find((m) => m.stats)?.stats;
  const openSource = (s: Source) => setPanel({ kind: "source", source: s });

  const getVectors = () => {
    const st = index().store;
    const items = st.all();
    return { ids: items.map((c) => c.id), vecs: items.map((_, i) => st.vector(i)) };
  };

  return (
    <div
      className="relative flex h-dvh flex-col overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {/* ---------- header ---------- */}
      <header className="z-10 flex flex-wrap items-center gap-3 border-b border-white/10 bg-zinc-950/80 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-emerald-400 text-zinc-950 shadow-lg shadow-violet-500/20">
            <IconBrain />
          </div>
          <div>
            <h1 className="text-[15px] leading-tight font-semibold text-white">LocalMind</h1>
            <p className="text-[11px] leading-tight text-zinc-400">Chat with your docs. Nothing leaves your device.</p>
          </div>
        </div>
        <span className="hidden items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-300 ring-1 ring-emerald-400/30 sm:inline-flex">
          <IconShield width={14} height={14} /> 100% on-device · no API keys
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {gpu?.ok && (
            <span className="hidden items-center gap-1.5 text-xs text-zinc-400 md:inline-flex" title="WebGPU adapter">
              <IconCpu width={14} height={14} /> {gpu.adapter}
              {!gpu.f16 && " · f32"}
            </span>
          )}
          <TpsBadge live={liveTps} last={lastStats?.decodeTokPerSec} />
          <select
            value={modelBase}
            onChange={(e) => changeModel(e.target.value)}
            disabled={!gpu?.ok || llmStatus.stage === "loading" || busy}
            className="rounded-lg border border-white/10 bg-zinc-900 px-2 py-1.5 text-sm text-zinc-200 outline-none focus:border-violet-400 disabled:opacity-50"
            aria-label="Model"
          >
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} · ~{m.sizeMB >= 1000 ? `${(m.sizeMB / 1000).toFixed(1)} GB` : `${m.sizeMB} MB`}
              </option>
            ))}
          </select>
          {llmStatus.stage === "ready" && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 px-2.5 py-1 text-xs text-violet-200 ring-1 ring-violet-400/30">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" /> model ready
            </span>
          )}
          {gpu?.ok && llmStatus.stage !== "ready" && (
            <button
              onClick={ensureModel}
              disabled={llmStatus.stage === "loading"}
              className="rounded-lg bg-violet-500 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-violet-400 disabled:opacity-60"
            >
              {llmStatus.stage === "loading" ? "Loading…" : "Load model"}
            </button>
          )}
          <button
            onClick={() => setPanel(panel?.kind === "how" ? null : { kind: "how" })}
            className={`rounded-lg px-3 py-1.5 text-sm ring-1 transition ${panel?.kind === "how" ? "bg-white/10 text-white ring-white/20" : "text-zinc-300 ring-white/10 hover:bg-white/5"}`}
          >
            How it works
          </button>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/5 hover:text-white" aria-label="Source on GitHub">
            <IconGithub />
          </a>
        </div>
      </header>

      {/* ---------- progress bars ---------- */}
      {llmStatus.stage === "loading" && <ProgressBar label={llmStatus.text} value={llmStatus.progress} color="violet" />}
      {llmStatus.stage === "error" && (
        <div className="bg-rose-500/10 px-4 py-2 text-sm text-rose-200">Model failed to load: {llmStatus.text}. Try a smaller model.</div>
      )}
      {embedStatus.stage === "loading" && <ProgressBar label={embedStatus.text} value={embedStatus.progress} color="emerald" />}
      {indexing && (
        <ProgressBar
          label={`${indexing.phase === "embedding" ? "Embedding" : indexing.phase === "parsing" ? "Parsing" : "Chunking"} ${indexing.name}${indexing.phase === "embedding" ? ` · ${indexing.done}/${indexing.total} chunks` : ""}`}
          value={indexing.total ? indexing.done / indexing.total : 0}
          color="emerald"
        />
      )}

      {gpu && !gpu.ok && (
        <div className="border-b border-amber-400/20 bg-amber-400/10 px-4 py-2.5 text-sm text-amber-100">
          <strong className="font-semibold">WebGPU isn&apos;t available here</strong> — {gpu.reason} LocalMind still indexes and searches your
          documents on the CPU (WebAssembly) and answers with the most relevant quoted passages. For generated answers, open this page in{" "}
          <strong>Chrome or Edge 113+</strong> on desktop (or Safari 26+), with hardware acceleration enabled.
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* ---------- sidebar ---------- */}
        <aside className="hidden w-72 shrink-0 flex-col border-r border-white/10 bg-zinc-950/40 md:flex">
          <div className="p-3">
            <button
              onClick={() => fileRef.current?.click()}
              className={`flex w-full flex-col items-center gap-1.5 rounded-xl border border-dashed px-3 py-5 text-center transition ${dragging ? "border-violet-400 bg-violet-500/10" : "border-white/15 hover:border-violet-400/60 hover:bg-white/[0.03]"}`}
            >
              <IconUpload className="text-violet-300" />
              <span className="text-sm font-medium text-zinc-200">Drop files or click to upload</span>
              <span className="text-xs text-zinc-500">PDF · Markdown · TXT</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".pdf,.md,.markdown,.txt,.text"
              className="hidden"
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </div>
          <div className="flex items-center justify-between px-4 pb-1 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
            <span>Documents</span>
            <span className="font-mono normal-case">{chunkCount} chunks</span>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto px-2">
            {docs.length === 0 && hydrated && (
              <div className="m-2 rounded-lg bg-white/[0.03] p-3 text-xs text-zinc-400 ring-1 ring-white/5">
                No documents yet.{" "}
                <button onClick={loadSamples} className="text-violet-300 underline-offset-2 hover:underline">
                  Load two sample docs
                </button>{" "}
                to try it out.
              </div>
            )}
            {docs.map((d) => (
              <div key={d.id} className="group flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-white/[0.04]">
                <IconFile className="shrink-0 text-zinc-500" width={16} height={16} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-zinc-200" title={d.name}>
                    {d.name}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {d.kind.toUpperCase()} · {fmtBytes(d.size)} · {d.chunkCount} chunks
                    {d.timings ? ` · ${fmtMs(d.timings.embedMs)}` : ""}
                  </div>
                </div>
                <button
                  onClick={() => removeDoc(d.id)}
                  className="rounded p-1 text-zinc-600 opacity-0 transition group-hover:opacity-100 hover:bg-rose-500/10 hover:text-rose-300"
                  aria-label={`Remove ${d.name}`}
                >
                  <IconTrash width={15} height={15} />
                </button>
              </div>
            ))}
          </div>
          <div className="space-y-2 border-t border-white/10 p-3 text-xs text-zinc-500">
            <div className="flex items-center justify-between">
              <span>Embeddings</span>
              <span className="text-zinc-300">{embedStatus.device ? `MiniLM · ${embedStatus.device.toUpperCase()}` : "not loaded"}</span>
            </div>
            <div className="flex gap-2">
              {docs.length > 0 && (
                <button onClick={loadSamples} className="flex-1 rounded-lg px-2 py-1.5 ring-1 ring-white/10 hover:bg-white/5 hover:text-zinc-300">
                  + Samples
                </button>
              )}
              <button onClick={wipe} className="flex-1 rounded-lg px-2 py-1.5 ring-1 ring-white/10 hover:bg-rose-500/10 hover:text-rose-300">
                Clear all data
              </button>
            </div>
          </div>
        </aside>

        {/* ---------- chat ---------- */}
        <main className="flex min-w-0 flex-1 flex-col">
          <div ref={scrollRef} className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-3xl space-y-6 px-4 py-6">
              {messages.length === 0 && hydrated && (
                <EmptyState
                  hasDocs={docs.length > 0}
                  onSample={loadSamples}
                  onUpload={() => fileRef.current?.click()}
                  onAsk={ask}
                />
              )}
              {messages.map((m) => (
                <MessageView key={m.id} m={m} onCite={openSource} streaming={busy && m === messages[messages.length - 1]} onHow={() => setPanel({ kind: "how" })} />
              ))}
            </div>
          </div>

          <form onSubmit={onSubmit} className="border-t border-white/10 bg-zinc-950/60 p-3 backdrop-blur">
            <div className="mx-auto flex max-w-3xl items-end gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="rounded-xl p-3 text-zinc-400 ring-1 ring-white/10 hover:bg-white/5 hover:text-white md:hidden"
                aria-label="Upload documents"
              >
                <IconUpload />
              </button>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    ask(input);
                  }
                }}
                rows={1}
                placeholder={docs.length ? "Ask anything about your documents…" : "Upload a document to start…"}
                className="max-h-40 min-h-12 flex-1 resize-none rounded-xl border border-white/10 bg-zinc-900 px-4 py-3 text-[15px] text-zinc-100 placeholder-zinc-500 outline-none focus:border-violet-400/70"
              />
              {busy ? (
                <button
                  type="button"
                  onClick={() => llm().interrupt()}
                  className="rounded-xl bg-zinc-800 p-3 text-zinc-200 ring-1 ring-white/10 hover:bg-zinc-700"
                  aria-label="Stop generating"
                >
                  <IconStop />
                </button>
              ) : (
                <button type="submit" disabled={!input.trim()} className="rounded-xl bg-violet-500 p-3 text-white transition hover:bg-violet-400 disabled:opacity-40" aria-label="Send">
                  <IconSend />
                </button>
              )}
            </div>
            <div className="mx-auto mt-1.5 flex max-w-3xl justify-between text-[11px] text-zinc-600">
              <span>Answers come only from your documents and may be imperfect — click a citation to check.</span>
              {messages.length > 0 && (
                <button type="button" onClick={() => setMessages([])} className="hover:text-zinc-400">
                  Clear chat
                </button>
              )}
            </div>
          </form>
        </main>

        {/* ---------- right panel ---------- */}
        {panel && (
          <aside className="fixed inset-0 z-20 flex w-full flex-col border-l border-white/10 bg-zinc-950 lg:static lg:w-[420px] lg:shrink-0">
            {panel.kind === "source" ? (
              <SourceViewer source={panel.source} doc={index().docs.get(panel.source.docId)} onClose={() => setPanel(null)} />
            ) : (
              <HowItWorks
                trace={trace}
                stats={lastStats}
                getVectors={getVectors}
                chunkCount={chunkCount}
                docCount={docs.length}
                embedDevice={embedStatus.device}
                modelLabel={modelLabel}
                onCite={openSource}
                onClose={() => setPanel(null)}
              />
            )}
          </aside>
        )}
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-violet-950/60 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-violet-300 px-10 py-8 text-center text-violet-100">
            <IconUpload className="mx-auto mb-2" width={32} height={32} />
            Drop to index locally
          </div>
        </div>
      )}
      {toast && (
        <div className="absolute bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-lg bg-zinc-800 px-4 py-2 text-sm text-zinc-100 shadow-xl ring-1 ring-white/10">{toast}</div>
      )}
    </div>
  );
}

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function fmtMs(ms: number) {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

function TpsBadge({ live, last }: { live: number | null; last?: number }) {
  const v = live ?? last;
  if (!v) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 font-mono text-xs text-emerald-300 ring-1 ring-white/10" title={live ? "live decode speed" : "last answer decode speed"}>
      <span className={`h-1.5 w-1.5 rounded-full ${live ? "animate-pulse bg-emerald-400" : "bg-emerald-600"}`} />
      {v.toFixed(1)} tok/s
    </span>
  );
}

function ProgressBar({ label, value, color }: { label: string; value: number; color: "violet" | "emerald" }) {
  return (
    <div className="border-b border-white/5 bg-zinc-950 px-4 py-2" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="mb-1 flex justify-between gap-4 text-xs text-zinc-400">
        <span className="truncate">{label}</span>
        <span className="font-mono">{Math.round(value * 100)}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${color === "violet" ? "bg-gradient-to-r from-violet-600 to-violet-400" : "bg-gradient-to-r from-emerald-600 to-emerald-400"}`}
          style={{ width: `${Math.max(2, value * 100)}%` }}
        />
      </div>
    </div>
  );
}

function EmptyState({ hasDocs, onSample, onUpload, onAsk }: { hasDocs: boolean; onSample: () => void; onUpload: () => void; onAsk: (q: string) => void }) {
  return (
    <div className="pt-6 text-center sm:pt-12">
      <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-emerald-400 text-zinc-950 shadow-2xl shadow-violet-500/30">
        <IconBrain width={28} height={28} />
      </div>
      <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Your documents. Your GPU. Your business.</h2>
      <p className="mx-auto mt-3 max-w-xl text-zinc-400">
        LocalMind runs a full retrieval-augmented generation pipeline in this tab — PDF parsing, embeddings, vector search and a
        quantised LLM on WebGPU. No server ever sees your files.
      </p>
      {!hasDocs ? (
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button onClick={onUpload} className="rounded-xl bg-violet-500 px-5 py-2.5 font-medium text-white shadow-lg shadow-violet-500/20 hover:bg-violet-400">
            Upload documents
          </button>
          <button onClick={onSample} className="rounded-xl px-5 py-2.5 font-medium text-zinc-200 ring-1 ring-white/15 hover:bg-white/5">
            Try with sample docs
          </button>
        </div>
      ) : (
        <div className="mx-auto mt-7 grid max-w-2xl gap-2 sm:grid-cols-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => onAsk(s)} className="flex items-start gap-2 rounded-xl bg-white/[0.03] p-3 text-left text-sm text-zinc-300 ring-1 ring-white/10 transition hover:bg-white/[0.06] hover:ring-violet-400/40">
              <IconSpark className="mt-0.5 shrink-0 text-violet-300" width={16} height={16} />
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="mx-auto mt-10 grid max-w-2xl grid-cols-3 gap-3 text-left text-xs">
        {[
          ["Private", "Files never leave the browser. Stored in IndexedDB."],
          ["Grounded", "Every answer cites the exact chunk it came from."],
          ["Free", "No API keys, no server costs — your GPU does the work."],
        ].map(([t, d]) => (
          <div key={t} className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/5">
            <div className="font-medium text-zinc-200">{t}</div>
            <div className="mt-1 text-zinc-500">{d}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MessageView({ m, onCite, streaming, onHow }: { m: ChatMessage; onCite: (s: Source) => void; streaming: boolean; onHow: () => void }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-violet-500/15 px-4 py-2.5 text-zinc-100 ring-1 ring-violet-400/20">{m.content}</div>
      </div>
    );
  }
  const s = m.stats;
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-emerald-400 text-zinc-950">
        <IconBrain width={15} height={15} />
      </div>
      <div className="min-w-0 flex-1 text-zinc-300">
        {m.error ? (
          <div className="rounded-lg bg-rose-500/10 p-3 text-sm text-rose-200 ring-1 ring-rose-400/20">Something went wrong: {m.error}</div>
        ) : m.content ? (
          <>
            {s?.mode === "extractive" && (
              <div className="mb-2 inline-block rounded-md bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-200 ring-1 ring-amber-300/20">
                Retrieval-only answer (no WebGPU) — most relevant passages:
              </div>
            )}
            <Markdown text={m.content} sources={m.sources} onCite={onCite} />
            {streaming && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-violet-400 align-middle" />}
          </>
        ) : (
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            <span className="h-2 w-2 animate-ping rounded-full bg-violet-400" />
            {m.sources ? "Thinking with your documents…" : "Searching your documents…"}
          </div>
        )}

        {m.sources && m.sources.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {m.sources.map((src) => (
              <button
                key={src.chunkId}
                onClick={() => onCite(src)}
                className="flex max-w-full items-center gap-1.5 rounded-lg bg-white/[0.03] px-2 py-1 text-xs text-zinc-400 ring-1 ring-white/10 transition hover:bg-white/[0.07] hover:text-zinc-200"
                title={src.text.slice(0, 200)}
              >
                <span className="font-semibold text-violet-300">{src.n}</span>
                <span className="max-w-40 truncate">{src.docName}</span>
                {src.page && <span className="text-zinc-600">p.{src.page}</span>}
                <span className="font-mono text-emerald-400/80">{src.score.toFixed(2)}</span>
              </button>
            ))}
          </div>
        )}

        {s && (
          <button onClick={onHow} className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-600 hover:text-zinc-400" title="Open How it works">
            <span>embed {s.embedMs.toFixed(0)}ms</span>
            <span>search {s.searchMs.toFixed(2)}ms / {s.searched} chunks</span>
            {s.ttftMs ? <span>first token {(s.ttftMs / 1000).toFixed(2)}s</span> : null}
            {s.decodeTokPerSec ? <span className="text-emerald-500/80">{s.decodeTokPerSec.toFixed(1)} tok/s</span> : null}
            {s.model && <span>{s.model}</span>}
          </button>
        )}
      </div>
    </div>
  );
}
