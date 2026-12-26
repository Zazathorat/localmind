// Pure prompt construction for the RAG step. Dependency-free and unit-tested.

export interface ContextPassage {
  /** 1-based citation number shown to the model and the user. */
  n: number;
  docName: string;
  text: string;
  page?: number;
}

export const NOT_FOUND = "I couldn't find that in your documents.";

export const SYSTEM_PROMPT = `You are LocalMind, a helpful assistant that answers questions using ONLY the provided context passages from the user's documents.
Rules:
- Cite every claim with the passage number in square brackets, e.g. [1] or [2][3].
- Only if NONE of the passages are relevant, reply with exactly: "${NOT_FOUND}" — never add it after an answer.
- Be concise: at most a few short paragraphs or a short list. Do not invent facts that are not in the passages.`;

/**
 * Small models sometimes append the "not found" sentence after a perfectly good, cited answer.
 * Drop it when the answer already cites passages.
 */
export function cleanAnswer(answer: string): string {
  const trimmed = answer.trim();
  if (extractCitations(trimmed).length === 0) return trimmed;
  const re = /\s*I (?:could ?n['’]?t|could not|can ?not|can['’]t) find (?:that|this|the)?\s*(?:information|answer)?\s*in (?:your|the) documents\.?\s*/gi;
  const cleaned = trimmed.replace(re, " ").trim();
  return cleaned.length > 0 ? cleaned : trimmed;
}

/** Rough token estimate (~4 chars/token for English) used for budgeting. */
export function estimateTokens(s: string): number {
  return Math.ceil(s.length / 4);
}

/** Keep passages (in rank order) until the token budget is used up. Always keeps at least one. */
export function fitToBudget<T extends { text: string }>(passages: T[], maxTokens: number): T[] {
  const out: T[] = [];
  let used = 0;
  for (const p of passages) {
    const t = estimateTokens(p.text) + 12;
    if (out.length > 0 && used + t > maxTokens) break;
    out.push(p);
    used += t;
  }
  return out;
}

export function formatContext(passages: ContextPassage[]): string {
  return passages
    .map((p) => `[${p.n}] (${p.docName}${p.page ? `, p.${p.page}` : ""})\n${p.text}`)
    .join("\n\n");
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export function buildMessages(
  question: string,
  passages: ContextPassage[],
  history: ChatTurn[] = [],
  historyTurns = 2,
): { role: "system" | "user" | "assistant"; content: string }[] {
  const recent = history.slice(-historyTurns);
  return [
    { role: "system", content: SYSTEM_PROMPT },
    ...recent,
    {
      role: "user",
      content: `Context passages:\n\n${formatContext(passages)}\n\n---\nQuestion: ${question}\nAnswer with citations like [1].`,
    },
  ];
}

/** Extract the set of citation numbers ([1], [2][3], [1, 2]) used in an answer. */
export function extractCitations(answer: string): number[] {
  const found = new Set<number>();
  const re = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(answer)) !== null) {
    for (const part of m[1].split(",")) found.add(Number(part.trim()));
  }
  return [...found].sort((a, b) => a - b);
}

/** Pick the sentences of a passage that overlap most with the query (no-LLM fallback answer). */
export function extractiveAnswer(question: string, passages: ContextPassage[], maxSentences = 3): string {
  const terms = new Set(
    question
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
  const scored: { s: string; n: number; score: number; order: number }[] = [];
  let order = 0;
  for (const p of passages) {
    for (const s of p.text.split(/(?<=[.!?])\s+/)) {
      const words = s.toLowerCase().split(/[^a-z0-9]+/);
      let score = 0;
      for (const w of words) if (terms.has(w)) score++;
      // Earlier (higher-ranked) passages get a small boost.
      scored.push({ s: s.trim(), n: p.n, score: score + 1 / (p.n + 1), order: order++ });
    }
  }
  const best = scored
    .filter((x) => x.s.length > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .sort((a, b) => a.order - b.order);
  if (best.length === 0) return "I couldn't find that in your documents.";
  return best.map((b) => `${b.s} [${b.n}]`).join(" ");
}

const STOP = new Set(
  "the and for are but not you all any can had her was one our out day get has him his how man new now old see two way who boy did its let put say she too use what when where which why with this that from they will would there their about into than then them these those have does".split(
    " ",
  ),
);
