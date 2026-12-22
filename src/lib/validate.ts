import {
  DAY_END,
  DAY_START,
  FREE_ROOM_PERIODS,
  FREE_TEACHER_PERIODS,
  ROOM_INFO,
  formatPeriod,
  formatRoomLabel,
} from "./data";
import type {
  DisruptionBlock,
  ResourceType,
  TimetableEntry,
  ValidationResult,
} from "./types";

export function isResourceBlocked(
  blocks: DisruptionBlock[],
  type: ResourceType,
  name: string,
  period: number
): boolean {
  return blocks.some(
    (b) => b.type === type && b.name === name && period >= b.from && period < b.to
  );
}

export function isTeacherAllowedAtPeriod(
  teacher: string,
  period: number,
  originalTeacher: string,
  originalPeriod: number
): boolean {
  if (teacher === originalTeacher && period === originalPeriod) {
    return true;
  }
  const free = FREE_TEACHER_PERIODS[teacher];
  return Array.isArray(free) && free.includes(period);
}

export function isRoomAllowedAtPeriod(
  room: string,
  period: number,
  originalRoom: string,
  originalPeriod: number
): boolean {
  if (room === originalRoom && period === originalPeriod) {
    return true;
  }
  const free = FREE_ROOM_PERIODS[room];
  return Array.isArray(free) && free.includes(period);
}

/**
 * Independent timetable validator.
 * Rejects any double-booked teacher, class or room, any blocked resource,
 * any lab outside a lab, and any resource assigned outside its available periods.
 */
export function validateTimetable(
  entries: TimetableEntry[],
  blocks: DisruptionBlock[]
): ValidationResult {
  const errors: string[] = [];
  let unresolvedCount = 0;

  // Class group slots are checked across ALL entries because unresolved classes keep their slot.
  const classSlotMap = new Map<string, TimetableEntry>();
  const teacherSlotMap = new Map<string, TimetableEntry>();
  const roomSlotMap = new Map<string, TimetableEntry>();

  for (const entry of entries) {
    if (entry.period < DAY_START || entry.period >= DAY_END) {
      errors.push(
        `${entry.classGroup} ${entry.subject} has invalid period ${entry.period}.`
      );
      continue;
    }

    const classKey = `${entry.period}|${entry.classGroup}`;
    const existingClass = classSlotMap.get(classKey);
    if (existingClass) {
      errors.push(
        `Double-booked class ${entry.classGroup} at ${formatPeriod(entry.period)} (${existingClass.subject} and ${entry.subject}).`
      );
    } else {
      classSlotMap.set(classKey, entry);
    }

    if (entry.status === "unresolved") {
      unresolvedCount += 1;
      continue;
    }

    // Lab must be in a lab room
    const roomMeta = ROOM_INFO[entry.room];
    if (!roomMeta) {
      errors.push(
        `${entry.classGroup} ${entry.subject} is assigned to unknown room "${entry.room}".`
      );
    } else if (entry.isLab && !roomMeta.isLab) {
      errors.push(
        `${entry.classGroup} ${entry.subject} is a lab and cannot run in ${formatRoomLabel(entry.room)}.`
      );
    }

    // Blocked resource checks
    if (isResourceBlocked(blocks, "faculty", entry.teacher, entry.period)) {
      errors.push(
        `${entry.teacher} is blocked at ${formatPeriod(entry.period)} (${entry.classGroup} ${entry.subject}).`
      );
    }
    if (isResourceBlocked(blocks, "room", entry.room, entry.period)) {
      errors.push(
        `${formatRoomLabel(entry.room)} is blocked at ${formatPeriod(entry.period)} (${entry.classGroup} ${entry.subject}).`
      );
    }

    // Availability checks
    if (
      !isTeacherAllowedAtPeriod(
        entry.teacher,
        entry.period,
        entry.originalTeacher,
        entry.originalPeriod
      )
    ) {
      errors.push(
        `${entry.teacher} is not free at ${formatPeriod(entry.period)} for ${entry.classGroup} ${entry.subject}.`
      );
    }

    if (
      !isRoomAllowedAtPeriod(
        entry.room,
        entry.period,
        entry.originalRoom,
        entry.originalPeriod
      )
    ) {
      errors.push(
        `${formatRoomLabel(entry.room)} is not free at ${formatPeriod(entry.period)} for ${entry.classGroup} ${entry.subject}.`
      );
    }

    // Double-booked teacher
    const teacherKey = `${entry.period}|${entry.teacher}`;
    const existingTeacher = teacherSlotMap.get(teacherKey);
    if (existingTeacher) {
      errors.push(
        `Double-booked faculty ${entry.teacher} at ${formatPeriod(entry.period)} (${existingTeacher.classGroup} ${existingTeacher.subject} and ${entry.classGroup} ${entry.subject}).`
      );
    } else {
      teacherSlotMap.set(teacherKey, entry);
    }

    // Double-booked room
    const roomKey = `${entry.period}|${entry.room}`;
    const existingRoom = roomSlotMap.get(roomKey);
    if (existingRoom) {
      errors.push(
        `Double-booked ${formatRoomLabel(entry.room)} at ${formatPeriod(entry.period)} (${existingRoom.classGroup} ${existingRoom.subject} and ${entry.classGroup} ${entry.subject}).`
      );
    } else {
      roomSlotMap.set(roomKey, entry);
    }
  }

  const clashFree = errors.length === 0;
  return {
    valid: clashFree && unresolvedCount === 0,
    clashFree,
    errors,
    unresolvedCount,
  };
}
