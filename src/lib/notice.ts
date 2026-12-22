import { formatPeriod, formatRoomLabel } from "./data";
import type { PendingMove, TimetableEntry } from "./types";

/**
 * Deterministically generates a short, student-friendly notice from the current timetable.
 * Built purely by TypeScript code — never AI.
 */
export function buildStudentNotice(
  entries: TimetableEntry[],
  pendingMoves: PendingMove[]
): string {
  const lines: string[] = [];

  for (const entry of entries) {
    if (entry.status === "unresolved") {
      lines.push(
        `• ${entry.classGroup} ${entry.subject} (${formatPeriod(entry.period)}): Temporarily on hold — await further update from the department.`
      );
      continue;
    }

    const teacherChanged = entry.teacher !== entry.originalTeacher;
    const roomChanged = entry.room !== entry.originalRoom;
    const periodChanged = entry.period !== entry.originalPeriod;

    if (!teacherChanged && !roomChanged && !periodChanged) {
      continue;
    }

    const details: string[] = [];
    if (periodChanged) {
      details.push(
        `rescheduled from ${formatPeriod(entry.originalPeriod)} to ${formatPeriod(entry.period)}`
      );
    }
    if (teacherChanged) {
      details.push(
        `${entry.teacher} will take the class (replacing ${entry.originalTeacher})`
      );
    }
    if (roomChanged) {
      details.push(
        `moved to ${formatRoomLabel(entry.room)} (from ${formatRoomLabel(entry.originalRoom)})`
      );
    }

    const timeText = periodChanged ? "" : ` (${formatPeriod(entry.period)})`;
    lines.push(`• ${entry.classGroup} ${entry.subject}${timeText}: ${details.join("; ")}.`);
  }

  for (const move of pendingMoves) {
    lines.push(
      `• ${move.classGroup} ${move.subject}: Proposed move from ${formatPeriod(move.fromPeriod)} (${formatRoomLabel(move.fromRoom)}) to ${formatPeriod(move.toPeriod)} (${formatRoomLabel(move.toRoom)}) — pending coordinator confirmation.`
    );
  }

  if (lines.length === 0) {
    return "Today's Timetable Notice:\nAll classes are running as originally scheduled.";
  }

  return `Today's Timetable Update:\n${lines.join("\n")}`;
}
