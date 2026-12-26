// Micro-benchmark for the retrieval hot path: `node bench/retrieval.bench.ts`
// Measures brute-force cosine top-k over 384-d vectors (all-MiniLM-L6-v2 size) and chunking throughput.
import { VectorStore } from "../src/lib/vector.ts";
import { chunkText } from "../src/lib/chunk.ts";

const DIM = 384;
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const randVec = () => Float32Array.from({ length: DIM }, rand);

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

console.log(`Node ${process.version} · ${process.platform}/${process.arch}`);
console.log("\nTop-5 cosine search (384-d, brute force):");
console.log("chunks   | median   | p95");
for (const n of [1_000, 10_000, 50_000]) {
  const store = new VectorStore<number>(DIM, n);
  for (let i = 0; i < n; i++) store.add(randVec(), i);
  const times: number[] = [];
  for (let r = 0; r < 5; r++) store.search(randVec(), 5); // warm-up
  for (let r = 0; r < 50; r++) {
    const q = randVec();
    const t0 = performance.now();
    store.search(q, 5);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  console.log(
    `${String(n).padEnd(8)} | ${median(times).toFixed(2).padStart(6)} ms | ${times[Math.floor(times.length * 0.95)].toFixed(2).padStart(6)} ms`,
  );
}

const words = "local first retrieval augmented generation keeps documents private while answering questions".split(" ");
let text = "";
while (text.length < 1_000_000) {
  const len = 8 + Math.floor(Math.abs(rand()) * 20);
  text += Array.from({ length: len }, () => words[Math.floor(Math.abs(rand()) * words.length)]).join(" ") + ". ";
  if (Math.abs(rand()) < 0.1) text += "\n\n";
}
const t0 = performance.now();
const chunks = chunkText(text, { size: 800, overlap: 150 });
const dt = performance.now() - t0;
console.log(`\nChunking 1 MB of text → ${chunks.length} chunks in ${dt.toFixed(1)} ms (${(1000 / dt).toFixed(1)} MB/s)`);
