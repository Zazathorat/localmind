export type DocKind = "pdf" | "md" | "txt";

export interface DocRecord {
  id: string;
  name: string;
  kind: DocKind;
  size: number;
  text: string;
  pageStarts?: number[];
  chunkCount: number;
  addedAt: number;
  /** ms spent parsing / chunking / embedding, for the stats panel */
  timings?: { parseMs: number; chunkMs: number; embedMs: number };
}

export interface ChunkRecord {
  id: string;
  docId: string;
  index: number;
  text: string;
  start: number;
  end: number;
  page?: number;
}

export interface StoredChunks {
  docId: string;
  chunks: ChunkRecord[];
  /** Flat Float32Array of chunks.length * dim embeddings. */
  vectors: Float32Array;
  dim: number;
  model: string;
}

export interface Source {
  n: number;
  chunkId: string;
  docId: string;
  docName: string;
  text: string;
  start: number;
  end: number;
  page?: number;
  score: number;
}

export interface AnswerStats {
  mode: "llm" | "extractive";
  model?: string;
  embedMs: number;
  searchMs: number;
  searched: number;
  ttftMs?: number;
  decodeTokPerSec?: number;
  prefillTokPerSec?: number;
  completionTokens?: number;
  promptTokens?: number;
  totalMs?: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  stats?: AnswerStats;
  error?: string;
  createdAt: number;
}

export interface RetrievalTrace {
  query: string;
  queryVec: number[];
  hits: Source[];
  /** score of every chunk, aligned with `chunkIds` (for the score distribution) */
  allScores: number[];
  chunkIds: string[];
  embedMs: number;
  searchMs: number;
}

export interface LoadProgress {
  stage: "idle" | "loading" | "ready" | "error";
  progress: number; // 0..1
  text: string;
}
