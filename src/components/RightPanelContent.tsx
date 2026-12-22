"use client";

import React from "react";
import {
  Check,
  Copy,
  GitBranch,
  History,
  MessageSquareShare,
  RotateCcw,
} from "lucide-react";
import { formatPeriod, formatRoomLabel } from "@/lib/data";
import type {
  HistorySnapshot,
  PendingMove,
  RippleTrace,
  TimetableEntry,
} from "@/lib/types";
import { RippleView } from "./RippleView";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

interface RightPanelContentProps {
  entries: TimetableEntry[];
  pendingMoves: PendingMove[];
  studentNotice: string;
  history: HistorySnapshot[];
  rippleTraces: RippleTrace[];
  rippleRunKey: number;
  showRipple: boolean;
  isLoading: boolean;
  copiedNotice: boolean;
  onToggleRipple: () => void;
  onApproveMove: (move: PendingMove) => void;
  onCopyNotice: () => void;
  onUndo: () => void;
}

export function RightPanelContent({
  entries,
  pendingMoves,
  studentNotice,
  history,
  rippleTraces,
  rippleRunKey,
  showRipple,
  isLoading,
  copiedNotice,
  onToggleRipple,
  onApproveMove,
  onCopyNotice,
  onUndo,
}: RightPanelContentProps) {
  const affectedEntries = entries.filter(
    (e) =>
      e.status !== "ok" ||
      e.teacher !== e.originalTeacher ||
      e.room !== e.originalRoom ||
      e.period !== e.originalPeriod
  );

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(studentNotice)}`;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Pending Approval Offers */}
      {pendingMoves.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-3 dark:border-amber-900 dark:bg-amber-950/40">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-300">
              Needs Approval
            </span>
            <Badge variant="warning">Pending</Badge>
          </div>
          {pendingMoves.map((move) => (
            <div
              key={move.entryId}
              className="rounded-lg border border-amber-200 bg-white p-3 space-y-2 dark:border-amber-900/70 dark:bg-slate-900"
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {move.classGroup} {move.subject}
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Move{" "}
                <span className="line-through text-slate-400">
                  {formatPeriod(move.fromPeriod)} ({formatRoomLabel(move.fromRoom)})
                </span>{" "}
                →{" "}
                <span className="font-semibold text-amber-800 dark:text-amber-300">
                  {formatPeriod(move.toPeriod)} ({formatRoomLabel(move.toRoom)})
                </span>{" "}
                with {move.toTeacher}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                <span className="font-medium">Why this works:</span> {move.reason}
              </p>
              <Button
                type="button"
                size="sm"
                className="w-full"
                onClick={() => onApproveMove(move)}
              >
                Approve Move
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Affected Classes & Reasons */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Affected Classes &amp; Reasons
          </h3>
          {rippleTraces.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onToggleRipple}
              className="h-7 px-2 text-xs text-indigo-600 dark:text-indigo-400"
            >
              <GitBranch className="h-3.5 w-3.5" />
              {showRipple ? "Hide trace" : "Why & alternatives"}
            </Button>
          )}
        </div>

        {showRipple && rippleTraces.length > 0 && (
          <RippleView
            key={rippleRunKey}
            traces={rippleTraces}
            onClose={onToggleRipple}
          />
        )}

        {affectedEntries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center">
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              No classes affected yet. Report a faculty absence or room issue
              above to repair today&apos;s schedule.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {affectedEntries.map((entry) => {
              const badgeVariant =
                entry.status === "unresolved"
                  ? "unresolved"
                  : entry.status === "proposed_move"
                  ? "warning"
                  : "fixed";
              const statusLabel =
                entry.status === "unresolved"
                  ? "Unresolved"
                  : entry.status === "proposed_move"
                  ? "Needs approval"
                  : "Fixed";

              return (
                <div
                  key={entry.id}
                  className={`rounded-lg border p-3 space-y-1.5 ${
                    entry.status === "unresolved"
                      ? "border-red-200 bg-red-50/60 dark:border-red-900 dark:bg-red-950/30"
                      : entry.status === "proposed_move"
                      ? "border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30"
                      : "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {entry.classGroup} · {entry.subject}
                    </span>
                    <Badge variant={badgeVariant}>{statusLabel}</Badge>
                  </div>

                  {entry.brokeEarlierFix && (
                    <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                      Earlier fix no longer works
                    </p>
                  )}

                  {entry.reason && (
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {entry.status === "fixed" && (
                        <span className="font-medium">Why this works: </span>
                      )}
                      {entry.reason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Student Notice */}
      <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Student Notice
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Ready to send
          </span>
        </div>

        <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800 p-3 leading-relaxed">
          {studentNotice}
        </pre>

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={onCopyNotice}
          >
            {copiedNotice ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Notice
              </>
            )}
          </Button>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 h-8 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors"
          >
            <MessageSquareShare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            WhatsApp
          </a>
        </div>
      </div>

      {/* History */}
      <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <History className="h-3.5 w-3.5 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              History
            </h3>
          </div>
          {history.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onUndo}
              className="h-7 px-2 text-xs text-indigo-600 dark:text-indigo-400"
            >
              <RotateCcw className="h-3 w-3" />
              Undo
            </Button>
          )}
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No edits yet today.
          </p>
        ) : (
          <ol className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
            {[...history].reverse().map((item, idx) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950"
              >
                <span className="text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 mr-1">
                    #{history.length - idx}
                  </span>
                  {item.label}
                </span>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {item.timestamp}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
