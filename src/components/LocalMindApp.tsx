"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import type { InitProgressReport } from "@mlc-ai/web-llm";
import { ArrowUp, Cpu, Library, Microscope, ShieldCheck, Sparkles, Square, Trash2, Upload, Zap } from "lucide-react";
import { toast } from "sonner";
import { Embedder, type EmbedderStatus } from "@/lib/embedder";
import { detectWebGPU, LocalLLM, MODELS, mlcModelId, type GPUInfo } from "@/lib/llm";
import { RagIndex, type IndexProgress } from "@/lib/rag";
import { buildMessages, cleanAnswer, extractiveAnswer, fitToBudget, type ChatTurn } from "@/lib/prompt";
import { clearDocs, deleteDoc, loadAll, loadChat, saveChat, saveDoc, uid } from "@/lib/db";
import { kindOf } from "@/lib/parse";
import { celebrate, originOf } from "@/lib/celebrate";
import type { ChatMessage, DocRecord, LoadProgress, RetrievalTrace, Source } from "@/lib/types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AssistantMessage, UserBubble } from "./Chat";
import { DocsPanel } from "./DocsPanel";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { ModelOrb } from "./ModelOrb";
import { SourceViewer } from "./SourceViewer";
import { Aurora } from "./fx/Aurora";
import { CountUp } from "./fx/CountUp";
import { Lift, rise, spring, stagger } from "./fx/Springy";
import { IconBrain, IconGithub } from "./Icons";

const REPO_URL = "https://github.com/Zazathorat/localmind";
const SAMPLES = ["/samples/acme-orbital-handbook.md", "/samples/webgpu-field-notes.md"];
const SUGGESTIONS = [
  { q: "How many vacation days do new employees get?", icon: <Sparkles className="size-4" /> },
  { q: "What is the policy for working remotely from another country?", icon: <ShieldCheck className="size-4" /> },
  { q: "Why is WebGPU faster than WebGL for ML inference?", icon: <Zap className="size-4" /> },
  { q: "Summarise the expense reimbursement rules.", icon: <Microscope className="size-4" /> },
];
const MODEL_KEY = "localmind:model";

type Panel = { kind: "source"; source: Source } | { kind: "how" } | null;

