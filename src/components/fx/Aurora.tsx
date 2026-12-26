/**
 * Ambient aurora background. Pure CSS: pre-blurred radial gradients animated with
 * transform only (GPU-composited, no per-frame paint), frozen under prefers-reduced-motion.
 */
export function Aurora() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,oklch(0.2_0.04_290)_0%,oklch(0.12_0.015_285)_55%,oklch(0.1_0.01_285)_100%)]" />
      <div
        className="animate-aurora-1 absolute -top-[30%] -left-[20%] h-[80vh] w-[80vw] rounded-full opacity-60 will-change-transform"
        style={{ background: "radial-gradient(closest-side, oklch(0.55 0.24 293 / 0.55), transparent)" }}
      />
      <div
        className="animate-aurora-2 absolute top-[10%] -right-[25%] h-[75vh] w-[70vw] rounded-full opacity-50 will-change-transform"
        style={{ background: "radial-gradient(closest-side, oklch(0.7 0.16 170 / 0.35), transparent)" }}
      />
      <div
        className="animate-aurora-3 absolute -bottom-[35%] left-[15%] h-[70vh] w-[60vw] rounded-full opacity-40 will-change-transform"
        style={{ background: "radial-gradient(closest-side, oklch(0.6 0.2 330 / 0.3), transparent)" }}
      />
      {/* fine grid + grain for texture */}
      <div className="absolute inset-0 bg-[linear-gradient(oklch(1_0_0/0.025)_1px,transparent_1px),linear-gradient(90deg,oklch(1_0_0/0.025)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      <div className="noise absolute inset-0 opacity-[0.035] mix-blend-overlay" />
    </div>
  );
}
