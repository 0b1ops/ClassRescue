import {
  FACULTY_LIST,
  PERIODS,
  ROOM_LIST,
  formatPeriod,
  formatRoomLabel,
} from "./data";
import { mergeBlocks } from "./parser";
import { solveDisruption } from "./solver";
import type { DisruptionBlock, ResourceType, TimetableEntry } from "./types";

export type ChaosOutcome = "unaffected" | "fixed" | "move" | "unresolved";

export interface ChaosCellResult {
  type: ResourceType;
  name: string;
  displayName: string;
  period: number;
  outcome: ChaosOutcome;
  summary: string;
  details: string[];
}

export interface ChaosRow {
  type: ResourceType;
  name: string;
  displayName: string;
  cells: ChaosCellResult[];
}

/**
 * Simulates every single (teacher/room, period) outage on a COPY of the current timetable.
 * Pure deterministic solver simulation — zero AI calls.
 */
export function buildChaosMatrix(
  currentEntries: TimetableEntry[],
  currentBlocks: DisruptionBlock[]
): ChaosRow[] {
  const resources: Array<{ type: ResourceType; name: string; displayName: string }> = [
    ...FACULTY_LIST.map((f) => ({
      type: "faculty" as const,
      name: f,
      displayName: f,
    })),
    ...ROOM_LIST.map((r) => ({
      type: "room" as const,
      name: r,
      displayName: formatRoomLabel(r),
    })),
  ];

  return resources.map((res) => {
    const cells: ChaosCellResult[] = PERIODS.map((period) => {
      const directlyUsedBy = currentEntries.filter(
        (e) =>
          e.status !== "unresolved" &&
          e.period === period &&
          (res.type === "faculty" ? e.teacher === res.name : e.room === res.name)
      );

      if (directlyUsedBy.length === 0) {
        return {
          type: res.type,
          name: res.name,
          displayName: res.displayName,
          period,
          outcome: "unaffected",
          summary: "Unaffected",
          details: [
            `No class is scheduled with ${res.displayName} at ${formatPeriod(period)}.`,
          ],
        };
      }

      // Simulate on a deep copy of current timetable & blocks
      const copiedEntries = currentEntries.map((e) => ({ ...e }));
      const simBlock: DisruptionBlock = {
        type: res.type,
        name: res.name,
        from: period,
        to: period + 1,
      };
      const simBlocks = mergeBlocks(
        currentBlocks.map((b) => ({ ...b })),
        [simBlock]
      );

      const solved = solveDisruption(copiedEntries, simBlocks);
      const affectedIds = new Set(directlyUsedBy.map((d) => d.id));
      const solvedAffected = solved.entries.filter((e) => affectedIds.has(e.id));

      const hasUnresolved = solvedAffected.some(
        (e) => e.status === "unresolved"
      );
      const hasMove = solvedAffected.some(
        (e) => e.status === "proposed_move"
      );

      let outcome: ChaosOutcome = "fixed";
      let summary = "Fixed in same period";
      if (hasUnresolved) {
        outcome = "unresolved";
        summary = "Unresolved";
      } else if (hasMove) {
        outcome = "move";
        summary = "Needs move";
      }

      const details = solvedAffected.map((e) => {
        if (e.status === "unresolved") {
          return `${e.classGroup} ${e.subject}: Unresolved — ${e.reason ?? "no replacement available."}`;
        }
        if (e.status === "proposed_move") {
          const move = solved.pendingMoves.find((m) => m.entryId === e.id);
          if (move) {
            return `${e.classGroup} ${e.subject}: Offer move to ${formatPeriod(move.toPeriod)} in ${formatRoomLabel(move.toRoom)} with ${move.toTeacher}.`;
          }
        }
        const changes: string[] = [];
        const orig = directlyUsedBy.find((d) => d.id === e.id);
        if (orig && e.teacher !== orig.teacher) {
          changes.push(`faculty ${orig.teacher} → ${e.teacher}`);
        }
        if (orig && e.room !== orig.room) {
          changes.push(
            `room ${formatRoomLabel(orig.room)} → ${formatRoomLabel(e.room)}`
          );
        }
        return `${e.classGroup} ${e.subject}: Fixed (${changes.join(", ") || "updated"}). ${e.reason ?? ""}`;
      });

      return {
        type: res.type,
        name: res.name,
        displayName: res.displayName,
        period,
        outcome,
        summary,
        details,
      };
    });

    return {
      type: res.type,
      name: res.name,
      displayName: res.displayName,
      cells,
    };
  });
}