function useMedia(query: string, initial = true) {
  const [match, setMatch] = useState(initial);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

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
  const [liveTps, setLiveTps] = useState<number | null>(null);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const readyRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const celebrated = useRef(false);
  // Inline side panel only when there is room for sidebar + chat + panel; otherwise it opens as a sheet.
  const isDesktop = useMedia("(min-width: 1280px)");
  const isTablet = useMedia("(min-width: 768px)");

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
      // IndexedDB can stall (e.g. a pending deleteDatabase in another tab): never let it block the UI.
      const within = <T,>(p: Promise<T>, fallback: T, ms = 4000) =>
        Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
      const [info, store, chat] = await Promise.all([
        within(detectWebGPU(), { ok: false, f16: false, reason: "WebGPU detection timed out." }),
        within(loadAll(), { docs: [], chunks: [] }),
        within(loadChat(), [] as ChatMessage[]),
      ]);
      if (cancelled) return;
      if (saved && MODELS.some((m) => m.id === saved)) setModelBase(saved);
      setGpu(info);
      index().hydrate(store.docs, store.chunks);
      setDocs(store.docs);
      setChunkCount(index().store.size);
      setMessages(chat);
      setHydrated(true);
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
    const el = scrollRef.current;
    if (!el) return;
    // Only auto-follow when the user is already near the bottom.
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) el.scrollTo({ top: el.scrollHeight, behavior: busy ? "auto" : "smooth" });
  }, [messages, busy]);

  // ---- documents ----
  const addFiles = useCallback(async (files: File[], quiet = false) => {
    const ok = files.filter((f) => kindOf(f.name));
    if (ok.length < files.length) toast.warning("Skipped unsupported files", { description: "LocalMind reads PDF, Markdown and .txt files." });
    let added = 0;
    let chunks = 0;
    let ms = 0;
    for (const file of ok) {
      try {
        const { doc, stored } = await index().addFile(file, embedder(), setIndexing);
        await saveDoc(doc, stored);
        setDocs((d) => [...d, doc]);
        setChunkCount(index().store.size);
        added++;
        chunks += doc.chunkCount;
        ms += doc.timings?.embedMs ?? 0;
      } catch (e) {
        toast.error(`Couldn't index ${file.name}`, { description: (e as Error).message });
      }
    }
    setIndexing(null);
    if (added && !quiet) {
      toast.success(`Indexed ${added} document${added > 1 ? "s" : ""}`, {
        description: `${chunks} chunks embedded in ${ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`}, all on this device.`,
      });
    }
    return added;
  }, []);

  const loadSamples = async () => {
    setLoadingSamples(true);
    try {
      const files = await Promise.all(
        SAMPLES.map(async (url) => {
          const res = await fetch(url);
          const blob = await res.blob();
          return new File([blob], url.split("/").pop()!, { type: "text/markdown" });
        }),
      );
      const existing = new Set(docs.map((d) => d.name));
      const fresh = files.filter((f) => !existing.has(f.name));
      if (fresh.length === 0) {
        toast("Sample docs are already in your library");
        return;
      }
      const added = await addFiles(fresh);
      if (added) celebrate();
    } finally {
      setLoadingSamples(false);
    }
  };

  const removeDoc = async (id: string) => {
    const name = index().docs.get(id)?.name;
    index().remove(id);
    await deleteDoc(id);
    setDocs((d) => d.filter((x) => x.id !== id));
    setChunkCount(index().store.size);
    if (panel?.kind === "source" && panel.source.docId === id) setPanel(null);
    toast(`Removed ${name ?? "document"}`, { icon: <Trash2 className="size-4" /> });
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
    toast.success("All local data cleared");
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    addFiles(Array.from(e.dataTransfer.files));
  };

  // ---- model ----
  const modelId = gpu ? mlcModelId(modelBase, gpu.f16) : null;
  const model = MODELS.find((m) => m.id === modelBase) ?? MODELS[0];
  const modelLabel = model.label;
  const sizeLabel = model.sizeMB >= 1000 ? `${(model.sizeMB / 1000).toFixed(1)} GB` : `${model.sizeMB} MB`;

  const ensureModel = async (): Promise<boolean> => {
    if (!gpu?.ok || !modelId) return false;
    if (llm().ready && llm().modelId === modelId) return true;
    setLlmStatus({ stage: "loading", progress: 0, text: `Preparing ${modelLabel}…` });
    try {
      await llm().load(modelId, (r: InitProgressReport) => setLlmStatus({ stage: "loading", progress: r.progress, text: r.text }));
      setLlmStatus({ stage: "ready", progress: 1, text: `${modelLabel} ready` });
      toast.success(`${modelLabel} is ready`, { description: "Running on your GPU. Cached for next time." });
      if (!celebrated.current) {
        celebrated.current = true;
        requestAnimationFrame(() => celebrate(originOf(readyRef.current)));
      }
      return true;
    } catch (e) {
      setLlmStatus({ stage: "error", progress: 0, text: (e as Error).message });
      toast.error("Model failed to load", { description: `${(e as Error).message}. Try a smaller model.` });
      return false;
    }
  };

  const changeModel = (id: string) => {
    setModelBase(id);
    localStorage.setItem(MODEL_KEY, id);
    if (llmStatus.stage === "ready" || llmStatus.stage === "error") setLlmStatus({ stage: "idle", progress: 0, text: "" });
  };

  // ---- ask ----
  const ask = async (q: string, replaceId?: string) => {
    const question = q.trim();
    if (!question || busy) return;
    if (index().store.size === 0) {
      toast("Add a document first", { description: "Upload your own or load the sample docs.", icon: <Library className="size-4" /> });
      return;
    }
    setInput("");
    if (inputRef.current) inputRef.current.style.height = "";
    setBusy(true);
    const botId = uid();
    const prior = replaceId ? messages.slice(0, messages.findIndex((m) => m.id === replaceId) - 1) : messages;
    const history: ChatTurn[] = prior.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    const userMsg: ChatMessage = { id: uid(), role: "user", content: question, createdAt: Date.now() };
    setMessages(() => [...prior, userMsg, { id: botId, role: "assistant", content: "", createdAt: Date.now() }]);
    const patch = (p: Partial<ChatMessage>) => setMessages((ms) => ms.map((m) => (m.id === botId ? { ...m, ...p } : m)));

    try {
      const tr = await index().retrieve(question, embedder());
      setTrace(tr);
      const sources = fitToBudget(tr.hits, 1400).map((h, i) => ({ ...h, n: i + 1 }));
      const base = { embedMs: tr.embedMs, searchMs: tr.searchMs, searched: tr.allScores.length };
      patch({ sources });

      const canGenerate = await ensureModel();
      if (!canGenerate) {
        patch({ content: extractiveAnswer(question, sources), stats: { mode: "extractive", ...base } });
        return;
      }

      const t0 = performance.now();
      let tokens = 0;
      let lastPaint = 0;
      const res = await llm().generate(buildMessages(question, sources, history) as never, (text) => {
        tokens++;
        const now = performance.now();
        const dt = (now - t0) / 1000;
        // Throttle React updates to ~30/s while streaming to keep the UI at 60 fps.
        if (now - lastPaint > 33) {
          lastPaint = now;
          if (dt > 0.3) setLiveTps(tokens / dt);
          patch({ content: text });
        }
      });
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
      const msg = (e as Error).message ?? String(e);
      patch({ error: msg, content: "" });
      // A lost WebGPU device leaves the engine unusable: drop it so "Load model" starts fresh.
      if (/device|lost|destroy|gpu/i.test(msg) && llmRef.current?.ready) {
        llmRef.current = null;
        setLlmStatus({ stage: "idle", progress: 0, text: "" });
        toast.error("The GPU was reset", { description: "Reload the model to continue. Your documents are safe." });
      }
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
  const pickFiles = () => fileRef.current?.click();

  const panelBody =
    panel?.kind === "source" ? (
      <SourceViewer source={panel.source} doc={index().docs.get(panel.source.docId)} onClose={() => setPanel(null)} />
    ) : panel?.kind === "how" ? (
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
    ) : null;

  const docsPanel = (
    <DocsPanel
      docs={docs}
      hydrated={hydrated}
      chunkCount={chunkCount}
      indexing={indexing}
      dragging={dragging}
      embedDevice={embedStatus.device}
      onPick={pickFiles}
      onRemove={removeDoc}
      onSamples={loadSamples}
      onWipe={wipe}
    />
  );

  const showHero = hydrated && messages.length === 0 && docs.length === 0 && !indexing;
  const showSuggestions = hydrated && messages.length === 0 && (docs.length > 0 || !!indexing);
  const tps = liveTps ?? lastStats?.decodeTokPerSec;

  return (
    <div
      className="relative flex h-dvh flex-col overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <Aurora />

      {/* ---------- header ---------- */}
      <motion.header
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={spring.soft}
        className="z-20 flex items-center gap-2 border-b border-white/8 bg-zinc-950/40 px-3 py-2.5 backdrop-blur-xl sm:gap-3 sm:px-5"
      >
        <motion.a href="/" whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} className="flex items-center gap-2.5">
          <motion.div
            className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-violet-400 via-fuchsia-400 to-emerald-300 text-zinc-950 shadow-[0_6px_24px_-6px_rgba(139,92,246,0.9)]"
            whileHover={{ rotate: -8 }}
            transition={spring.bouncy}
          >
            <IconBrain width={18} height={18} />
          </motion.div>
          <div className="hidden leading-tight sm:block">
            <div className="font-display text-[22px] leading-none text-white">LocalMind</div>
            <div className="text-[11px] text-zinc-400">private AI for your documents</div>
          </div>
        </motion.a>

        <span className="glass hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] text-emerald-200 xl:inline-flex">
          <ShieldCheck className="size-3.5" /> 100% on-device
        </span>

        <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
          {gpu?.ok && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="hidden cursor-default items-center gap-1.5 rounded-full px-2 py-1 text-xs text-zinc-400 md:inline-flex">
                  <Cpu className="size-3.5" /> {gpu.adapter}
                  {!gpu.f16 && " · f32"}
                </span>
              </TooltipTrigger>
              <TooltipContent>WebGPU adapter{gpu.f16 ? " · shader-f16 supported" : ""}</TooltipContent>
            </Tooltip>
          )}

          <AnimatePresence>
            {tps ? (
              <motion.span
                key="tps"
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.5, opacity: 0 }}
                transition={spring.bouncy}
                className="glass hidden items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-xs text-emerald-300 sm:inline-flex"
                title={liveTps ? "live decode speed" : "last answer decode speed"}
              >
                <span className={`size-1.5 rounded-full ${liveTps ? "animate-pulse bg-emerald-400" : "bg-emerald-600"}`} />
                <CountUp value={tps} decimals={1} duration={0.4} /> <span className="max-sm:hidden">tok/s</span>
              </motion.span>
            ) : null}
          </AnimatePresence>

          <Select value={modelBase} onValueChange={changeModel} disabled={!gpu?.ok || llmStatus.stage === "loading" || busy}>
            <SelectTrigger size="sm" className="glass h-8 w-[124px] rounded-xl border-0 text-xs sm:w-[170px] sm:text-sm" aria-label="Model">
              <SelectValue>{modelLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent position="popper" className="glass-strong rounded-xl">
              {MODELS.map((m) => (
                <SelectItem key={m.id} value={m.id} className="rounded-lg">
                  <span className="font-medium">{m.label}</span>
                  <span className="ml-1.5 text-xs text-zinc-500">
                    {m.sizeMB >= 1000 ? `${(m.sizeMB / 1000).toFixed(1)} GB` : `${m.sizeMB} MB`} · {m.note}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <AnimatePresence mode="popLayout">
            {llmStatus.stage === "ready" ? (
              <motion.span
                key="ready"
                ref={readyRef}
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0, opacity: 0 }}
                transition={spring.bouncy}
                className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/15 px-2.5 py-1 text-xs text-violet-100 ring-1 ring-violet-400/40"
              >
                <span className="size-1.5 rounded-full bg-violet-300 shadow-[0_0_8px_rgba(196,181,253,0.9)]" />
                <span className="max-sm:hidden">model ready</span>
              </motion.span>
            ) : gpu?.ok ? (
              <motion.button
                key="load"
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                whileHover={{ y: -1.5, scale: 1.04 }}
                whileTap={{ scale: 0.94 }}
                transition={spring.snappy}
                onClick={ensureModel}
                disabled={llmStatus.stage === "loading"}
                aria-label="Load model"
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-2.5 text-xs sm:px-3 font-semibold text-white shadow-[0_8px_24px_-8px_rgba(168,85,247,0.9)] disabled:opacity-60 sm:text-sm"
              >
                <Zap className="size-3.5" />
                {llmStatus.stage === "loading" ? <span className="max-sm:hidden">Loading…</span> : <span className="max-sm:hidden">Load model</span>}
              </motion.button>
            ) : null}
          </AnimatePresence>

          <motion.button
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => setPanel(panel?.kind === "how" ? null : { kind: "how" })}
            className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-sm transition-colors ${panel?.kind === "how" ? "bg-white/12 text-white ring-1 ring-white/20" : "glass text-zinc-200"}`}
            aria-label="How it works"
          >
            <Microscope className="size-4" />
            <span className="hidden md:inline">How it works</span>
          </motion.button>

          <motion.button
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => setDocsOpen(true)}
            className="glass relative inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-sm text-zinc-200 md:hidden"
            aria-label="Library"
          >
            <Library className="size-4" />
            {docs.length > 0 && (
              <motion.span key={docs.length} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring.bouncy} className="absolute -top-1.5 -right-1.5 grid size-4 place-items-center rounded-full bg-violet-500 font-mono text-[10px] text-white">
                {docs.length}
              </motion.span>
            )}
          </motion.button>

          <motion.a whileHover={{ y: -1.5, rotate: -6 }} whileTap={{ scale: 0.9 }} href={REPO_URL} target="_blank" rel="noreferrer" className="hidden rounded-xl p-1.5 text-zinc-400 hover:text-white sm:block" aria-label="Source on GitHub">
            <IconGithub />
          </motion.a>
        </div>
      </motion.header>

      {/* ---------- WebGPU notice ---------- */}
      <AnimatePresence>
        {gpu && !gpu.ok && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="z-10 overflow-hidden border-b border-amber-300/20 bg-amber-400/[0.08] backdrop-blur-xl"
          >
            <div className="flex items-start gap-3 px-4 py-3 text-sm text-amber-100 sm:px-5">
              <div className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-amber-400/15 text-amber-200 ring-1 ring-amber-300/30">
                <Cpu className="size-4" />
              </div>
              <p className="leading-relaxed">
                <strong className="font-semibold">WebGPU isn&apos;t available here.</strong> {gpu.reason} LocalMind still indexes and searches your documents on the CPU (WebAssembly) and answers with the most relevant quoted passages. For generated answers, open this page in <strong>Chrome or Edge 113+</strong> on desktop (or Safari 26+) with hardware acceleration on.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex min-h-0 flex-1">
        {/* ---------- sidebar (desktop) ---------- */}
        <motion.aside
          initial={{ x: -24, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ ...spring.soft, delay: 0.1 }}
          className="hidden w-72 shrink-0 border-r border-white/8 bg-zinc-950/30 backdrop-blur-xl md:block"
        >
          {docsPanel}
        </motion.aside>

        {/* ---------- main ---------- */}
        <main className="relative flex min-w-0 flex-1 flex-col">
          {/* model download orb */}
          <AnimatePresence>
            {llmStatus.stage === "loading" && (
              <motion.div
                initial={{ opacity: 0, y: -24, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -16, scale: 0.9, transition: { duration: 0.25 } }}
                transition={spring.bouncy}
                className="pointer-events-none absolute inset-x-3 top-3 z-30 flex justify-center sm:inset-x-6"
              >
                <div className="pointer-events-auto w-full max-w-xl">
                  <ModelOrb progress={llmStatus.progress} text={llmStatus.text} modelLabel={modelLabel} sizeLabel={sizeLabel} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* embedding-model download pill */}
          <AnimatePresence>
            {embedStatus.stage === "loading" && (
              <motion.div
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                className="absolute top-3 left-1/2 z-20"
                style={{ x: "-50%" }}
              >
                <div className="glass-strong flex max-w-[92vw] items-center gap-2.5 rounded-full px-3.5 py-1.5 text-xs whitespace-nowrap text-zinc-300">
                  <span className="size-3 shrink-0 animate-spin rounded-full border-2 border-emerald-300/30 border-t-emerald-300" />
                  <span className="shimmer-text truncate font-medium">{isTablet ? embedStatus.text : "Loading embeddings…"}</span>
                  <span className="font-mono text-emerald-300">{Math.round(embedStatus.progress * 100)}%</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div ref={scrollRef} className="flex-1 overflow-y-auto">
            {!hydrated && <BootSkeleton />}
            {showHero && <Hero onSample={loadSamples} onUpload={pickFiles} loadingSamples={loadingSamples} />}
            {showSuggestions && <Suggestions docs={docs} onAsk={ask} indexing={loadingSamples || !!indexing} />}
            {messages.length > 0 && (
              <div className="mx-auto max-w-3xl space-y-7 px-3 pt-8 pb-10 sm:px-5">
                {messages.map((m, i) =>
                  m.role === "user" ? (
                    <UserBubble key={m.id} m={m} />
                  ) : (
                    <AssistantMessage
                      key={m.id}
                      m={m}
                      streaming={busy && i === messages.length - 1}
                      searchedCount={chunkCount}
                      onOpenSource={openSource}
                      onHow={() => setPanel({ kind: "how" })}
                      onRetry={m.error ? () => ask(messages[i - 1]?.content ?? "", m.id) : undefined}
                    />
                  ),
                )}
              </div>
            )}
          </div>

          {/* ---------- composer ---------- */}
          <form onSubmit={onSubmit} className="relative z-10 px-3 pt-2 pb-3 sm:px-5 sm:pb-4">
            <motion.div
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ ...spring.soft, delay: 0.15 }}
              className="glass-strong mx-auto flex max-w-3xl items-end gap-2 rounded-3xl p-2 focus-within:shadow-[0_0_0_1px_rgba(167,139,250,0.5),0_20px_60px_-20px_rgba(139,92,246,0.6)] transition-shadow"
            >
              <motion.button
                type="button"
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.9 }}
                onClick={pickFiles}
                className="grid size-10 shrink-0 place-items-center rounded-2xl text-zinc-400 hover:bg-white/8 hover:text-white"
                aria-label="Upload documents"
              >
                <Upload className="size-4" />
              </motion.button>
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    ask(input);
                  }
                }}
                rows={1}
                placeholder={
                  docs.length ? (isTablet ? "Ask anything about your documents…" : "Ask your documents…") : isTablet ? "Add a document to start chatting…" : "Add a document first…"
                }
                className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-1 py-2.5 text-[15px] text-zinc-100 placeholder-zinc-500 outline-none"
              />
              <AnimatePresence mode="popLayout" initial={false}>
                {busy ? (
                  <motion.button
                    key="stop"
                    type="button"
                    initial={{ scale: 0.5, rotate: -90 }}
                    animate={{ scale: 1, rotate: 0 }}
                    exit={{ scale: 0.5, rotate: 90 }}
                    whileTap={{ scale: 0.88 }}
                    transition={spring.bouncy}
                    onClick={() => llm().interrupt()}
                    className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15"
                    aria-label="Stop generating"
                  >
                    <Square className="size-3.5 fill-current" />
                  </motion.button>
                ) : (
                  <motion.button
                    key="send"
                    type="submit"
                    initial={{ scale: 0.5, rotate: 90 }}
                    animate={{ scale: 1, rotate: 0 }}
                    exit={{ scale: 0.5, rotate: -90 }}
                    whileHover={input.trim() ? { y: -2, scale: 1.06 } : undefined}
                    whileTap={{ scale: 0.88 }}
                    transition={spring.bouncy}
                    disabled={!input.trim()}
                    className="grid size-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-[0_8px_24px_-8px_rgba(168,85,247,0.9)] disabled:from-zinc-700 disabled:to-zinc-700 disabled:opacity-50 disabled:shadow-none"
                    aria-label="Send"
                  >
                    <ArrowUp className="size-4.5" />
                  </motion.button>
                )}
              </AnimatePresence>
            </motion.div>
            <div className="mx-auto mt-1.5 flex max-w-3xl justify-between gap-3 px-2 text-[11px] text-zinc-500">
              <span className="truncate">Answers come only from your documents. Click a citation to check it.</span>
              {messages.length > 0 && (
                <button type="button" onClick={() => setMessages([])} className="shrink-0 hover:text-zinc-300">
                  Clear chat
                </button>
              )}
            </div>
          </form>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".pdf,.md,.markdown,.txt,.text"
            className="hidden"
            onChange={(e) => {
              setDocsOpen(false);
              addFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </main>

        {/* ---------- right panel (desktop) ---------- */}
        <AnimatePresence mode="wait">
          {isDesktop && panel && (
            <motion.aside
              key={panel.kind === "source" ? `src-${panel.source.chunkId}` : "how"}
              initial={{ x: 48, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 48, opacity: 0, transition: { duration: 0.18 } }}
              transition={spring.soft}
              className="w-[440px] shrink-0 border-l border-white/8 bg-zinc-950/50 backdrop-blur-2xl"
            >
              {panelBody}
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* ---------- mobile sheets ---------- */}
      <Sheet open={!isDesktop && !!panel} onOpenChange={(o) => !o && setPanel(null)}>
        <SheetContent
          side={isTablet ? "right" : "bottom"}
          showCloseButton={false}
          className={`glass-strong border-white/10 p-0 ${isTablet ? "w-[440px] max-w-[90vw] sm:max-w-[440px]" : "h-[85dvh] rounded-t-3xl"}`}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{panel?.kind === "how" ? "How it works" : "Source"}</SheetTitle>
            <SheetDescription>Details panel</SheetDescription>
          </SheetHeader>
          {!isTablet && <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-white/20" />}
          <div className={isTablet ? "h-full" : "h-[calc(100%-12px)]"}>{panelBody}</div>
        </SheetContent>
      </Sheet>
      <Sheet open={docsOpen} onOpenChange={setDocsOpen}>
        <SheetContent side="left" className="glass-strong w-[86vw] max-w-sm border-white/10 p-0">
          <SheetHeader className="border-b border-white/8 px-4 py-3">
            <SheetTitle className="font-display text-2xl font-normal">Library</SheetTitle>
            <SheetDescription className="text-xs">Everything here stays in this browser.</SheetDescription>
          </SheetHeader>
          <div className="h-[calc(100%-76px)]">{docsPanel}</div>
        </SheetContent>
      </Sheet>

      {/* ---------- drag overlay ---------- */}
      <AnimatePresence>
        {dragging && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 z-50 grid place-items-center bg-violet-950/50 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.85, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9 }}
              transition={spring.bouncy}
              className="glass-strong rounded-3xl border-2 border-dashed border-violet-300/60 px-14 py-10 text-center"
            >
              <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 1, repeat: Infinity }}>
                <Upload className="mx-auto mb-3 size-9 text-violet-200" />
              </motion.div>
              <div className="font-display text-3xl text-white">Drop to index locally</div>
              <div className="mt-1 text-sm text-zinc-400">Nothing is uploaded anywhere</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function BootSkeleton() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-5 pt-16">
      <div className="shimmer-bg mx-auto h-12 w-3/4 rounded-2xl" />
      <div className="shimmer-bg mx-auto h-4 w-1/2 rounded-full" />
      <div className="grid grid-cols-2 gap-3 pt-6">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="shimmer-bg h-20 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

function Suggestions({ docs, onAsk, indexing }: { docs: DocRecord[]; onAsk: (q: string) => void; indexing: boolean }) {
  const hasSamples = indexing || docs.some((d) => d.name === "acme-orbital-handbook.md");
  const list = hasSamples
    ? SUGGESTIONS
    : [
        { q: "Summarise the main points of my documents.", icon: <Sparkles className="size-4" /> },
        { q: "What are the key numbers or deadlines mentioned?", icon: <Zap className="size-4" /> },
        { q: "List any rules or requirements.", icon: <ShieldCheck className="size-4" /> },
        { q: "What questions do these documents leave open?", icon: <Microscope className="size-4" /> },
      ];
  return (
    <motion.section variants={stagger(0.07, 0.05)} initial="hidden" animate="show" className="mx-auto max-w-3xl px-4 pt-12 pb-10 text-center sm:pt-20">
      <motion.div variants={rise} className="mx-auto mb-6 grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-violet-400 via-fuchsia-400 to-emerald-300 text-zinc-950 shadow-[0_16px_50px_-12px_rgba(139,92,246,0.9)]">
        <IconBrain width={28} height={28} />
      </motion.div>
      <motion.h2 variants={rise} className="font-display text-4xl leading-tight text-white sm:text-6xl">
        What do you want to <span className="text-gradient italic">know?</span>
      </motion.h2>
      <motion.p variants={rise} className="mt-3 text-zinc-400">
        {indexing && docs.length === 0 ? (
          <span className="shimmer-text">Indexing your documents on this device…</span>
        ) : (
          <>
            {docs.length} document{docs.length === 1 ? "" : "s"} indexed on this device. Try one of these:
          </>
        )}
      </motion.p>
      <motion.div variants={stagger(0.06, 0.1)} className="mt-8 grid gap-3 text-left sm:grid-cols-2">
        {list.map((s) => (
          <motion.div key={s.q} variants={rise}>
            <Lift onClick={() => onAsk(s.q)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onAsk(s.q)} className="glass group flex h-full cursor-pointer items-start gap-3 rounded-2xl p-4 transition-colors hover:border-violet-400/40">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-violet-500/15 text-violet-200 ring-1 ring-violet-400/30 transition-transform group-hover:scale-110 group-hover:rotate-6">{s.icon}</span>
              <span className="pt-1 text-sm text-zinc-200">{s.q}</span>
            </Lift>
          </motion.div>
        ))}
      </motion.div>
    </motion.section>
  );
}
