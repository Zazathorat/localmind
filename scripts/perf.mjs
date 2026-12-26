// Optional tooling (not used by the app): npm i -D puppeteer-core jpeg-js gifenc
// CHROME=/path/to/chrome node scripts/perf.mjs https://localmind-tawny.vercel.app out
// Headless Chrome: measure frame pacing of LocalMind's animated UI and grab screenshots.
// usage: node perf.mjs <url> <outDir>
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = process.argv[2] ?? "http://localhost:4517";
const out = process.argv[3] ?? ".";
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lm-prof-"));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new",
  userDataDir: profile,
  args: ["--enable-unsafe-webgpu", "--enable-gpu", "--use-angle=d3d11", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});
const page = await browser.newPage();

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
    return {
      frames: d.length,
      avgFps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1),
      p50ms: +s[Math.floor(s.length * 0.5)].toFixed(1),
      p95ms: +s[Math.floor(s.length * 0.95)].toFixed(1),
      p99ms: +s[Math.floor(s.length * 0.99)].toFixed(1),
      droppedOver25ms: d.filter((x) => x > 25).length,
      longTasks,
    };
  }, ms);

const results = {};
await page.goto(url, { waitUntil: "networkidle0" });
results.webgpu = await page.evaluate(async () => !!(navigator.gpu && (await navigator.gpu.requestAdapter())));
results.heroEntrance = await sample(2500); // headline springs, staggered cards, aurora, pipeline packet
await page.screenshot({ path: path.join(out, "hero.png") });
results.heroIdle = await sample(3000);

// Index sample docs: toasts, confetti, list animations, layout swap to suggestions.
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Try it with sample docs"))?.click());
results.indexingAndConfetti = await sample(4000);
await page.waitForFunction(() => document.body.innerText.includes("What do you want to"), { timeout: 60000 });
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: path.join(out, "suggestions.png") });

// Open "How it works" (panel slide + staggered pipeline).
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "How it works")?.click());
results.panelOpen = await sample(1500);

console.log(JSON.stringify(results, null, 2));
await browser.close();
fs.rmSync(profile, { recursive: true, force: true });
