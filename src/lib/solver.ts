import {
  DAY_END,
  FACULTY_LIST,
  PERIODS,
  ROOM_INFO,
  ROOM_LIST,
  formatPeriod,
  formatRoomLabel,
} from "./data";
import type {
  CandidateEvaluation,
  DisruptionBlock,
  PendingMove,
  RippleTrace,
  SolveResult,
  TimetableEntry,
} from "./types";
import {
  isResourceBlocked,
  isRoomAllowedAtPeriod,
  isTeacherAllowedAtPeriod,
  validateTimetable,
} from "./validate";

interface CandidateOption {
  kind: "keep_time" | "move_later" | "unresolved";
  period: number;
  teacher: string;
  room: string;
  teachesSameClass: boolean;
  sameTeacherAsBefore: boolean;
  sameRoomAsBefore: boolean;
  nonLabRoomForTheory: boolean;
}

interface SearchScore {
  resolvedCount: number;
  movedCount: number;
  sameClassTeacherCount: number;
  sameTeacherCount: number;
  sameRoomCount: number;
  nonLabRoomCount: number;
  tieKey: string;
}

function compareScores(a: SearchScore, b: SearchScore): number {
  if (a.resolvedCount !== b.resolvedCount) {
    return a.resolvedCount - b.resolvedCount; // higher is better
  }
  if (a.movedCount !== b.movedCount) {
    return b.movedCount - a.movedCount; // lower movedCount is better
  }
  if (a.sameClassTeacherCount !== b.sameClassTeacherCount) {
    return a.sameClassTeacherCount - b.sameClassTeacherCount; // higher is better
  }
  if (a.sameTeacherCount !== b.sameTeacherCount) {
    return a.sameTeacherCount - b.sameTeacherCount;
  }
  if (a.sameRoomCount !== b.sameRoomCount) {
    return a.sameRoomCount - b.sameRoomCount;
  }
  if (a.nonLabRoomCount !== b.nonLabRoomCount) {
    return a.nonLabRoomCount - b.nonLabRoomCount;
  }
  // Alphabetical preference (earlier string is better)
  if (a.tieKey !== b.tieKey) {
    return a.tieKey < b.tieKey ? 1 : -1;
  }
  return 0;
}

function isEntryValidAgainstBlocks(
  entry: TimetableEntry,
  blocks: DisruptionBlock[]
): boolean {
  if (entry.status === "unresolved") {
    return false;
  }
  if (isResourceBlocked(blocks, "faculty", entry.teacher, entry.period)) {
    return false;
  }
  if (isResourceBlocked(blocks, "room", entry.room, entry.period)) {
    return false;
  }
  if (
    !isTeacherAllowedAtPeriod(
      entry.teacher,
      entry.period,
      entry.originalTeacher,
      entry.originalPeriod
    )
  ) {
    return false;
  }
  if (
    !isRoomAllowedAtPeriod(
      entry.room,
      entry.period,
      entry.originalRoom,
      entry.originalPeriod
    )
  ) {
    return false;
  }
  const roomMeta = ROOM_INFO[entry.room];
  if (!roomMeta || (entry.isLab && !roomMeta.isLab)) {
    return false;
  }
  return true;
}

function wasEarlierFix(entry: TimetableEntry): boolean {
  return (
    entry.status === "fixed" ||
    entry.teacher !== entry.originalTeacher ||
    entry.room !== entry.originalRoom ||
    entry.period !== entry.originalPeriod
  );
}

