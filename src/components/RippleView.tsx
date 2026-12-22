"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check, FastForward, GitBranch, X } from "lucide-react";
import type { RippleTrace } from "@/lib/types";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

interface RippleViewProps {
  traces: RippleTrace[];
  onClose?: () => void;
}

/**
 * Animated Ripple View (< 3 seconds total, with Skip button).
 * Shows: 1) affected class, 2) candidates & rejections with real reasons, 3) chosen fix.
 */
export function RippleView({ traces, onClose }: RippleViewProps) {
  const [stage, setStage] = useState<1 | 2 | 3>(1);

  useEffect(() => {
    const t1 = setTimeout(() => setStage(2), 650);
    const t2 = setTimeout(() => setStage(3), 1850);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (traces.length === 0) return null;

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 dark:border-indigo-900 dark:bg-indigo-950/30 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span className="text-xs font-semibold uppercase tracking-wide text-indigo-800 dark:text-indigo-300">
            Decision Trace
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {stage < 3 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setStage(3)}
              className="h-7 px-2 text-xs text-indigo-700 dark:text-indigo-300"
            >
              <FastForward className="h-3.5 w-3.5" />
              Skip
            </Button>
          )}
          {onClose && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="h-7 px-2 text-xs"
            >
              Hide
            </Button>
          )}
        </div>
      </div>

      {/* 3-step progress pills */}
      <div className="grid grid-cols-3 gap-1.5 text-[11px] font-medium">
        <div
          className={`rounded-md px-2 py-1 text-center ${
            stage >= 1
              ? "bg-indigo-600 text-white"
              : "bg-white/70 text-slate-500 dark:bg-slate-900"
          }`}
        >
          1. Affected
        </div>
        <div
          className={`rounded-md px-2 py-1 text-center transition-colors ${
            stage >= 2
              ? "bg-indigo-600 text-white"
              : "bg-white/70 text-slate-500 dark:bg-slate-900 dark:text-slate-400"
          }`}
        >
          2. Candidates
        </div>
        <div
          className={`rounded-md px-2 py-1 text-center transition-colors ${
            stage >= 3
              ? "bg-indigo-600 text-white"
              : "bg-white/70 text-slate-500 dark:bg-slate-900 dark:text-slate-400"
          }`}
        >
          3. Outcome
        </div>
      </div>

      <div className="space-y-3">
        {traces.map((trace) => (
          <motion.div
            key={trace.entryId}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-900"
          >
            {/* Step 1: Affected class */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {trace.classLabel}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Was: {trace.originalSlot}
                </p>
              </div>
              {stage >= 3 && (
                <Badge
                  variant={
                    trace.outcome === "fixed"
                      ? "fixed"
                      : trace.outcome === "proposed_move"
                      ? "warning"
                      : "unresolved"
                  }
                >
                  {trace.outcome === "fixed"
                    ? "Fixed"
                    : trace.outcome === "proposed_move"
                    ? "Needs approval"
                    : "Unresolved"}
                </Badge>
              )}
            </div>

            {/* Step 2: Candidates & rejections */}
            {stage >= 2 && trace.evaluations.length > 0 && (
              <motion.ul
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
                className="space-y-1 border-t border-slate-100 dark:border-slate-800 pt-2"
              >
                {trace.evaluations.map((ev, idx) => (
                  <li
                    key={`${ev.kind}-${ev.label}-${idx}`}
                    className="flex items-start gap-1.5 text-[11px] leading-snug"
                  >
                    {ev.accepted ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <X className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <span
                      className={
                        ev.accepted
                          ? "font-medium text-emerald-800 dark:text-emerald-300"
                          : "text-slate-600 dark:text-slate-400"
                      }
                    >
                      <span className="font-medium">{ev.label}:</span>{" "}
                      {ev.reason}
                    </span>
                  </li>
                ))}
              </motion.ul>
            )}

            {/* Step 3: Chosen fix */}
            {stage >= 3 && (
              <motion.div
                initial={{ opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="rounded-md bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                {trace.chosenSummary}
              </motion.div>
            )}
          </motion.div>
        ))}
      </div>
    </div>
  );
}
