import { test } from "node:test";
import assert from "node:assert/strict";
import { VectorStore, cosine, normalize, topK, pca2 } from "../src/lib/vector.ts";
import { buildMessages, cleanAnswer, extractCitations, extractiveAnswer, fitToBudget } from "../src/lib/prompt.ts";

test("cosine similarity basics", () => {
  assert.equal(cosine([1, 0], [1, 0]), 1);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  assert.ok(Math.abs(cosine([1, 1], [-1, -1]) + 1) < 1e-9);
  assert.equal(cosine([0, 0], [1, 1]), 0);
  const n = normalize([3, 4]);
  assert.ok(Math.abs(n[0] - 0.6) < 1e-6 && Math.abs(n[1] - 0.8) < 1e-6);
});

test("topK returns the k best in descending order", () => {
  const r = topK([0.1, 0.9, 0.3, 0.7, 0.5], 3);
  assert.deepEqual(r.map(([i]) => i), [1, 3, 4]);
  assert.deepEqual(topK([0.1, 0.2], 5).length, 2);
  assert.deepEqual(topK([0.1, 0.9, 0.3], 3, 0.25).map(([i]) => i), [1, 2]);
});

test("store retrieves the nearest neighbour", () => {
  const store = new VectorStore<string>(3);
  store.add([1, 0, 0], "x");
  store.add([0, 1, 0], "y");
  store.add([0, 0, 1], "z");
  store.add([0.9, 0.1, 0], "x-ish");
  const hits = store.search([1, 0.05, 0], 2);
  assert.deepEqual(hits.map((h) => h.item), ["x", "x-ish"]);
  assert.ok(hits[0].score > hits[1].score);
});

test("store grows past its initial capacity and supports removal", () => {
  const store = new VectorStore<{ doc: string; i: number }>(4, 2);
  for (let i = 0; i < 50; i++) store.add([i, 1, 0, 0], { doc: i % 2 ? "a" : "b", i });
  assert.equal(store.size, 50);
  assert.equal(store.removeWhere((it) => it.doc === "a"), 25);
  assert.equal(store.size, 25);
  for (const h of store.search([1, 0, 0, 0], 25)) assert.equal(h.item.doc, "b");
  // vectors stayed aligned with items after compaction
  const hits = store.search([0, 1, 0, 0], 1);
  assert.equal(hits[0].item.i, 0);
});

test("dimension mismatch is rejected", () => {
  const store = new VectorStore<number>(3);
  assert.throws(() => store.add([1, 2], 1));
});

test("semantic-ish retrieval over bag-of-words vectors ranks the right document first", () => {
  const vocab = ["vacation", "days", "pto", "salary", "payroll", "laptop", "security", "password"];
  const embed = (s: string) => vocab.map((w) => (s.toLowerCase().includes(w) ? 1 : 0) + 0.01);
  const docs = [
    "Employees get 25 vacation days of PTO per year.",
    "Payroll runs monthly; salary is paid on the last business day.",
    "Your laptop must use full-disk encryption and a strong password for security.",
  ];
  const store = new VectorStore<number>(vocab.length);
  docs.forEach((d, i) => store.add(embed(d), i));
  assert.equal(store.search(embed("how many vacation days do I get?"), 1)[0].item, 0);
  assert.equal(store.search(embed("when is salary paid"), 1)[0].item, 1);
  assert.equal(store.search(embed("password rules for my laptop"), 1)[0].item, 2);
});

test("pca2 projects to two finite coordinates", () => {
  const pts = pca2([
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 1, 0],
  ]);
  assert.equal(pts.length, 4);
  for (const [x, y] of pts) assert.ok(Number.isFinite(x) && Number.isFinite(y));
  assert.deepEqual(pca2([]), []);
});