function buildCandidatesForEntry(
  entry: TimetableEntry,
  keptEntries: TimetableEntry[],
  blocks: DisruptionBlock[]
): CandidateOption[] {
  const options: CandidateOption[] = [];

  const classTeachersInTimetable = new Set(
    keptEntries
      .filter((e) => e.classGroup === entry.classGroup)
      .map((e) => e.teacher)
  );

  // Rule 1: Keep the time, replace only the unavailable teacher or room.
  const currentPeriod = entry.period;
  const teacherBlockedHere = isResourceBlocked(
    blocks,
    "faculty",
    entry.teacher,
    currentPeriod
  );
  const teacherAllowedHere = isTeacherAllowedAtPeriod(
    entry.teacher,
    currentPeriod,
    entry.originalTeacher,
    entry.originalPeriod
  );
  const teacherStillValid = !teacherBlockedHere && teacherAllowedHere;

  const roomBlockedHere = isResourceBlocked(
    blocks,
    "room",
    entry.room,
    currentPeriod
  );
  const roomAllowedHere = isRoomAllowedAtPeriod(
    entry.room,
    currentPeriod,
    entry.originalRoom,
    entry.originalPeriod
  );
  const roomStillValid =
    !roomBlockedHere &&
    roomAllowedHere &&
    (!entry.isLab || Boolean(ROOM_INFO[entry.room]?.isLab));

  const samePeriodTeachers = teacherStillValid
    ? [entry.teacher]
    : FACULTY_LIST.filter(
        (t) =>
          !isResourceBlocked(blocks, "faculty", t, currentPeriod) &&
          isTeacherAllowedAtPeriod(
            t,
            currentPeriod,
            entry.originalTeacher,
            entry.originalPeriod
          )
      );

  const samePeriodRooms = roomStillValid
    ? [entry.room]
    : ROOM_LIST.filter((r) => {
        const meta = ROOM_INFO[r];
        if (!meta) return false;
        if (entry.isLab && !meta.isLab) return false;
        if (isResourceBlocked(blocks, "room", r, currentPeriod)) return false;
        return isRoomAllowedAtPeriod(
          r,
          currentPeriod,
          entry.originalRoom,
          entry.originalPeriod
        );
      });

  for (const t of samePeriodTeachers) {
    for (const r of samePeriodRooms) {
      options.push({
        kind: "keep_time",
        period: currentPeriod,
        teacher: t,
        room: r,
        teachesSameClass: classTeachersInTimetable.has(t),
        sameTeacherAsBefore: t === entry.teacher,
        sameRoomAsBefore: r === entry.room,
        nonLabRoomForTheory: entry.isLab ? true : !ROOM_INFO[r]?.isLab,
      });
    }
  }

  // Rule 2: Else offer a later period (period > entry.period)
  for (const laterPeriod of PERIODS) {
    if (laterPeriod <= currentPeriod || laterPeriod >= DAY_END) continue;

    const laterTeachers = FACULTY_LIST.filter(
      (t) =>
        !isResourceBlocked(blocks, "faculty", t, laterPeriod) &&
        isTeacherAllowedAtPeriod(
          t,
          laterPeriod,
          entry.originalTeacher,
          entry.originalPeriod
        )
    );

    const laterRooms = ROOM_LIST.filter((r) => {
      const meta = ROOM_INFO[r];
      if (!meta) return false;
      if (entry.isLab && !meta.isLab) return false;
      if (isResourceBlocked(blocks, "room", r, laterPeriod)) return false;
      return isRoomAllowedAtPeriod(
        r,
        laterPeriod,
        entry.originalRoom,
        entry.originalPeriod
      );
    });

    for (const t of laterTeachers) {
      for (const r of laterRooms) {
        options.push({
          kind: "move_later",
          period: laterPeriod,
          teacher: t,
          room: r,
          teachesSameClass: classTeachersInTimetable.has(t),
          sameTeacherAsBefore: t === entry.teacher,
          sameRoomAsBefore: r === entry.room,
          nonLabRoomForTheory: entry.isLab ? true : !ROOM_INFO[r]?.isLab,
        });
      }
    }
  }

  // Sort options deterministically in preference order to prune/find best fast
  options.sort((a, b) => {
    const kindRank = (k: CandidateOption["kind"]) =>
      k === "keep_time" ? 0 : k === "move_later" ? 1 : 2;
    if (kindRank(a.kind) !== kindRank(b.kind)) {
      return kindRank(a.kind) - kindRank(b.kind);
    }
    if (a.teachesSameClass !== b.teachesSameClass) {
      return a.teachesSameClass ? -1 : 1;
    }
    if (a.kind === "move_later" && a.sameTeacherAsBefore !== b.sameTeacherAsBefore) {
      return a.sameTeacherAsBefore ? -1 : 1;
    }
    if (a.nonLabRoomForTheory !== b.nonLabRoomForTheory) {
      return a.nonLabRoomForTheory ? -1 : 1;
    }
    if (a.teacher !== b.teacher) {
      return a.teacher.localeCompare(b.teacher);
    }
    if (a.period !== b.period) {
      return a.period - b.period;
    }
    return a.room.localeCompare(b.room);
  });

  // Rule 3: Fallback unresolved option (keeps original/current slot)
  options.push({
    kind: "unresolved",
    period: currentPeriod,
    teacher: entry.teacher,
    room: entry.room,
    teachesSameClass: false,
    sameTeacherAsBefore: false,
    sameRoomAsBefore: false,
    nonLabRoomForTheory: true,
  });

  return options;
}

