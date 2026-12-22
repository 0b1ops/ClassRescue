import type { RoomMeta, TimetableEntry } from "./types";

export const DAY_START = 10;
export const DAY_END = 13;
export const PERIODS = [10, 11, 12] as const;

export const FACULTY_LIST = ["Patil", "Joshi", "Deshmukh", "Kulkarni"] as const;

export const ROOM_LIST = ["301", "302", "303", "Lab 1", "Lab 2"] as const;

export const ROOM_INFO: Record<string, RoomMeta> = {
  "301": { name: "301", isLab: false },
  "302": { name: "302", isLab: false },
  "303": { name: "303", isLab: false },
  "Lab 1": { name: "Lab 1", isLab: true },
  "Lab 2": { name: "Lab 2", isLab: true },
};

/**
 * End-excluded free periods for each teacher.
 * A teacher is free ONLY in these periods (in addition to keeping an unmodified original class).
 */
export const FREE_TEACHER_PERIODS: Record<string, readonly number[]> = {
  Patil: [],
  Joshi: [10, 11],      // 10-12
  Deshmukh: [11, 12],  // 11-13
  Kulkarni: [12],      // 12-13
};

/**
 * End-excluded free periods for each room.
 * A room is free ONLY in these periods (in addition to keeping an unmodified original class).
 */
export const FREE_ROOM_PERIODS: Record<string, readonly number[]> = {
  "301": [],
  "302": [],
  "303": [10, 11, 12], // 10-13
  "Lab 1": [12],       // 12-13
  "Lab 2": [],
};

export function createInitialTimetable(): TimetableEntry[] {
  return [
    {
      id: "c1",
      classGroup: "SY-A",
      subject: "DSA",
      isLab: false,
      period: 10,
      teacher: "Patil",
      room: "301",
      originalPeriod: 10,
      originalTeacher: "Patil",
      originalRoom: "301",
      status: "ok",
    },
    {
      id: "c2",
      classGroup: "SY-A",
      subject: "DBMS Lab",
      isLab: true,
      period: 11,
      teacher: "Kulkarni",
      room: "Lab 2",
      originalPeriod: 11,
      originalTeacher: "Kulkarni",
      originalRoom: "Lab 2",
      status: "ok",
    },
    {
      id: "c3",
      classGroup: "SY-B",
      subject: "DSA",
      isLab: false,
      period: 11,
      teacher: "Patil",
      room: "302",
      originalPeriod: 11,
      originalTeacher: "Patil",
      originalRoom: "302",
      status: "ok",
    },
    {
      id: "c4",
      classGroup: "SY-B",
      subject: "Maths",
      isLab: false,
      period: 12,
      teacher: "Joshi",
      room: "302",
      originalPeriod: 12,
      originalTeacher: "Joshi",
      originalRoom: "302",
      status: "ok",
    },
  ];
}

export function formatPeriod(period: number): string {
  return `${period}:00–${period + 1}:00`;
}

export function formatRoomLabel(room: string): string {
  return room.startsWith("Lab") ? room : `Room ${room}`;
}
