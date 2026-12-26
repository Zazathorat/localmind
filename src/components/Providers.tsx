"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

/** Global client providers: motion respects prefers-reduced-motion, plus tooltips and toasts. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 380, damping: 30 }}>
      <TooltipProvider delayDuration={250}>
        {children}
        <Toaster position="bottom-right" theme="dark" richColors={false} closeButton={false} offset={{ bottom: 112, right: 24 }} mobileOffset={{ bottom: 104 }} />
      </TooltipProvider>
    </MotionConfig>
  );
}
