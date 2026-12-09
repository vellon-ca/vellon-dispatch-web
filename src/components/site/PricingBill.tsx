"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ease } from "@/components/Reveal";

/* The pricing hero's "bill": each line a dispatch system usually charges is
   struck through in turn, then the total lands on $0. Amounts are never shown
   (the pricing page states the model only).

   Reduced motion collapses every transition to zero; the tree stays the same
   on server and client (see Reveal.tsx). */
const LINES = ["Monthly subscription", "Setup fee", "Per vehicle", "Per dispatcher seat", "Share of your fares"];

const STEP = 0.32;
const START = 0.5;

export function PricingBill() {
  const still = useReducedMotion();
  const t = (delay: number, duration = 0.5) => (still ? { duration: 0 } : { duration, delay, ease });
  const totalAt = START + LINES.length * STEP + 0.2;

  return (
    <motion.div
      className="rounded-3xl bg-surface p-7 md:p-9"
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-70px" }}
      transition={t(0.1, 0.85)}
    >
      <p className="text-sm font-semibold text-fg-2">Your monthly bill from Vellon</p>
      <ul className="mt-6 divide-y divide-[var(--rule)]">
        {LINES.map((label, i) => (
          <li key={label} className="flex items-center justify-between gap-4 py-3.5">
            <span className="relative text-fg-2">
              {label}
              <motion.span
                aria-hidden="true"
                className="absolute left-0 right-0 top-1/2 h-[2px] origin-left rounded-full bg-[var(--accent)]"
                initial={{ scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true }}
                transition={t(START + i * STEP, 0.45)}
              />
            </span>
            <motion.span
              className="font-semibold tabular-nums"
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={t(START + i * STEP + 0.3, 0.3)}
            >
              $0
            </motion.span>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex items-end justify-between gap-4 border-t-2 border-[var(--fg)] pt-5">
        <span className="font-semibold">Total</span>
        <motion.span
          className="font-display text-[clamp(2.75rem,6vw,4rem)] font-bold leading-none text-[var(--accent)] tabular-nums"
          initial={{ opacity: 0, scale: 0.85 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
          transition={t(totalAt, 0.6)}
        >
          $0
        </motion.span>
      </div>
    </motion.div>
  );
}