function buildEvaluationsForEntry(
  entry: TimetableEntry,
  chosen: CandidateOption,
  finalEntries: TimetableEntry[],
  blocks: DisruptionBlock[]
): CandidateEvaluation[] {
  const evaluations: CandidateEvaluation[] = [];
  const p = entry.period;

  const teacherBroken =
    isResourceBlocked(blocks, "faculty", entry.teacher, p) ||
    !isTeacherAllowedAtPeriod(
      entry.teacher,
      p,
      entry.originalTeacher,
      entry.originalPeriod
    );
  const roomBroken =
    isResourceBlocked(blocks, "room", entry.room, p) ||
    !isRoomAllowedAtPeriod(
      entry.room,
      p,
      entry.originalRoom,
      entry.originalPeriod
    );

  const othersAtP = finalEntries.filter(
    (e) => e.id !== entry.id && e.period === p && e.status !== "unresolved"
  );
  const classTeachers = new Set(
    finalEntries
      .filter(
        (e) =>
          e.id !== entry.id &&
          e.classGroup === entry.classGroup &&
          e.status !== "unresolved"
      )
      .map((e) => e.teacher)
  );

  if (teacherBroken) {
    for (const t of FACULTY_LIST) {
      if (chosen.kind === "keep_time" && chosen.teacher === t) {
        evaluations.push({
          kind: "teacher",
          label: t,
          accepted: true,
          reason: `Free at ${formatPeriod(p)}${
            classTeachers.has(t) ? `; already teaches ${entry.classGroup}` : ""
          }`,
        });
        continue;
      }

      if (isResourceBlocked(blocks, "faculty", t, p)) {
        evaluations.push({
          kind: "teacher",
          label: t,
          accepted: false,
          reason: `Unavailable (blocked) at ${formatPeriod(p)}`,
        });
        continue;
      }
      if (
        !isTeacherAllowedAtPeriod(
          t,
          p,
          entry.originalTeacher,
          entry.originalPeriod
        )
      ) {
        const busy = othersAtP.find((o) => o.teacher === t);
        evaluations.push({
          kind: "teacher",
          label: t,
          accepted: false,
          reason: busy
            ? `Teaching ${busy.classGroup} ${busy.subject} at ${formatPeriod(p)}`
            : `Not free at ${formatPeriod(p)}`,
        });
        continue;
      }
      const busy = othersAtP.find((o) => o.teacher === t);
      if (busy) {
        evaluations.push({
          kind: "teacher",
          label: t,
          accepted: false,
          reason: `Teaching ${busy.classGroup} ${busy.subject} at ${formatPeriod(p)}`,
        });
        continue;
      }
      evaluations.push({
        kind: "teacher",
        label: t,
        accepted: false,
        reason:
          chosen.kind === "keep_time"
            ? classTeachers.has(chosen.teacher) && !classTeachers.has(t)
              ? `Free at ${formatPeriod(p)}, but ${chosen.teacher} already teaches ${entry.classGroup}`
              : `Free at ${formatPeriod(p)}, but ${chosen.teacher} comes first alphabetically`
            : `Needs a room or slot change`,
      });
    }
  }

  if (roomBroken) {
    for (const r of ROOM_LIST) {
      const meta = ROOM_INFO[r];
      const label = formatRoomLabel(r);
      if (chosen.kind === "keep_time" && chosen.room === r) {
        evaluations.push({
          kind: "room",
          label,
          accepted: true,
          reason: `Free at ${formatPeriod(p)}${entry.isLab ? " and equipped as a lab" : ""}`,
        });
        continue;
      }
      if (entry.isLab && !meta.isLab) {
        evaluations.push({
          kind: "room",
          label,
          accepted: false,
          reason: `Not a lab room (${entry.subject} requires a lab)`,
        });
        continue;
      }
      if (isResourceBlocked(blocks, "room", r, p)) {
        evaluations.push({
          kind: "room",
          label,
          accepted: false,
          reason: `Blocked at ${formatPeriod(p)}`,
        });
        continue;
      }
      if (
        !isRoomAllowedAtPeriod(r, p, entry.originalRoom, entry.originalPeriod)
      ) {
        const busy = othersAtP.find((o) => o.room === r);
        evaluations.push({
          kind: "room",
          label,
          accepted: false,
          reason: busy
            ? `Occupied by ${busy.classGroup} ${busy.subject} at ${formatPeriod(p)}`
            : `Not free at ${formatPeriod(p)}`,
        });
        continue;
      }
      const busy = othersAtP.find((o) => o.room === r);
      if (busy) {
        evaluations.push({
          kind: "room",
          label,
          accepted: false,
          reason: `Occupied by ${busy.classGroup} ${busy.subject} at ${formatPeriod(p)}`,
        });
        continue;
      }
      evaluations.push({
        kind: "room",
        label,
        accepted: false,
        reason: `Free at ${formatPeriod(p)}, not selected`,
      });
    }
  }

  // If keep_time did not succeed, evaluate later periods
  if (chosen.kind !== "keep_time") {
    for (const lp of PERIODS) {
      if (lp <= p) continue;
      if (chosen.kind === "move_later" && chosen.period === lp) {
        evaluations.push({
          kind: "slot",
          label: `${formatPeriod(lp)} · ${chosen.teacher} · ${formatRoomLabel(chosen.room)}`,
          accepted: true,
          reason: `${entry.classGroup}, ${chosen.teacher}, and ${formatRoomLabel(chosen.room)} are all free`,
        });
        continue;
      }
      const classBusy = finalEntries.find(
        (e) => e.id !== entry.id && e.period === lp && e.classGroup === entry.classGroup
      );
      if (classBusy) {
        evaluations.push({
          kind: "slot",
          label: formatPeriod(lp),
          accepted: false,
          reason: `${entry.classGroup} already has ${classBusy.subject} at ${formatPeriod(lp)}`,
        });
        continue;
      }
      evaluations.push({
        kind: "slot",
        label: formatPeriod(lp),
        accepted: false,
        reason: `No valid teacher and room combination free at ${formatPeriod(lp)}`,
      });
    }
  }

  return evaluations;
}

