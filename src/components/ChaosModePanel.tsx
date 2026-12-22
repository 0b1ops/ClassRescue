"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, Info, MinusCircle } from "lucide-react";
import { PERIODS, formatPeriod } from "@/lib/data";
import { buildChaosMatrix, type ChaosCellResult, type ChaosOutcome } from "@/lib/chaos";
import type { DisruptionBlock, TimetableEntry } from "@/lib/types";
import { Badge } from "./ui/badge";
import { Card, CardContent, CardHeader } from "./ui/card";

interface ChaosModePanelProps {
  entries: TimetableEntry[];
  blocks: DisruptionBlock[];
}

const OUTCOME_STYLES: Record<
  ChaosOutcome,
  { cell: string; label: string; badgeVariant: "neutral" | "fixed" | "warning" | "unresolved" }
> = {
  unaffected: {
    cell: "border-slate-200 bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:bg-slate-800",
    label: "Unaffected",
    badgeVariant: "neutral",
  },
  fixed: {
    cell: "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-950/80",
    label: "Fixed",
    badgeVariant: "fixed",
  },
  move: {
    cell: "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950/80",
    label: "Needs move",
    badgeVariant: "warning",
  },
  unresolved: {
    cell: "border-red-200 bg-red-50 text-red-900 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200 dark:hover:bg-red-950/80",
    label: "Unresolved",
    badgeVariant: "unresolved",
  },
};

export function ChaosModePanel({ entries, blocks }: ChaosModePanelProps) {
  const rows = useMemo(
    () => buildChaosMatrix(entries, blocks),
    [entries, blocks]
  );

  const [selectedCell, setSelectedCell] = useState<ChaosCellResult | null>(() => {
    for (const row of rows) {
      const interesting = row.cells.find((c) => c.outcome !== "unaffected");
      if (interesting) return interesting;
    }
    return rows[0]?.cells[0] ?? null;
  });

  // Keep selectedCell synced if current timetable changes
  const activeSelection = useMemo(() => {
    if (!selectedCell) return null;
    for (const row of rows) {
      if (row.type === selectedCell.type && row.name === selectedCell.name) {
        return row.cells.find((c) => c.period === selectedCell.period) ?? null;
      }
    }
    return null;
  }, [rows, selectedCell]);

  const counts = useMemo(() => {
    const c = { unaffected: 0, fixed: 0, move: 0, unresolved: 0 };
    for (const r of rows) {
      for (const cell of r.cells) {
        c[cell.outcome] += 1;
      }
    }
    return c;
  }, [rows]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5 items-start">
      <Card>
        <CardHeader className="sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">
              Chaos Mode — Single-Outage Stress Test
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Simulates each teacher and room going unavailable for 1 hour on a
              copy of today&apos;s current schedule. Click any cell to inspect.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Badge variant="neutral">Unaffected ({counts.unaffected})</Badge>
            <Badge variant="fixed">Fixed ({counts.fixed})</Badge>
            <Badge variant="warning">Needs move ({counts.move})</Badge>
            <Badge variant="unresolved">Unresolved ({counts.unresolved})</Badge>
          </div>
        </CardHeader>

        <CardContent className="p-3 sm:p-5">
          <div className="grid grid-cols-[minmax(88px,140px)_repeat(3,minmax(0,1fr))] gap-2 items-center">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-2">
              Resource
            </div>
            {PERIODS.map((p) => (
              <div
                key={p}
                className="text-center text-xs font-semibold text-slate-600 dark:text-slate-300 py-1"
              >
                {formatPeriod(p)}
              </div>
            ))}

            {rows.map((row) => (
              <React.Fragment key={`${row.type}-${row.name}`}>
                <div className="px-2 py-1.5">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {row.displayName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                    {row.type}
                  </div>
                </div>

                {row.cells.map((cell) => {
                  const style = OUTCOME_STYLES[cell.outcome];
                  const isSelected =
                    activeSelection?.type === cell.type &&
                    activeSelection?.name === cell.name &&
                    activeSelection?.period === cell.period;

                  return (
                    <button
                      key={`${cell.type}-${cell.name}-${cell.period}`}
                      type="button"
                      onClick={() => setSelectedCell(cell)}
                      className={`rounded-lg border px-2 py-2.5 text-xs font-medium transition-all flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${style.cell} ${
                        isSelected
                          ? "ring-2 ring-indigo-600 dark:ring-indigo-400"
                          : ""
                      }`}
                    >
                      {cell.outcome === "unaffected" && (
                        <MinusCircle className="h-3.5 w-3.5 shrink-0 hidden sm:inline" />
                      )}
                      {cell.outcome === "fixed" && (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 hidden sm:inline" />
                      )}
                      {cell.outcome === "move" && (
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 hidden sm:inline" />
                      )}
                      {cell.outcome === "unresolved" && (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 hidden sm:inline" />
                      )}
                      <span className="truncate">{style.label}</span>
                    </button>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Details Side Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-sm font-semibold">Simulation Details</h3>
          </div>
        </CardHeader>
        <CardContent>
          {activeSelection ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {activeSelection.displayName} unavailable
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatPeriod(activeSelection.period)}
                  </p>
                </div>
                <Badge
                  variant={OUTCOME_STYLES[activeSelection.outcome].badgeVariant}
                >
                  {OUTCOME_STYLES[activeSelection.outcome].label}
                </Badge>
              </div>

              <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                {activeSelection.details.map((line, i) => (
                  <p
                    key={i}
                    className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                  >
                    {line}
                  </p>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Click any cell in the stress-test grid to see how today&apos;s
              timetable handles that outage.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
