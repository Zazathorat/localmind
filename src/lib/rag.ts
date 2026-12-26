"use client";

import { chunkText } from "./chunk";
import { VectorStore, topK } from "./vector";
import { parseFile } from "./parse";
import { uid } from "./db";
import { EMBED_DIM, EMBED_MODEL_ID, type Embedder } from "./embedder";
import type { ChunkRecord, DocRecord, RetrievalTrace, Source, StoredChunks } from "./types";

export const CHUNK_SIZE = 800;
export const CHUNK_OVERLAP = 150;
export const TOP_K = 5;

export interface IndexProgress {
  name: string;
  phase: "parsing" | "chunking" | "embedding" | "done" | "error";
  done: number;
  total: number;
  error?: string;
}

/** In-memory index: one flat vector store over every chunk of every document. */
export class RagIndex {
  store = new VectorStore<ChunkRecord>(EMBED_DIM, 1024);
  docs = new Map<string, DocRecord>();

  hydrate(docs: DocRecord[], chunks: StoredChunks[]) {
    for (const d of docs) this.docs.set(d.id, d);
    for (const c of chunks) {
      if (!this.docs.has(c.docId) || c.dim !== EMBED_DIM) continue;
      c.chunks.forEach((ch, i) => this.store.add(c.vectors.subarray(i * c.dim, (i + 1) * c.dim), ch));
    }
  }

  remove(docId: string) {
    this.docs.delete(docId);
    this.store.removeWhere((c) => c.docId === docId);
  }

  clear() {
    this.docs.clear();
    this.store.clear();
  }

  async addFile(
    file: File,
    embedder: Embedder,
    onProgress: (p: IndexProgress) => void,
  ): Promise<{ doc: DocRecord; stored: StoredChunks }> {
    const name = file.name;
    onProgress({ name, phase: "parsing", done: 0, total: 1 });
    const t0 = performance.now();
    const parsed = await parseFile(file);
    const parseMs = performance.now() - t0;
    if (!parsed.text.trim()) throw new Error(`No extractable text in ${name} (scanned PDF?)`);

    onProgress({ name, phase: "chunking", done: 0, total: 1 });
    const t1 = performance.now();
    const docId = uid();
    const chunks: ChunkRecord[] = chunkText(parsed.text, {
      size: CHUNK_SIZE,
      overlap: CHUNK_OVERLAP,
      pageStarts: parsed.pageStarts,
    }).map((c) => ({ ...c, id: `${docId}:${c.index}`, docId }));
    const chunkMs = performance.now() - t1;

    onProgress({ name, phase: "embedding", done: 0, total: chunks.length });
    await embedder.init(); // exclude one-time model download from the timing
    const t2 = performance.now();
    const vecs = await embedder.embed(
      chunks.map((c) => c.text),
      (done, total) => onProgress({ name, phase: "embedding", done, total }),
    );
    const embedMs = performance.now() - t2;

    const flat = new Float32Array(chunks.length * EMBED_DIM);
    vecs.forEach((v, i) => flat.set(v, i * EMBED_DIM));

    const doc: DocRecord = {
      id: docId,
      name,
      kind: parsed.kind,
      size: file.size,
      text: parsed.text,
      pageStarts: parsed.pageStarts,
      chunkCount: chunks.length,
      addedAt: Date.now(),
      timings: { parseMs, chunkMs, embedMs },
    };
    const stored: StoredChunks = { docId, chunks, vectors: flat, dim: EMBED_DIM, model: EMBED_MODEL_ID };
    this.docs.set(docId, doc);
    chunks.forEach((c, i) => this.store.add(flat.subarray(i * EMBED_DIM, (i + 1) * EMBED_DIM), c));
    onProgress({ name, phase: "done", done: chunks.length, total: chunks.length });
    return { doc, stored };
  }

  async retrieve(query: string, embedder: Embedder, k = TOP_K): Promise<RetrievalTrace> {
    const t0 = performance.now();
    const [qv] = await embedder.embed([query]);
    const embedMs = performance.now() - t0;

    const t1 = performance.now();
    const scores = this.store.scores(qv);
    const items = this.store.all();
    const order = topK(scores, k).map(([i]) => i);
    const searchMs = performance.now() - t1;

    const hits: Source[] = order.map((i, rank) => {
      const c = items[i];
      return {
        n: rank + 1,
        chunkId: c.id,
        docId: c.docId,
        docName: this.docs.get(c.docId)?.name ?? "unknown",
        text: c.text,
        start: c.start,
        end: c.end,
        page: c.page,
        score: scores[i],
      };
    });
    return {
      query,
      queryVec: qv,
      hits,
      allScores: Array.from(scores),
      chunkIds: items.map((c) => c.id),
      embedMs,
      searchMs,
    };
  }
}