function formatUnresolvedReason(
  entry: TimetableEntry,
  evaluations: CandidateEvaluation[],
  brokeEarlierFix: boolean
): string {
  const prefix = brokeEarlierFix ? "Earlier fix no longer works. " : "";
  const reasons: string[] = [];
  const p = entry.period;

  const teacherRejections = evaluations.filter((e) => e.kind === "teacher" && !e.accepted);
  const roomRejections = evaluations.filter((e) => e.kind === "room" && !e.accepted);
  const slotRejections = evaluations.filter((e) => e.kind === "slot" && !e.accepted);

  if (teacherRejections.length > 0) {
    reasons.push(
      `No faculty available at ${formatPeriod(p)} (${teacherRejections
        .map((r) => `${r.label}: ${r.reason}`)
        .join("; ")})`
    );
  }
  if (roomRejections.length > 0) {
    reasons.push(
      `No suitable room available at ${formatPeriod(p)}`
    );
  }
  if (slotRejections.length > 0) {
    reasons.push(slotRejections.map((s) => `${s.label}: ${s.reason}`).join("; "));
  } else if (p + 1 >= DAY_END) {
    reasons.push(`No later periods left in the day after ${formatPeriod(p)}`);
  }

  return `${prefix}${entry.classGroup} ${entry.subject} cannot be scheduled: ${reasons.join(". ")}.`;
}

