"use client";

/** Small confetti burst for milestones (model ready, first document indexed). Skipped for reduced motion. */
export async function celebrate(origin?: { x: number; y: number }) {
  if (typeof window === "undefined") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const confetti = (await import("canvas-confetti")).default;
  const colors = ["#a78bfa", "#8b5cf6", "#6ee7b7", "#34d399", "#f0abfc", "#ffffff"];
  const o = origin ?? { x: 0.5, y: 0.25 };
  confetti({ particleCount: 70, spread: 75, startVelocity: 38, gravity: 0.9, scalar: 0.85, ticks: 180, origin: o, colors, disableForReducedMotion: true });
  setTimeout(
    () => confetti({ particleCount: 40, spread: 110, startVelocity: 26, scalar: 0.7, ticks: 160, origin: o, colors, disableForReducedMotion: true }),
    140,
  );
}

/** Confetti origin (0..1 viewport coords) centred on an element. */
export function originOf(el: Element | null | undefined) {
  if (!el || typeof window === "undefined") return undefined;
  const r = el.getBoundingClientRect();
  return { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight };
}
