// Pure, dependency-free vector math + brute-force store. Runs in the browser and under `node --test`.

export type Vec = ArrayLike<number>;

export function dot(a: Vec, b: Vec): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

export function norm(a: Vec): number {
  return Math.sqrt(dot(a, a));
}

export function cosine(a: Vec, b: Vec): number {
  const d = norm(a) * norm(b);
  return d === 0 ? 0 : dot(a, b) / d;
}

export function normalize(a: Vec): Float32Array {
  const n = norm(a) || 1;
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] / n;
  return out;
}

export interface Hit<T> {
  item: T;
  score: number;
}

/**
 * Brute-force cosine search over unit-normalised vectors stored in one flat
 * Float32Array (cache-friendly; ~10k x 384 vectors is a few ms in JS).
 */
export class VectorStore<T> {
  readonly dim: number;
  private data: Float32Array;
  private items: T[] = [];

  constructor(dim: number, capacity = 256) {
    this.dim = dim;
    this.data = new Float32Array(dim * capacity);
  }

  get size(): number {
    return this.items.length;
  }

  all(): T[] {
    return this.items.slice();
  }

  vector(i: number): Float32Array {
    return this.data.subarray(i * this.dim, (i + 1) * this.dim);
  }

  add(vec: Vec, item: T): void {
    if (vec.length !== this.dim) throw new Error(`Expected dim ${this.dim}, got ${vec.length}`);
    const i = this.items.length;
    if ((i + 1) * this.dim > this.data.length) {
      const grown = new Float32Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
    }
    this.data.set(normalize(vec), i * this.dim);
    this.items.push(item);
  }

  /** Remove every item for which `pred` is true. */
  removeWhere(pred: (item: T) => boolean): number {
    let w = 0;
    let removed = 0;
    for (let r = 0; r < this.items.length; r++) {
      if (pred(this.items[r])) {
        removed++;
        continue;
      }
      if (w !== r) {
        this.items[w] = this.items[r];
        this.data.copyWithin(w * this.dim, r * this.dim, (r + 1) * this.dim);
      }
      w++;
    }
    this.items.length = w;
    return removed;
  }

  clear(): void {
    this.items = [];
  }

  /** Score every stored vector against `query`. */
  scores(query: Vec): Float32Array {
    const q = normalize(query);
    const n = this.items.length;
    const out = new Float32Array(n);
    const d = this.dim;
    const data = this.data;
    for (let i = 0; i < n; i++) {
      let s = 0;
      const o = i * d;
      for (let j = 0; j < d; j++) s += data[o + j] * q[j];
      out[i] = s;
    }
    return out;
  }

  /** Top-k items by cosine similarity, highest first, filtered by `minScore`. */
  search(query: Vec, k = 5, minScore = -Infinity): Hit<T>[] {
    const s = this.scores(query);
    return topK(s, k, minScore).map(([i, score]) => ({ item: this.items[i], score }));
  }
}

/** Indices + scores of the k largest values (partial selection, O(n·k)). */
export function topK(scores: ArrayLike<number>, k: number, minScore = -Infinity): [number, number][] {
  const best: [number, number][] = [];
  for (let i = 0; i < scores.length; i++) {
    const s = scores[i];
    if (s < minScore) continue;
    if (best.length < k) {
      best.push([i, s]);
      best.sort((a, b) => b[1] - a[1]);
    } else if (s > best[best.length - 1][1]) {
      best[best.length - 1] = [i, s];
      best.sort((a, b) => b[1] - a[1]);
    }
  }
  return best;
}

/**
 * Project vectors to 2D with PCA (power iteration on the implicit covariance).
 * Used by the "How it works" embedding map.
 */
export function pca2(vectors: Vec[], iters = 30): [number, number][] {
  const n = vectors.length;
  if (n === 0) return [];
  const d = vectors[0].length;
  const mean = new Float64Array(d);
  for (const v of vectors) for (let j = 0; j < d; j++) mean[j] += v[j] / n;
  const X = vectors.map((v) => {
    const c = new Float64Array(d);
    for (let j = 0; j < d; j++) c[j] = v[j] - mean[j];
    return c;
  });

  const comps: Float64Array[] = [];
  let seed = 42;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;

  for (let c = 0; c < 2; c++) {
    let w = new Float64Array(d).map(() => rand());
    for (let it = 0; it < iters; it++) {
      const next = new Float64Array(d);
      for (const x of X) {
        const p = dot(x, w);
        for (let j = 0; j < d; j++) next[j] += p * x[j];
      }
      for (const prev of comps) {
        const p = dot(next, prev);
        for (let j = 0; j < d; j++) next[j] -= p * prev[j];
      }
      const nn = norm(next) || 1;
      for (let j = 0; j < d; j++) next[j] /= nn;
      w = next;
    }
    comps.push(w);
  }
  return X.map((x) => [dot(x, comps[0]), dot(x, comps[1])]);
}
