// Optional tooling (not used by the app): npm i -D puppeteer-core jpeg-js gifenc
// CHROME=/path/to/chrome node scripts/capture.mjs https://localmind-tawny.vercel.app out
// Drive LocalMind end-to-end in headless Chrome (real WebGPU): README screenshots, demo GIF, frame pacing.
// usage: node capture.mjs <url> <outDir>
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";
import jpeg from "jpeg-js";
import gifenc from "gifenc";
const { GIFEncoder, quantize, applyPalette } = gifenc;

const url = process.argv[2] ?? "http://localhost:4517";
const out = process.argv[3] ?? "out";
fs.mkdirSync(out, { recursive: true });
const profile = path.resolve("prof"); // persistent: model weights stay cached between runs
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new",
  userDataDir: profile,
  protocolTimeout: 600000,
  args: ["--enable-unsafe-webgpu", "--enable-gpu", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on("console", (m) => m.text().includes("[LocalMind]") && log("console:", m.text()));
const cdp = await page.createCDPSession();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (name) => page.screenshot({ path: path.join(out, name) });
const clickText = (t) =>
  page.evaluate((t) => {
    const el = [...document.querySelectorAll("button,[role=button]")].find((b) => b.textContent?.includes(t) || b.getAttribute("aria-label") === t);
    el?.click();
    return !!el;
  }, t);
const sample = (ms) =>
  page.evaluate(async (ms) => {
    const longTasks = [];
    const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => longTasks.push(Math.round(e.duration))));
    try { po.observe({ type: "longtask" }); } catch {}
    const d = [];
    let last = performance.now();
    await new Promise((res) => {
      const end = last + ms;
      const f = (t) => { d.push(t - last); last = t; if (t < end) requestAnimationFrame(f); else res(); };
      requestAnimationFrame(f);
    });
    po.disconnect();
    d.shift();
    const s = [...d].sort((a, b) => a - b);
    return { frames: d.length, p50ms: +s[Math.floor(s.length * 0.5)].toFixed(1), p95ms: +s[Math.floor(s.length * 0.95)].toFixed(1), over25ms: d.filter((x) => x > 25).length, longTasks };
  }, ms);

// ---- GIF recording via CDP screencast ----
let frames = [];
let recording = false;
cdp.on("Page.screencastFrame", async (f) => {
  if (recording) frames.push({ data: f.data, t: f.metadata.timestamp });
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});
const rec = async (on) => {
  if (on && !recording) {
    recording = true;
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: 720, maxHeight: 450, everyNthFrame: 1 });
  } else if (!on && recording) {
    recording = false;
    await cdp.send("Page.stopScreencast");
  }
};

const perf = {};
log("open + reset local data");
await page.goto(url, { waitUntil: "networkidle0" });
await page.evaluate(() => Promise.all(["localmind-docs", "localmind-chunks", "localmind-chat"].map((n) => new Promise((r) => { const q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = r; }))));
await page.evaluate(() => localStorage.clear());
await page.goto(url, { waitUntil: "domcontentloaded" });

await rec(true);
await sleep(3200);
await shot("01-hero.png");
log("samples");
await clickText("Try it with sample docs");
await page.waitForFunction(() => document.body.innerText.includes("documents indexed on this device"), { timeout: 120000 });
await sleep(2500);
await shot("02-suggestions.png");
await rec(false);

log("load model");
await clickText("Load model");
await page
  .waitForFunction(() => parseInt(document.querySelector(".font-mono.text-lg")?.textContent ?? "0", 10) >= 35, { timeout: 180000, polling: 200 })
  .catch(() => log("orb never reached 35% (cached?)"));
await shot("03-model-loading.png");
await page.waitForFunction(() => document.body.innerText.includes("model ready"), { timeout: 600000, polling: 1000 });
log("model ready");
await sleep(2500);

log("ask");
await rec(true);
await clickText("How many vacation days do new employees get?");
const streamPerf = sample(3000);
await sleep(1800);
await shot("04-streaming.png");
perf.streaming = await streamPerf;
await page.waitForFunction(() => document.body.innerText.includes("tok/s") && !document.querySelector('[aria-label="Stop generating"]'), { timeout: 120000, polling: 250 });
await sleep(1500);
await shot("05-answer.png");

// citation pops open inline
await page.evaluate(() => {
  const chip = [...document.querySelectorAll("main button")].find((b) => /^\d+$/.test(b.textContent?.trim() ?? "") && b.title?.includes("similarity"));
  chip?.click();
});
perf.citationExpand = await sample(1200);
await shot("06-citation.png");
await sleep(600);
await rec(false);

