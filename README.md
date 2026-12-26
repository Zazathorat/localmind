<div align="center">

# 🧠 LocalMind

**Private AI for your documents. A full RAG pipeline that runs 100% in your browser on WebGPU. No servers, no API keys, and nothing leaves your device.**

### [▶ Live demo: localmind-tawny.vercel.app](https://localmind-tawny.vercel.app)

<sub>Best in Chrome / Edge 113+ on a laptop or desktop with a GPU. Add <code>?nogpu</code> to the URL to see the no-WebGPU fallback.</sub>

![Next.js](https://img.shields.io/badge/Next.js_16-000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_v4-06B6D4?logo=tailwindcss&logoColor=white)
![WebGPU](https://img.shields.io/badge/WebGPU-005A9C)
![WebLLM](https://img.shields.io/badge/WebLLM_(MLC)-8B5CF6)
![transformers.js](https://img.shields.io/badge/🤗_transformers.js-FFD21E?logoColor=black)
![pdf.js](https://img.shields.io/badge/pdf.js-E34F26?logo=mozilla&logoColor=white)
![Motion](https://img.shields.io/badge/Motion_(Framer)-0055FF?logo=framer&logoColor=white)
![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-000?logo=shadcnui&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000?logo=vercel&logoColor=white)
[![CI](https://github.com/Zazathorat/localmind/actions/workflows/ci.yml/badge.svg)](https://github.com/Zazathorat/localmind/actions/workflows/ci.yml)

</div>

---

## Demo

![LocalMind demo: index sample docs, ask a question, stream a cited answer, pop open a citation, explore retrieval](docs/demo.gif)

<sub>Recorded from the live site in Chrome with real WebGPU inference (Llama 3.2 1B), not a mock-up.</sub>

## Screenshots

| Landing | Streamed answer with clickable citations |
| --- | --- |
| ![Hero](docs/01-hero.png) | ![Answer](docs/05-answer.png) |

| Citation chip pops open the retrieved chunk | Source view with the chunk highlighted in context |
| --- | --- |
| ![Citation](docs/06-citation.png) | ![Source](docs/09-source.png) |

| "How it works": live pipeline timings + top-k | Similarity histogram + PCA map of the embedding space |
| --- | --- |
| ![How it works](docs/07-how-it-works.png) | ![Embedding map](docs/08-embedding-map.png) |

| Model download orb (particles stream in, liquid fills) | No WebGPU? Clear notice + retrieval-only fallback |
| --- | --- |
| ![Model loading](docs/03-model-loading.png) | ![Fallback](docs/11-fallback.png) |

<p align="center">
  <img src="docs/12-mobile-hero.png" width="260" alt="Mobile landing" />
  &nbsp;&nbsp;
  <img src="docs/10-mobile-chat.png" width="260" alt="Mobile chat" />
</p>

## Why

Most "chat with your PDF" apps upload your files to someone else's server and pay an LLM API for every question. LocalMind does all of it inside the browser tab instead: parsing, chunking, embedding, vector search and generation. The privacy guarantee comes from the architecture rather than from a policy page, and hosting is a free static site.

## Features

- **Drag-and-drop PDF / Markdown / TXT**, parsed locally with pdf.js, keeping page numbers
- **Sentence-aware chunking** (800 chars with 150 overlap); exact character offsets are kept for every chunk
- **Embeddings in a Web Worker**: `all-MiniLM-L6-v2` (384-d) via transformers.js on WebGPU, with automatic WASM fallback
- **Vector store**: one flat, pre-normalised `Float32Array`, brute-force cosine top-k, persisted to IndexedDB
- **Streaming answers** from a 4-bit LLM via WebLLM in its own worker. Pick Llama 3.2 1B (fast), Qwen 2.5 1.5B (most accurate), Qwen 2.5 0.5B or SmolLM2 360M
- **Clickable citations**: `[1]` chips open the source document with the retrieved chunk highlighted and scrolled into view
- **Model download progress bar**, live **tokens/sec** badge, and time-to-first-token plus retrieval latency under every answer
- **"How it works" panel**: real per-stage timings, top-k scores, a similarity histogram over all chunks, and a PCA map of the embedding space with your question and the chunks it pulled
- **Graceful degradation**: without WebGPU it explains why, keeps search working on CPU (WASM), and answers with the most relevant quoted sentences plus citations
- **Persistent**: documents, vectors and chat history survive reloads; "Clear all data" wipes them
- **Warm-up pass** compiles the GPU kernels during model load, so the first question isn't slow (see numbers below)
- Picks `q4f16` shaders when the GPU supports `shader-f16`, otherwise `q4f32`

## Design & motion

The UI is built to feel physical without getting in the way of the ML work running on the same GPU:

- **One spring system** ([`Springy.tsx`](src/components/fx/Springy.tsx)): every hover lift, press squish, chip pop and panel slide uses the same three [Motion](https://motion.dev) spring presets (snappy, bouncy, soft), so the whole app moves consistently
- **Hero** with a word-by-word spring headline, a live pipeline strip (a glowing packet travels Parse → Generate), count-up stats and staggered glass cards
- **Model download orb**: particles stream into a glowing sphere whose liquid level and progress ring follow the download, with real MB, shard and elapsed numbers parsed from WebLLM's progress reports
- **Chat**: bubbles spring in, the newest streamed words shimmer, citation chips pop in and expand inline into the retrieved chunk, and stats count up when an answer finishes
- **Animated retrieval**: score bars spring to length, histogram bars rise in sequence, and on the PCA map the chunks fly out of the question point while dashed lines draw to the top-k
- **Glassmorphism on an aurora**: the background blobs are pre-blurred gradients animated only with `transform`, so they're composited on the GPU and never repaint
- **States**: boot skeletons, shimmer "thinking" steps, shake-in error cards with retry, an empty library, toasts for every background event (sonner), and confetti on two milestones only
- **Responsive**: a desktop three-pane layout; on tablets and phones the library and side panel become shadcn/ui sheets and the header compacts
- **Accessible motion**: `MotionConfig reducedMotion="user"` plus a CSS `prefers-reduced-motion` override, which also disables the confetti. Verified: the aurora's computed transform is frozen when reduced motion is on

**Frame pacing, measured.** I drove the production site with a script in headless Chrome (real WebGPU, RTX 4050 laptop, 1440×900) and recorded `requestAnimationFrame` deltas plus a `longtask` PerformanceObserver. On one run the compositor ran at ~120 Hz; on a later run it was vsync-locked at ~56 Hz:

| Interaction | p50 / p95 frame @ ~120 Hz | p50 / p95 frame @ ~56 Hz | Frames > 25 ms | Long tasks (>50 ms) |
| --- | --- | --- | --- | --- |
| Hero entrance (springs, stagger, aurora) | 7.9 / 8.1 ms | n/a | 3 of 280 (page load) | 0 |
| Indexing samples + toasts + confetti | 7.6 / 8.2 ms | n/a | 3 of 437 | 0 |
| **Streaming an answer (~57 tok/s)** | **8.0 / 8.1 ms** | **17.9 / 18.1 ms** | 0 | 0 |
| Citation chip expanding | 8.0 / 8.1 ms | 17.5 / 18.1 ms | 0 | 0 |
| "How it works" panel opening | 8.0 / 8.1 ms | 17.9 / 18.1 ms | 0–1 | 0 |

p95 sits right on p50 at both refresh rates, so the frames are paced to the display with no jank, even while the same GPU decodes tokens. The `prefers-reduced-motion` check passes too: with it emulated, the aurora's computed transform is frozen. Streaming stays smooth because React updates are throttled to ~30/s while tokens arrive, and the per-message layout animations that would re-measure on every token are deliberately left out.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Your browser tab — no backend"]
    direction LR
    U[Drop PDF / MD / TXT] --> P[pdf.js parser]
    P --> C[Sentence-aware chunker<br/>800 chars · 150 overlap]
    C --> EW
    subgraph EW[Embedding Web Worker]
      M[transformers.js<br/>all-MiniLM-L6-v2 · 384-d<br/>WebGPU → WASM fallback]
    end
    EW --> VS[(Vector store<br/>Float32Array + IndexedDB)]
    Q[Question] --> EW
    EW -- query vector --> S[Cosine top-k]
    VS --> S
    S --> PR[Prompt builder<br/>numbered passages · token budget]
    PR --> LW
    subgraph LW[LLM Web Worker]
      L[WebLLM / MLC<br/>Llama-3.2-1B · Qwen-2.5-1.5B<br/>4-bit · WebGPU]
    end
    LW -- token stream --> UI[Chat UI<br/>citation → highlighted chunk]
    S --> HW[How-it-works panel<br/>timings · histogram · PCA map]
  end
  CDN[(Hugging Face / MLC CDN)] -. one-time model weights, cached .-> EW
  CDN -. one-time model weights, cached .-> LW
```

The only network traffic is the one-time download of public model weights, which the browser then caches. Your documents and questions never leave the tab.

## How it works

1. **Parse.** PDFs go through pdf.js (worker from a version-pinned CDN). Text is rebuilt line by line and the start offset of each page is recorded, so every chunk knows its page. Markdown is lightly de-formatted.
2. **Chunk.** [`chunk.ts`](src/lib/chunk.ts) cuts at the best natural boundary in the second half of each 800-character window (paragraph > sentence > line > clause > word), then steps back 150 characters for overlap and snaps to a word boundary. Offsets always map exactly back to the source, which is what makes highlighted citations possible.
3. **Embed.** A dedicated worker ([`embed.worker.ts`](src/workers/embed.worker.ts)) runs `Xenova/all-MiniLM-L6-v2` with mean pooling and L2 normalisation in batches of 16. It uses WebGPU (fp32) when available and WASM (q8) otherwise.
4. **Store.** [`VectorStore`](src/lib/vector.ts) keeps every vector in one contiguous, pre-normalised `Float32Array`, so cosine similarity is a dot product in a cache-friendly loop. Chunks, vectors and chat history are persisted to IndexedDB.
5. **Retrieve.** The question is embedded in the same worker, every chunk is scored, and the top 5 are taken by partial selection, then trimmed to a ~1.4k-token context budget.
6. **Generate.** [`prompt.ts`](src/lib/prompt.ts) wraps the passages in `<passage id=…>` tags and asks the model to answer only from them and cite `[n]`. WebLLM streams tokens from a worker over an OpenAI-compatible API, with a frequency penalty so small models don't loop. A tested post-processor moves leading citations to the end of the sentence and drops a stray "couldn't find" sentence after an otherwise cited answer.
7. **Explain.** The "How it works" panel shows the real timings for each stage, the score distribution over every chunk, and a 2-D PCA projection of the embedding space (power iteration, [`pca2`](src/lib/vector.ts)).

## Performance (measured)

All numbers were measured by me on a laptop with an **NVIDIA GeForce RTX 4050 Laptop GPU** and an **AMD Ryzen 7 7445HS**, in a Chromium-based browser, using the bundled sample docs. They are taken from the app's own readouts (WebLLM's `usage.extra` stats and `performance.now()` timings).

**Generation (WebLLM, q4f16_1, warm)**

| Model | Decode speed | Time to first token | Samples |
| --- | --- | --- | --- |
| **Llama 3.2 1B Instruct** (default) | **63.6 tok/s** median (range 50.9–70.0) | **1.03 s** median (0.89–1.08) | 8 answers |
| Qwen 2.5 1.5B Instruct | 26.0 tok/s median (22.3–30.6) | 1.59 s median (1.52–1.84) | 4 answers |

**Cold start and the warm-up fix**

| | Before | After |
| --- | --- | --- |
| First question after loading the model | 26.8–29.7 s to first token (WebGPU shader compilation) | **0.89–0.97 s** to first token |
| Where the compile time goes | blocks the first answer | 32–38 s one-time warm-up behind the progress bar |
| One-time weight download | Llama 3.2 1B ≈ 665 MB, Qwen 2.5 1.5B ≈ 835 MB, then served from the browser cache | |

**Retrieval (in the browser)**

| Metric | Value |
| --- | --- |
| Query embedding, MiniLM on WebGPU (warm) | **73 ms** median (57–78 ms) |
| Query embedding, MiniLM on WASM (fallback, warm) | 56 ms |
| Cosine top-5 over 16 chunks | **0.1–1.2 ms** |
| Indexing a 3 KB doc (7 chunks) | 49–62 ms |

**Retrieval engine micro-benchmark** (`npm run bench`, Node 26, same CPU, random 384-d vectors):

| Chunks indexed | Top-5 search median | p95 |
| --- | --- | --- |
| 1,000 | 0.95 ms | 1.15 ms |
| 10,000 | 8.41 ms | 10.59 ms |
| 50,000 | 26.36 ms | 34.40 ms |

The chunker turns 1 MB of text into 1,822 chunks in 5.4 ms (~184 MB/s). Brute-force search stays under one 60 fps frame (16 ms) up to roughly 20k chunks (~15 MB of text), so an approximate nearest-neighbour index isn't needed at this scale. That is a deliberate trade for simplicity and exact results.

## Tests

```bash
npm test          # 23 unit tests: chunking + retrieval + prompt building (node:test, zero test deps)
npm run bench     # retrieval micro-benchmark
npm run typecheck # route types + tsc
npm run build

# optional: end-to-end capture in headless Chrome (screenshots, demo GIF, frame pacing, reduced-motion check)
npm i -D puppeteer-core jpeg-js gifenc && node scripts/capture.mjs https://localmind-tawny.vercel.app out
```

The tests cover exact offset round-trips, size limits, overlap and full coverage, paragraph/sentence/word boundary preference, giant-token hard cuts, PDF page mapping, cosine and top-k correctness, store growth and compaction (vectors stay aligned after deletes), nearest-neighbour ranking, PCA, prompt formatting, history truncation, citation parsing, context budgeting, answer clean-up (moving leading citations, dropping stray "not found" sentences and meta-commentary while keeping cited content), and the extractive fallback. [CI](.github/workflows/ci.yml) runs the tests, benchmark, type check and production build on every push, and Vercel auto-deploys `main`.

## Run locally

```bash
git clone https://github.com/Zazathorat/localmind && cd localmind
npm install
npm run dev       # http://localhost:3000. Use Chrome or Edge 113+ for WebGPU
```

## Browser support

Generated answers need WebGPU: Chrome/Edge 113+ on desktop, recent Chrome on Android, or Safari 26+. Elsewhere LocalMind shows a notice and keeps working in retrieval-only mode, with embeddings on WASM and answers built from the most relevant cited sentences.

## Project structure

```
src/
  app/                    Next.js shell (static page)
  components/             LocalMindApp (shell), Hero, Chat, DocsPanel, ModelOrb, HowItWorks, SourceViewer, Markdown
    fx/                   Aurora background, CountUp, shared spring presets
    ui/                   shadcn/ui primitives (button, select, sheet, tooltip, sonner, skeleton)
  lib/
    chunk.ts              sentence-aware chunker (pure, tested)
    vector.ts             VectorStore, cosine, top-k, PCA (pure, tested)
    prompt.ts             RAG prompt, citations, answer clean-up (pure, tested)
    rag.ts                index / retrieve orchestration
    embedder.ts llm.ts    worker clients (transformers.js, WebLLM)
    parse.ts db.ts        pdf.js parsing, IndexedDB persistence
  workers/                embed.worker.ts, llm.worker.ts
tests/                    node:test suites
bench/                    retrieval micro-benchmark
```

## Tech stack

Next.js 16 · React 19 · TypeScript · Tailwind CSS v4 · [Motion](https://motion.dev) · [shadcn/ui](https://ui.shadcn.com) · sonner · Geist + Instrument Serif · [WebLLM](https://github.com/mlc-ai/web-llm) · [transformers.js](https://github.com/huggingface/transformers.js) · [pdf.js](https://github.com/mozilla/pdf.js) · idb-keyval · Web Workers · WebGPU · GitHub Actions · Vercel

## License

MIT. The sample documents in `public/samples` are fictional and were written for this demo.
