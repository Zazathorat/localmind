"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import { forwardRef } from "react";
import { Button } from "@/components/ui/button";

/** Shared spring presets so every interaction feels like the same physical system. */
export const spring = {
  snappy: { type: "spring", stiffness: 520, damping: 30, mass: 0.7 },
  bouncy: { type: "spring", stiffness: 380, damping: 18, mass: 0.8 },
  soft: { type: "spring", stiffness: 180, damping: 24 },
} as const;

/** shadcn Button with hover lift and press squish. */
export const MotionButton = motion.create(Button);

export const pressable = {
  whileHover: { y: -1.5, scale: 1.025 },
  whileTap: { scale: 0.95, y: 0 },
  transition: spring.snappy,
} as const;

/** Card that lifts on hover and reveals as part of a staggered list. */
export const Lift = forwardRef<HTMLDivElement, HTMLMotionProps<"div">>(function Lift(props, ref) {
  return <motion.div ref={ref} whileHover={{ y: -3, scale: 1.015 }} whileTap={{ scale: 0.985 }} transition={spring.snappy} {...props} />;
});

export const stagger = (step = 0.06, delay = 0) => ({
  hidden: {},
  show: { transition: { staggerChildren: step, delayChildren: delay } },
});

export const rise = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1, transition: spring.soft },
};

export const pop = {
  hidden: { opacity: 0, scale: 0.4 },
  show: { opacity: 1, scale: 1, transition: spring.bouncy },
};