// second question for a richer transcript
await clickText("Collapse source");
await page.type("textarea", "Why is WebGPU faster than WebGL for ML inference?");
await page.keyboard.press("Enter");
await sleep(2000);
await page.waitForFunction(() => document.querySelectorAll("main .font-mono").length > 0 && !document.querySelector('[aria-label="Stop generating"]'), { timeout: 120000, polling: 250 });
await sleep(1500);

// How it works panel
await rec(true);
await clickText("How it works");
perf.panelOpen = await sample(1500);
await sleep(500);
await shot("07-how-it-works.png");
await page.evaluate(() => {
  const sc = document.querySelector("aside:last-of-type .overflow-y-auto");
  sc?.scrollTo({ top: sc.scrollHeight, behavior: "smooth" });
});
await sleep(1800);
await shot("08-embedding-map.png");
await rec(false);

// source viewer
await page.evaluate(() => {
  const sc = document.querySelector("aside:last-of-type .overflow-y-auto");
  sc?.scrollTo({ top: 0 });
});
await page.evaluate(() => [...document.querySelectorAll("aside button")].find((b) => b.textContent?.includes("[1]"))?.click());
await sleep(1600);
await shot("09-source.png");

// text stats from the UI
perf.answers = await page.evaluate(() =>
  [...document.querySelectorAll("main button[title='Open “How it works”']")].map((b) => b.textContent?.replace(/\s+/g, " ").trim()),
);

// mobile
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.reload({ waitUntil: "networkidle0" });
await sleep(2500);
await shot("10-mobile-chat.png");
await page.evaluate(() => Promise.all(["localmind-chat"].map((n) => new Promise((r) => { const q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = r; }))));

// reduced motion: aurora should be frozen
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
await page.reload({ waitUntil: "networkidle0" });
await sleep(1500);
perf.reducedMotion = await page.evaluate(async () => {
  const el = document.querySelector(".animate-aurora-1");
  const a = el && getComputedStyle(el).transform;
  await new Promise((r) => setTimeout(r, 1500));
  const b = el && getComputedStyle(el).transform;
  return { auroraFrozen: a === b, animationDuration: el && getComputedStyle(el).animationDuration };
});

console.log(JSON.stringify(perf, null, 2));

// ---- encode GIF: resample to 10 fps, one shared palette (smaller + no colour flicker) ----
const FPS = 10;
const picked = [];
let nextT = -Infinity;
let segStart = null;
for (const f of frames) {
  if (f.t >= nextT || f.t < nextT - 5) {
    picked.push(f);
    nextT = f.t + 1 / FPS;
  }
}
log(`encoding ${picked.length} of ${frames.length} frames`);
const decoded = picked.map((f) => jpeg.decode(Buffer.from(f.data, "base64"), { useTArray: true, formatAsRGBA: true }));
const sampleFrames = decoded.filter((_, i) => i % Math.max(1, Math.floor(decoded.length / 12)) === 0);
const joined = new Uint8Array(sampleFrames.reduce((n, d) => n + d.data.length, 0));
let off = 0;
for (const d of sampleFrames) { joined.set(d.data, off); off += d.data.length; }
// 255 real colours + 1 transparent slot used for "unchanged since last frame" pixels.
const palette = quantize(joined, 255, { format: "rgb565" });
while (palette.length < 255) palette.push([0, 0, 0]);
palette.push([0, 0, 0]);
const T = 255;
const gif = GIFEncoder();
let canvas = null;
decoded.forEach((img) => {
  const idx = applyPalette(img.data, palette.slice(0, 255), "rgb565");
  if (!canvas || canvas.length !== idx.length) {
    canvas = idx.slice();
    gif.writeFrame(idx, img.width, img.height, { palette, delay: 1000 / FPS, repeat: 0 });
    return;
  }
  const out = new Uint8Array(idx.length);
  for (let p = 0; p < idx.length; p++) {
    if (idx[p] === canvas[p]) out[p] = T;
    else { out[p] = idx[p]; canvas[p] = idx[p]; }
  }
  gif.writeFrame(out, img.width, img.height, { delay: 1000 / FPS, transparent: true, transparentIndex: T, dispose: 1 });
});
void segStart;
gif.finish();
fs.writeFileSync(path.join(out, "demo.gif"), gif.bytes());
log("done");
await browser.close();
