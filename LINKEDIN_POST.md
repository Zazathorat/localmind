# LinkedIn post (ready to paste)

I built an AI that reads your documents without ever seeing them. 🧠🔒

LocalMind is a "chat with your PDFs" app where the whole AI pipeline runs inside your browser tab. There's no server, no API key, and no upload. Close the tab and nobody else ever had your files.

How it works under the hood:
📄 pdf.js parses PDFs/Markdown locally and keeps page numbers
✂️ A sentence-aware chunker splits text into overlapping passages that keep exact character offsets
🔢 transformers.js runs all-MiniLM-L6-v2 embeddings in a Web Worker on WebGPU (with a WASM fallback)
🔎 A Float32Array vector store does cosine top-k search and persists to IndexedDB
🤖 WebLLM runs a 4-bit Llama 3.2 1B / Qwen 2.5 1.5B on the GPU and streams answers with clickable citations that highlight the exact source chunk

Numbers I measured on my RTX 4050 laptop:
⚡ ~64 tokens/sec with Llama 3.2 1B (~26 tok/s with the smarter Qwen 2.5 1.5B)
⚡ ~1 s to first token
⚡ ~73 ms to embed a question and ~1 ms to search; the retrieval engine searches 10,000 chunks in ~8 ms

Things I learned along the way:
• The first WebGPU generation spends ~30 s compiling shaders, so I moved that into a warm-up pass behind the loading bar and the first answer now starts in under a second
• Small models love to append "I couldn't find that…" to a perfectly good answer. A tested post-processor fixes it.
• Graceful degradation matters: without WebGPU the app still searches on CPU and answers with cited quotes

There's also a "How it works" panel that visualises retrieval live: per-stage timings, a similarity histogram, and a PCA map of the embedding space where your question's neighbours fly out to meet it.

I spent real time on the feel, too: Framer Motion springs on every interaction, a glowing orb that fills as the model downloads, citation chips that pop open into the exact source passage, and a glassy aurora theme that respects reduced-motion settings. I measured it at an 8.1 ms p95 frame time while streaming tokens, so the GPU runs an LLM and the UI still holds 60 fps.

Built with Next.js, TypeScript, Tailwind, shadcn/ui, Motion, WebLLM, transformers.js, pdf.js and Web Workers. It has 23 unit tests in CI and is hosted for free on Vercel.

🔗 Try it (Chrome/Edge): https://localmind-tawny.vercel.app
💻 Code: https://github.com/Zazathorat/localmind

I'm looking for software engineering / ML engineering internships, so if your team works on AI, web performance or privacy-first products, I'd love to chat!

#WebGPU #AI #RAG #LLM #JavaScript #NextJS #MachineLearning #Privacy #OpenSource #Internship

---

# Resume bullets

- **Built LocalMind, a privacy-first RAG app** that runs PDF parsing, embeddings, vector search and LLM inference entirely in the browser (Next.js, TypeScript, WebLLM, transformers.js, WebGPU). It streams cited answers at **~64 tokens/s with ~1 s time-to-first-token** on a laptop GPU, with zero server or API cost.
- **Engineered the retrieval pipeline**: a sentence-aware chunker with exact offsets, an embedding Web Worker with WebGPU→WASM fallback, and a Float32Array cosine top-k store persisted in IndexedDB. Measured **<1 ms search over 1k chunks and ~8 ms over 10k**, with **73 ms query embedding**.
- **Cut first-answer latency from ~30 s to under 1 s** by moving WebGPU shader compilation into a warm-up pass at model load. Designed an animated, accessible UI (Motion, shadcn/ui) that holds a **p95 frame time of 8.1 ms (60 fps+) while streaming tokens**. Backed by **23 unit tests** and GitHub Actions CI with auto-deploy to Vercel.
