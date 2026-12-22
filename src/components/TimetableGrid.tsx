"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Clock, MapPin, User } from "lucide-react";
import { PERIODS, formatPeriod, formatRoomLabel } from "@/lib/data";
import type { ClassGroup, PendingMove, TimetableEntry } from "@/lib/types";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader } from "./ui/card";
import { Skeleton } from "./ui/skeleton";

const CLASS_GROUPS: ClassGroup[] = ["SY-A", "SY-B"];

interface TimetableGridProps {
  entries: TimetableEntry[];
  pendingMoves: PendingMove[];
  isLoading: boolean;
  onApproveMove: (move: PendingMove) => void;
}

function AnimatedFieldChange({
  changed,
  oldValue,
  newValue,
  icon,
}: {
  changed: boolean;
  oldValue: string;
  newValue: string;
  icon: React.ReactNode;
}) {
  if (!changed) {
    return (
      <div className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
        {icon}
        <span>{newValue}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
      {icon}
      <motion.span
        key={`old-${oldValue}-${newValue}`}
        initial={{ opacity: 1 }}
        animate={{ opacity: 0.7 }}
        transition={{ duration: 0.25 }}
        className="line-through text-slate-400 dark:text-slate-500"
      >
        {oldValue}
      </motion.span>
      <AnimatePresence mode="wait">
        <motion.span
          key={`new-${newValue}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="font-semibold text-emerald-700 dark:text-emerald-300"
        >
          {newValue}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

export function TimetableGrid({
  entries,
  pendingMoves,
  isLoading,
  onApproveMove,
}: TimetableGridProps) {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="sm:flex-row sm:items-center sm:justify-between gap-1.5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Today&apos;s Timetable
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            1-hour periods · Free windows: Joshi 10–12, Deshmukh 11–13, Kulkarni
            12–13, Room 303 10–13, Lab 1 12–13
          </p>
        </div>
      </CardHeader>

      <CardContent className="p-3 sm:p-5">
        {isLoading ? (
          <div className="space-y-3" aria-label="Updating timetable">
            <div className="grid grid-cols-[64px_1fr_1fr] sm:grid-cols-[110px_1fr_1fr] gap-2.5">
              <Skeleton className="h-7" />
              <Skeleton className="h-7" />
              <Skeleton className="h-7" />
            </div>
            {PERIODS.map((p) => (
              <div
                key={p}
                className="grid grid-cols-[64px_1fr_1fr] sm:grid-cols-[110px_1fr_1fr] gap-2.5"
              >
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Column Headers */}
            <div className="grid grid-cols-[68px_minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-[112px_minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:gap-3 items-center">
              <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
                Time
              </div>
              {CLASS_GROUPS.map((cg) => (
                <div
                  key={cg}
                  className="rounded-lg bg-slate-100 dark:bg-slate-800/80 px-3 py-1.5 text-center text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200"
                >
                  {cg}
                </div>
              ))}
            </div>

            {/* Period Rows */}
            {PERIODS.map((period) => (
              <div
                key={period}
                className="grid grid-cols-[68px_minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-[112px_minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:gap-3 items-stretch"
              >
                {/* Time Column */}
                <div className="flex flex-col justify-center rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-2.5 text-center dark:border-slate-800 dark:bg-slate-950/60">
                  <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {period}:00
                  </span>
                  <span className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400">
                    to {period + 1}:00
                  </span>
                </div>

                {/* One Column Per Class */}
                {CLASS_GROUPS.map((cg) => {
                  const entry = entries.find(
                    (e) => e.period === period && e.classGroup === cg
                  );
                  const incomingOffer = pendingMoves.find(
                    (m) => m.toPeriod === period && m.classGroup === cg
                  );

                  if (!entry && incomingOffer) {
                    return (
                      <div
                        key={cg}
                        className="rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/60 p-2.5 sm:p-3.5 flex flex-col justify-between gap-2 dark:border-amber-800 dark:bg-amber-950/30"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="text-xs sm:text-sm font-semibold text-amber-950 dark:text-amber-200">
                              {incomingOffer.subject}
                            </span>
                            <Badge variant="warning">Offered slot</Badge>
                          </div>
                          <p className="text-xs text-amber-900 dark:text-amber-300">
                            {incomingOffer.toTeacher} ·{" "}
                            {formatRoomLabel(incomingOffer.toRoom)}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => onApproveMove(incomingOffer)}
                          className="w-full h-7 text-xs"
                        >
                          Approve move here
                        </Button>
                      </div>
                    );
                  }

                  if (!entry) {
                    return (
                      <div
                        key={cg}
                        className="rounded-xl border border-dashed border-slate-200 bg-slate-50/40 p-3 flex items-center justify-center text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-600"
                      >
                        Free slot
                      </div>
                    );
                  }

                  const isUnresolved = entry.status === "unresolved";
                  const isPendingMove = entry.status === "proposed_move";
                  const isFixed = entry.status === "fixed";

                  const periodChanged = entry.period !== entry.originalPeriod;
                  const teacherChanged = entry.teacher !== entry.originalTeacher;
                  const roomChanged = entry.room !== entry.originalRoom;

                  const oldTeacher =
                    entry.previousTeacher &&
                    entry.previousTeacher !== entry.teacher
                      ? entry.previousTeacher
                      : entry.originalTeacher;
                  const oldRoom = formatRoomLabel(
                    entry.previousRoom && entry.previousRoom !== entry.room
                      ? entry.previousRoom
                      : entry.originalRoom
                  );
                  const oldPeriod = formatPeriod(
                    entry.previousPeriod && entry.previousPeriod !== entry.period
                      ? entry.previousPeriod
                      : entry.originalPeriod
                  );

                  const cellSurface = isUnresolved
                    ? "border-red-300 bg-red-50/80 dark:border-red-900 dark:bg-red-950/40"
                    : isPendingMove
                    ? "border-amber-300 bg-amber-50/80 dark:border-amber-900 dark:bg-amber-950/40"
                    : isFixed
                    ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30"
                    : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";

                  const pendingMoveForEntry = pendingMoves.find(
                    (m) => m.entryId === entry.id
                  );

                  return (
                    <motion.div
                      key={`${entry.id}-${entry.period}-${entry.teacher}-${entry.room}-${entry.status}`}
                      layout
                      initial={
                        isFixed || isPendingMove || isUnresolved
                          ? { opacity: 0.75, scale: 0.99 }
                          : false
                      }
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.22 }}
                      className={`rounded-xl border p-2.5 sm:p-3.5 flex flex-col justify-between gap-2 ${cellSurface}`}
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {entry.subject}
                            </span>
                            {entry.isLab && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                Lab
                              </span>
                            )}
                          </div>

                          {isUnresolved && (
                            <Badge variant="unresolved">Unresolved</Badge>
                          )}
                          {isPendingMove && (
                            <Badge variant="warning">Needs approval</Badge>
                          )}
                          {isFixed && <Badge variant="fixed">Fixed</Badge>}
                        </div>

                        <div className="space-y-1">
                          <AnimatedFieldChange
                            changed={teacherChanged}
                            oldValue={oldTeacher}
                            newValue={entry.teacher}
                            icon={
                              <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            }
                          />

                          <AnimatedFieldChange
                            changed={roomChanged}
                            oldValue={oldRoom}
                            newValue={formatRoomLabel(entry.room)}
                            icon={
                              <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            }
                          />

                          {periodChanged && (
                            <AnimatedFieldChange
                              changed={true}
                              oldValue={oldPeriod}
                              newValue={formatPeriod(entry.period)}
                              icon={
                                <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              }
                            />
                          )}
                        </div>
                      </div>

                      {entry.brokeEarlierFix && (
                        <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                          Earlier fix no longer works
                        </p>
                      )}

                      {isPendingMove && pendingMoveForEntry && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => onApproveMove(pendingMoveForEntry)}
                          className="w-full h-7 text-xs mt-1"
                        >
                          Approve → {formatPeriod(pendingMoveForEntry.toPeriod)}
                        </Button>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
