import { DAY_END, DAY_START, FACULTY_LIST, ROOM_LIST } from "./data";
import type { DisruptionBlock, ParsedDisruptionResponse } from "./types";

export type ValidationParseResult =
  | { ok: true; blocks: DisruptionBlock[] }
  | { ok: false; question: string };

function normalizeFacultyName(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/\b(prof|professor|dr|sir|madam|ma'am|mam)\b\.?/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  if (!cleaned) return null;
  for (const name of FACULTY_LIST) {
    if (name.toLowerCase() === cleaned) {
      return name;
    }
  }
  return null;
}

function normalizeRoomName(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^room\s+/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  if (!cleaned) return null;

  for (const room of ROOM_LIST) {
    if (room.toLowerCase() === cleaned) {
      return room;
    }
    if (room.toLowerCase().replace(/\s+/g, "") === cleaned.replace(/\s+/g, "")) {
      return room;
    }
  }
  return null;
}

/**
 * Code-side strict validator for the AI parser JSON output.
 * Unknown name, missing/invalid time, or unclear "sir" -> returns one question and changes nothing.
 */
export function validateParsedDisruption(raw: unknown): ValidationParseResult {
  if (!raw || typeof raw !== "object") {
    return {
      ok: false,
      question:
        "Which teacher or room is unavailable, and for which hours (between 10 and 13)?",
    };
  }

  const obj = raw as Partial<ParsedDisruptionResponse>;

  if (typeof obj.question === "string" && obj.question.trim().length > 0) {
    return { ok: false, question: obj.question.trim() };
  }

  if (!Array.isArray(obj.blocks) || obj.blocks.length === 0) {
    return {
      ok: false,
      question:
        "Which faculty member or room is unavailable, and from what time (for example, Patil from 11)?",
    };
  }

  const validatedBlocks: DisruptionBlock[] = [];

  for (const item of obj.blocks) {
    if (!item || typeof item !== "object") {
      return {
        ok: false,
        question:
          "Please clarify who or which room is unavailable and the hours (10 to 13).",
      };
    }

    const rawType = (item as { type?: unknown }).type;
    const rawName = (item as { name?: unknown }).name;
    const rawFrom = (item as { from?: unknown }).from;
    const rawTo = (item as { to?: unknown }).to;

    if (typeof rawName !== "string" || rawName.trim().length === 0) {
      return {
        ok: false,
        question:
          "Who or which room is unavailable, and from what time (10 to 13)?",
      };
    }

    let resolvedType: "faculty" | "room" | null = null;
    let resolvedName: string | null = null;

    if (rawType === "faculty") {
      resolvedName = normalizeFacultyName(rawName);
      if (resolvedName) resolvedType = "faculty";
    } else if (rawType === "room") {
      resolvedName = normalizeRoomName(rawName);
      if (resolvedName) resolvedType = "room";
    } else {
      // Attempt inference if type wasn't exact
      resolvedName = normalizeFacultyName(rawName);
      if (resolvedName) {
        resolvedType = "faculty";
      } else {
        resolvedName = normalizeRoomName(rawName);
        if (resolvedName) resolvedType = "room";
      }
    }

    if (!resolvedType || !resolvedName) {
      return {
        ok: false,
        question: `I don't recognize "${rawName.trim()}" in today's schedule. Which teacher (${FACULTY_LIST.join(", ")}) or room (${ROOM_LIST.join(", ")}) is unavailable?`,
      };
    }

    const fromNum = typeof rawFrom === "number" ? rawFrom : Number.NaN;
    const toNum = typeof rawTo === "number" ? rawTo : Number.NaN;

    if (
      !Number.isInteger(fromNum) ||
      !Number.isInteger(toNum) ||
      fromNum < DAY_START ||
      toNum > DAY_END ||
      fromNum >= toNum
    ) {
      return {
        ok: false,
        question: `From what time is ${resolvedName} unavailable today (hours are 10 to 13, e.g. "from 11" or "at 11")?`,
      };
    }

    validatedBlocks.push({
      type: resolvedType,
      name: resolvedName,
      from: fromNum,
      to: toNum,
    });
  }

  return { ok: true, blocks: validatedBlocks };
}

/**
 * Deterministic pre-check for blatantly ambiguous inputs like "Sir is not coming"
 * or empty messages, ensuring zero false edits even before or alongside AI.
 */
export function precheckAmbiguousMessage(message: string): string | null {
  const trimmed = message.trim();
  if (!trimmed) {
    return "Please describe what changed (for example, \"Patil sir is on leave after 11\").";
  }

  const lower = trimmed.toLowerCase();
  const mentionsKnownFaculty = FACULTY_LIST.some((f) =>
    new RegExp(`\\b${f.toLowerCase()}\\b`).test(lower)
  );
  const mentionsKnownRoom =
    /\b(301|302|303)\b/.test(lower) || /\blab\s*[12]\b/i.test(lower);

  const hasTimeHint =
    /\b(10|11|12|13)\b/.test(lower) ||
    /\b(today|all day|full day|whole day|morning)\b/.test(lower);

  if (
    !mentionsKnownFaculty &&
    !mentionsKnownRoom &&
    /\b(sir|madam|mam|teacher|faculty|prof|professor|room|lab)\b/.test(lower)
  ) {
    if (!hasTimeHint) {
      return "Who is unavailable (Patil, Joshi, Deshmukh, or Kulkarni) and from what time?";
    }
    return `Which faculty member or room is unavailable (${FACULTY_LIST.join(", ")} or ${ROOM_LIST.join(", ")})?`;
  }

  return null;
}

export function mergeBlocks(
  existing: DisruptionBlock[],
  incoming: DisruptionBlock[]
): DisruptionBlock[] {
  const combined = [...existing];
  for (const b of incoming) {
    const duplicate = combined.some(
      (e) =>
        e.type === b.type &&
        e.name === b.name &&
        e.from === b.from &&
        e.to === b.to
    );
    if (!duplicate) {
      combined.push(b);
    }
  }
  return combined;
}
