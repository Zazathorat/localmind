// Pure prompt construction for the RAG step. Dependency-free and unit-tested.

export interface ContextPassage {
  /** 1-based citation number shown to the model and the user. */
  n: number;
  docName: string;
  text: string;
  page?: number;
}

export const NOT_FOUND = "I couldn't find that in your documents.";

export const SYSTEM_PROMPT = `You are LocalMind, a helpful assistant. Answer the user's question using the numbered context passages from their documents.
- Use only facts from the passages and cite them with their number in square brackets, like [1] or [2][3].
- If the passages do not answer the question, say: "${NOT_FOUND}"
- Keep it short: a few sentences or a brief list. Do not copy the passages or add facts that are not in them.`;

const REFUSAL =
  /(?:^|(?<=[.!?\]]))\s*[^.!?\n]*\b(?:(?:could ?n['’]?t|could not|can ?not|can['’]t|unable to|did ?n['’]?t|do ?n['’]?t)\s+(?:find|locate|know|see)|(?:does|do|did) ?(?:n['’]?t|not) (?:provide|mention|contain|state|include|specify|give|answer)|(?:is|are|was) ?(?:n['’]?t|not) (?:mentioned|provided|specified|stated))\b[^.!?\n]*[.!?]?\s*$/i;

/**
 * Small models sometimes append a "not found" sentence after a perfectly good, cited answer.
 * Drop trailing refusal sentences when the rest of the answer already cites passages.
 */
export function cleanAnswer(answer: string): string {
  let text = answer.trim();
  // Small models like to lead a paragraph with its citations ("[1][2]\nAnswer…"): move them to the paragraph's end.
  text = text
    .split(/\n\s*\n/)
    .map((par) => {
      const lead = /^((?:\s*\[\d+(?:\s*,\s*\d+)*\])+)\s*/.exec(par);
      if (!lead || par.length <= lead[0].length) return par;
      const body = par.slice(lead[0].length);
      const already = new Set(extractCitations(body));
      const cites = extractCitations(lead[1])
        .filter((n) => !already.has(n))
        .map((n) => `[${n}]`)
        .join("");
      return cites ? `${body.trimEnd()} ${cites}` : body;
    })
    .join("\n\n");
  // Drop meta-commentary about the passages ("There is no mention of X in passage 2.") wherever it appears.
  const META_NEG = /\b(?:no mention|not (?:mention(?:ed)?|provide[ds]?|contain(?:ed)?|include[ds]?|say|state[ds]?|specif(?:y|ied))|does ?n['’]?t|do ?n['’]?t|did ?n['’]?t)\b/i;
  const stripped = text
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?](?:\s*\[\d+(?:\s*,\s*\d+)*\])*)\s+(?=[^\s[])/)
        .filter((s) => !(/\bpassages?\b/i.test(s) && META_NEG.test(s)))
        .join(" "),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (stripped && extractCitations(stripped).length > 0) text = stripped;
  // Collapse repeated identical citations: "[1][1]" / "[1] [1]" -> "[1]".
  text = text.replace(/(\[\d+\])(?:\s*\1)+/g, "$1");
  for (let i = 0; i < 3; i++) {
    const m = REFUSAL.exec(text);
    if (!m) break;
    if (extractCitations(m[0]).length > 0) break; // a cited "does not include X [2]" is real content
    const rest = text.slice(0, m.index).trim();
    // Keep the refusal when it IS the answer (nothing substantive before it).
    if (extractCitations(rest).length === 0 && rest.replace(/[^\p{L}\p{N}]/gu, "").length < 40) break;
    text = rest;
  }
  return text;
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
    .map((p) => `<passage id="${p.n}" source="${p.docName}${p.page ? `, p.${p.page}` : ""}">\n${p.text}\n</passage>`)
    .join("\n");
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
      content: `${formatContext(passages)}\n\nQuestion: ${question}\nAnswer briefly, citing passage ids like [1]:`,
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
    for (const s of p.text.split(/(?<=[.!?])\s+|\n\s*\n/)) {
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
