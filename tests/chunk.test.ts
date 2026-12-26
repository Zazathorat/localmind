import { test } from "node:test";
import assert from "node:assert/strict";
import { chunkText, findBreak, pageAt } from "../src/lib/chunk.ts";

const para = (n: number) =>
  Array.from({ length: n }, (_, i) => `Sentence number ${i} talks about topic ${i % 7}.`).join(" ");

test("short text becomes a single chunk", () => {
  const chunks = chunkText("Hello world. This is short.", { size: 800 });
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].text, "Hello world. This is short.");
  assert.equal(chunks[0].start, 0);
});

test("empty and whitespace-only text yields no chunks", () => {
  assert.deepEqual(chunkText(""), []);
  assert.deepEqual(chunkText("   \n\n  "), []);
});

test("offsets map exactly back into the source text", () => {
  const text = para(200);
  const chunks = chunkText(text, { size: 400, overlap: 80 });
  assert.ok(chunks.length > 5);
  for (const c of chunks) {
    assert.equal(text.slice(c.start, c.end), c.text);
  }
});

test("chunks respect the size limit", () => {
  const chunks = chunkText(para(300), { size: 500, overlap: 100 });
  for (const c of chunks) assert.ok(c.text.length <= 500, `chunk too long: ${c.text.length}`);
});

test("chunks cover the whole document with overlap", () => {
  const text = para(150);
  const chunks = chunkText(text, { size: 300, overlap: 60 });
  assert.equal(chunks[0].start, 0);
  assert.equal(chunks.at(-1)!.end, text.length);
  for (let i = 1; i < chunks.length; i++) {
    // Each chunk starts before the previous one ended (overlap) and makes progress.
    assert.ok(chunks[i].start < chunks[i - 1].end, "expected overlap");
    assert.ok(chunks[i].start > chunks[i - 1].start, "expected progress");
  }
});

test("prefers sentence boundaries over mid-word cuts", () => {
  const chunks = chunkText(para(100), { size: 300, overlap: 0 });
  for (const c of chunks.slice(0, -1)) assert.match(c.text, /[.!?]$/);
});

test("prefers paragraph breaks when available", () => {
  const text = "A".repeat(10) + " intro words here.\n\n" + "B ".repeat(200);
  const i = findBreak(text, 5, 60);
  assert.equal(text.slice(i, i + 2), "\n\n");
});

test("never splits words when there is no punctuation", () => {
  const text = Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ");
  const chunks = chunkText(text, { size: 200, overlap: 40 });
  for (const c of chunks) {
    assert.match(c.text, /^word\d+/);
    assert.match(c.text, /word\d+$/);
  }
});

test("hard-cuts a single giant token instead of looping forever", () => {
  const text = "x".repeat(2000);
  const chunks = chunkText(text, { size: 500, overlap: 100 });
  assert.ok(chunks.length >= 4);
  assert.equal(chunks.at(-1)!.end, 2000);
});

test("assigns PDF page numbers from page start offsets", () => {
  const pages = ["Page one text. ".repeat(40), "Page two text. ".repeat(40), "Page three. ".repeat(40)];
  const pageStarts: number[] = [];
  let text = "";
  for (const p of pages) {
    pageStarts.push(text.length);
    text += p + "\n\n";
  }
  const chunks = chunkText(text, { size: 300, overlap: 50, pageStarts });
  assert.equal(chunks[0].page, 1);
  assert.equal(chunks.at(-1)!.page, 3);
  assert.equal(pageAt(pageStarts[1], pageStarts), 2);
  assert.equal(pageAt(pageStarts[1] - 1, pageStarts), 1);
});