/**
 * Deterministic backtracking solver.
 * Rechecks every entry of `currentEntries` against `allBlocks`.
 * Keeps valid entries/fixes, repairs broken ones, offers later-period moves as pendingMoves,
 * and marks unrepairable classes as unresolved.
 */
export function solveDisruption(
  currentEntries: TimetableEntry[],
  allBlocks: DisruptionBlock[]
): SolveResult {
  const keptEntries: TimetableEntry[] = [];
  const brokenEntries: TimetableEntry[] = [];
  const earlierFixBrokenIds: string[] = [];

  for (const entry of currentEntries) {
    if (isEntryValidAgainstBlocks(entry, allBlocks)) {
      keptEntries.push({ ...entry });
    } else {
      const broke = wasEarlierFix(entry);
      if (broke) {
        earlierFixBrokenIds.push(entry.id);
      }
      brokenEntries.push({ ...entry });
    }
  }

  if (brokenEntries.length === 0) {
    const validation = validateTimetable(keptEntries, allBlocks);
    return {
      entries: keptEntries,
      pendingMoves: [],
      affectedEntryIds: [],
      earlierFixBrokenIds: [],
      summaryMessage: "No classes are affected by this disruption.",
      noClassesAffected: true,
      rippleTraces: [],
      validation,
    };
  }

  const candidatesPerBroken = brokenEntries.map((entry) =>
    buildCandidatesForEntry(entry, keptEntries, allBlocks)
  );

  let bestAssignment: CandidateOption[] | null = null;
  let bestScore: SearchScore | null = null;

  const chosen: CandidateOption[] = new Array(brokenEntries.length);

  // Track occupied slots by kept valid entries
  const usedClassSlot = new Set<string>();
  const usedTeacherSlot = new Set<string>();
  const usedRoomSlot = new Set<string>();

  for (const k of keptEntries) {
    usedClassSlot.add(`${k.period}|${k.classGroup}`);
    usedTeacherSlot.add(`${k.period}|${k.teacher}`);
    usedRoomSlot.add(`${k.period}|${k.room}`);
  }

  function backtrack(idx: number) {
    if (idx === brokenEntries.length) {
      let resolvedCount = 0;
      let movedCount = 0;
      let sameClassTeacherCount = 0;
      let sameTeacherCount = 0;
      let sameRoomCount = 0;
      let nonLabRoomCount = 0;
      const tieParts: string[] = [];

      for (let i = 0; i < brokenEntries.length; i++) {
        const opt = chosen[i];
        if (opt.kind !== "unresolved") {
          resolvedCount += 1;
          if (opt.kind === "move_later") movedCount += 1;
          if (opt.teachesSameClass) sameClassTeacherCount += 1;
          if (opt.sameTeacherAsBefore) sameTeacherCount += 1;
          if (opt.sameRoomAsBefore) sameRoomCount += 1;
          if (opt.nonLabRoomForTheory) nonLabRoomCount += 1;
        }
        tieParts.push(`${opt.teacher}|${opt.period}|${opt.room}`);
      }

      const score: SearchScore = {
        resolvedCount,
        movedCount,
        sameClassTeacherCount,
        sameTeacherCount,
        sameRoomCount,
        nonLabRoomCount,
        tieKey: tieParts.join(";"),
      };

      if (!bestScore || compareScores(score, bestScore) > 0) {
        bestScore = score;
        bestAssignment = chosen.map((c) => ({ ...c }));
      }
      return;
    }

    const entry = brokenEntries[idx];
    const options = candidatesPerBroken[idx];

    for (const opt of options) {
      const classKey = `${opt.period}|${entry.classGroup}`;
      if (opt.kind === "unresolved") {
        // An unresolved class keeps its class time slot
        if (usedClassSlot.has(classKey)) {
          continue;
        }
        usedClassSlot.add(classKey);
        chosen[idx] = opt;
        backtrack(idx + 1);
        usedClassSlot.delete(classKey);
        continue;
      }

      const teacherKey = `${opt.period}|${opt.teacher}`;
      const roomKey = `${opt.period}|${opt.room}`;
      if (
        usedClassSlot.has(classKey) ||
        usedTeacherSlot.has(teacherKey) ||
        usedRoomSlot.has(roomKey)
      ) {
        continue;
      }

      usedClassSlot.add(classKey);
      usedTeacherSlot.add(teacherKey);
      usedRoomSlot.add(roomKey);
      chosen[idx] = opt;
      backtrack(idx + 1);
      usedClassSlot.delete(classKey);
      usedTeacherSlot.delete(teacherKey);
      usedRoomSlot.delete(roomKey);
    }
  }

  backtrack(0);

  const finalAssignment: CandidateOption[] =
    bestAssignment ??
    brokenEntries.map((e) => ({
      kind: "unresolved" as const,
      period: e.period,
      teacher: e.teacher,
      room: e.room,
      teachesSameClass: false,
      sameTeacherAsBefore: false,
      sameRoomAsBefore: false,
      nonLabRoomForTheory: true,
    }));

  // Build planned entries (for evaluation & slot conflict explanation)
  const plannedEntries: TimetableEntry[] = [
    ...keptEntries,
    ...brokenEntries.map((entry, idx) => {
      const opt = finalAssignment[idx];
      return {
        ...entry,
        period: opt.period,
        teacher: opt.teacher,
        room: opt.room,
        status: opt.kind === "unresolved" ? ("unresolved" as const) : ("fixed" as const),
      };
    }),
  ];

  const pendingMoves: PendingMove[] = [];
  const rippleTraces: RippleTrace[] = [];
  const resultMap = new Map<string, TimetableEntry>();

  for (const k of keptEntries) {
    resultMap.set(k.id, k);
  }

  for (let i = 0; i < brokenEntries.length; i++) {
    const entry = brokenEntries[i];
    const opt = finalAssignment[i];
    const brokeEarlier = earlierFixBrokenIds.includes(entry.id);
    const evaluations = buildEvaluationsForEntry(
      entry,
      opt,
      plannedEntries,
      allBlocks
    );

    if (opt.kind === "keep_time") {
      const parts: string[] = [];
      if (brokeEarlier) {
        parts.push("Earlier fix no longer works.");
      }
      if (opt.teacher !== entry.teacher) {
        const teachesNote = opt.teachesSameClass
          ? ` and already teaches ${entry.classGroup}`
          : "";
        parts.push(
          `${opt.teacher} is free at ${formatPeriod(opt.period)}${teachesNote}`
        );
      }
      if (opt.room !== entry.room) {
        parts.push(
          `${formatRoomLabel(opt.room)} is free at ${formatPeriod(opt.period)}${
            entry.isLab ? " and is a lab" : ""
          }`
        );
      }
      const reason = `${parts.join(" ")}.`;

      resultMap.set(entry.id, {
        ...entry,
        previousPeriod: entry.period,
        previousTeacher: entry.teacher,
        previousRoom: entry.room,
        period: opt.period,
        teacher: opt.teacher,
        room: opt.room,
        status: "fixed",
        reason,
        brokeEarlierFix: brokeEarlier,
      });

      rippleTraces.push({
        entryId: entry.id,
        classLabel: `${entry.classGroup} ${entry.subject}`,
        originalSlot: `${formatPeriod(entry.period)} · ${entry.teacher} · ${formatRoomLabel(entry.room)}`,
        outcome: "fixed",
        chosenSummary: `Fixed at ${formatPeriod(opt.period)} with ${opt.teacher} in ${formatRoomLabel(opt.room)}`,
        evaluations,
      });
    } else if (opt.kind === "move_later") {
      const prefix = brokeEarlier ? "Earlier fix no longer works. " : "";
      const reason = `${prefix}No replacement available at ${formatPeriod(entry.period)}, but ${entry.classGroup}, ${opt.teacher}, and ${formatRoomLabel(opt.room)} are all free at ${formatPeriod(opt.period)}.`;

      // Do NOT apply move until coordinator clicks Approve!
      resultMap.set(entry.id, {
        ...entry,
        status: "proposed_move",
        reason,
        brokeEarlierFix: brokeEarlier,
      });

      pendingMoves.push({
        entryId: entry.id,
        classGroup: entry.classGroup,
        subject: entry.subject,
        fromPeriod: entry.period,
        toPeriod: opt.period,
        fromTeacher: entry.teacher,
        toTeacher: opt.teacher,
        fromRoom: entry.room,
        toRoom: opt.room,
        reason,
        brokeEarlierFix: brokeEarlier,
      });

      rippleTraces.push({
        entryId: entry.id,
        classLabel: `${entry.classGroup} ${entry.subject}`,
        originalSlot: `${formatPeriod(entry.period)} · ${entry.teacher} · ${formatRoomLabel(entry.room)}`,
        outcome: "proposed_move",
        chosenSummary: `Offer move to ${formatPeriod(opt.period)} with ${opt.teacher} in ${formatRoomLabel(opt.room)}`,
        evaluations,
      });
    } else {
      const reason = formatUnresolvedReason(entry, evaluations, brokeEarlier);
      resultMap.set(entry.id, {
        ...entry,
        status: "unresolved",
        reason,
        brokeEarlierFix: brokeEarlier,
      });

      rippleTraces.push({
        entryId: entry.id,
        classLabel: `${entry.classGroup} ${entry.subject}`,
        originalSlot: `${formatPeriod(entry.period)} · ${entry.teacher} · ${formatRoomLabel(entry.room)}`,
        outcome: "unresolved",
        chosenSummary: `Unresolved — keeps ${formatPeriod(entry.period)} class slot`,
        evaluations,
      });
    }
  }

  // Preserve original timetable ordering
  const entries = currentEntries.map((orig) => resultMap.get(orig.id) ?? orig);
  const validation = validateTimetable(entries, allBlocks);

  const fixedCount = brokenEntries.filter(
    (b) => resultMap.get(b.id)?.status === "fixed"
  ).length;
  const moveCount = pendingMoves.length;
  const unresolvedCount = brokenEntries.filter(
    (b) => resultMap.get(b.id)?.status === "unresolved"
  ).length;

  const summaryParts: string[] = [];
  if (earlierFixBrokenIds.length > 0) {
    summaryParts.push("Earlier fix no longer works — re-solved affected classes.");
  }
  if (fixedCount > 0) {
    summaryParts.push(
      `${fixedCount} ${fixedCount === 1 ? "class" : "classes"} repaired in place.`
    );
  }
  if (moveCount > 0) {
    summaryParts.push(
      `${moveCount} later-period ${moveCount === 1 ? "move" : "moves"} offered for approval.`
    );
  }
  if (unresolvedCount > 0) {
    summaryParts.push(
      `${unresolvedCount} ${unresolvedCount === 1 ? "class" : "classes"} unresolved.`
    );
  }

  return {
    entries,
    pendingMoves,
    affectedEntryIds: brokenEntries.map((b) => b.id),
    earlierFixBrokenIds,
    summaryMessage: summaryParts.join(" "),
    noClassesAffected: false,
    rippleTraces,
    validation,
  };
}

export function applyPendingMove(
  entries: TimetableEntry[],
  move: PendingMove,
  allBlocks: DisruptionBlock[]
): { entries: TimetableEntry[]; validation: ReturnType<typeof validateTimetable> } {
  const updated = entries.map((entry) => {
    if (entry.id !== move.entryId) return entry;
    return {
      ...entry,
      previousPeriod: entry.period,
      previousTeacher: entry.teacher,
      previousRoom: entry.room,
      period: move.toPeriod,
      teacher: move.toTeacher,
      room: move.toRoom,
      status: "fixed" as const,
      reason: move.reason,
      brokeEarlierFix: move.brokeEarlierFix,
    };
  });

  return {
    entries: updated,
    validation: validateTimetable(updated, allBlocks),
  };
}