test("prompt includes numbered passages and the question", () => {
  const msgs = buildMessages("What is PTO?", [
    { n: 1, docName: "handbook.md", text: "PTO is paid time off." },
    { n: 2, docName: "faq.pdf", text: "Ask HR.", page: 3 },
  ]);
  assert.equal(msgs[0].role, "system");
  const last = msgs.at(-1)!.content;
  assert.match(last, /<passage id="1" source="handbook\.md">\nPTO is paid time off\.\n<\/passage>/);
  assert.match(last, /<passage id="2" source="faq\.pdf, p\.3">/);
  assert.match(last, /Question: What is PTO\?/);
});

test("history is truncated to the most recent turns", () => {
  const history = Array.from({ length: 10 }, (_, i) => ({ role: "user" as const, content: `q${i}` }));
  const msgs = buildMessages("now", [], history, 2);
  assert.deepEqual(msgs.slice(1, -1).map((m) => m.content), ["q8", "q9"]);
});

test("citations are extracted from answers", () => {
  assert.deepEqual(extractCitations("A [1]. B [2][3]. C [1, 4]. D [x]."), [1, 2, 3, 4]);
  assert.deepEqual(extractCitations("no refs"), []);
});

test("budget keeps ranked passages until full but always at least one", () => {
  const p = [{ text: "a".repeat(400) }, { text: "b".repeat(400) }, { text: "c".repeat(400) }];
  assert.equal(fitToBudget(p, 250).length, 2);
  assert.equal(fitToBudget(p, 1).length, 1);
});

test("cleanAnswer strips a trailing not-found sentence from cited answers only", () => {
  assert.equal(
    cleanAnswer("You get 24 days [1].\n\nI couldn't find that information in your documents."),
    "You get 24 days [1].",
  );
  assert.equal(cleanAnswer("You get 24 days [1]. I don't know anything else about this."), "You get 24 days [1].");
  assert.equal(cleanAnswer("I couldn't find that in your documents."), "I couldn't find that in your documents.");
  assert.equal(cleanAnswer("Payroll runs on the 25th [2]."), "Payroll runs on the 25th [2].");
  assert.equal(cleanAnswer("[1][2]\nYou get 24 days.\n\nMore text."), "You get 24 days. [1][2]\n\nMore text.");
  assert.equal(cleanAnswer("[1] Per passage [1], 30 days [1]."), "Per passage [1], 30 days [1].");
  assert.equal(cleanAnswer("Fast buffers [1].\n\n[2] Quantisation helps too."), "Fast buffers [1].\n\nQuantisation helps too. [2]");
  assert.equal(cleanAnswer("It is 30 days [2] [2][3]."), "It is 30 days [2][3].");
  assert.equal(
    cleanAnswer("- Faster buffers [1]\n- Shared memory [3]\n\nNote: The passage does not provide a direct answer to the question."),
    "- Faster buffers [1]\n- Shared memory [3]",
  );
  assert.equal(
    cleanAnswer("New employees get 24 days [1]. There is no mention of vacation days in passage 2. [1] After six years it is 30 days [1]."),
    "New employees get 24 days [1]. After six years it is 30 days [1].",
  );
  assert.equal(cleanAnswer("Passage 3 does not mention remote work."), "Passage 3 does not mention remote work.");
  assert.equal(
    cleanAnswer("WebGPU is faster because compute shaders read storage buffers directly and use shared memory.\n\nNote: I couldn't find that in your documents."),
    "WebGPU is faster because compute shaders read storage buffers directly and use shared memory.",
  );
  assert.equal(cleanAnswer("Sorry. I couldn't find that in your documents."), "Sorry. I couldn't find that in your documents.");
  assert.equal(
    cleanAnswer("You get 24 days [1]. The allowance does not include public holidays [1]."),
    "You get 24 days [1]. The allowance does not include public holidays [1].",
  );
});

test("extractive fallback picks overlapping sentences with citations", () => {
  const ans = extractiveAnswer("How many vacation days?", [
    { n: 1, docName: "h", text: "The office is in Lisbon. Employees receive 25 vacation days." },
    { n: 2, docName: "h", text: "Lunch is at noon." },
  ], 1);
  assert.equal(ans, "Employees receive 25 vacation days. [1]");
});
