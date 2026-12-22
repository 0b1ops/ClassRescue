export type ResourceType = "faculty" | "room";

export type ClassGroup = "SY-A" | "SY-B";

export type EntryStatus = "ok" | "fixed" | "proposed_move" | "unresolved";

export interface DisruptionBlock {
  type: ResourceType;
  name: string;
  from: number; // inclusive 24-hour start (10, 11, 12)
  to: number;   // exclusive 24-hour end (11, 12, 13)
}

export interface RoomMeta {
  name: string;
  isLab: boolean;
}

export interface TimetableEntry {
  id: string;
  classGroup: ClassGroup;
  subject: string;
  isLab: boolean;
  period: number;
  teacher: string;
  room: string;
  originalPeriod: number;
  originalTeacher: string;
  originalRoom: string;
  previousPeriod?: number;
  previousTeacher?: string;
  previousRoom?: string;
  status: EntryStatus;
  reason?: string;
  brokeEarlierFix?: boolean;
}

export interface PendingMove {
  entryId: string;
  classGroup: ClassGroup;
  subject: string;
  fromPeriod: number;
  toPeriod: number;
  fromTeacher: string;
  toTeacher: string;
  fromRoom: string;
  toRoom: string;
  reason: string;
  brokeEarlierFix: boolean;
}

export interface CandidateEvaluation {
  kind: "teacher" | "room" | "slot";
  label: string;
  accepted: boolean;
  reason: string;
}

export interface RippleTrace {
  entryId: string;
  classLabel: string;
  originalSlot: string;
  outcome: "fixed" | "proposed_move" | "unresolved";
  chosenSummary: string;
  evaluations: CandidateEvaluation[];
}

export interface SolveResult {
  entries: TimetableEntry[];
  pendingMoves: PendingMove[];
  affectedEntryIds: string[];
  earlierFixBrokenIds: string[];
  summaryMessage: string;
  noClassesAffected: boolean;
  rippleTraces: RippleTrace[];
  validation: ValidationResult;
}

export interface ValidationResult {
  valid: boolean;
  clashFree: boolean;
  errors: string[];
  unresolvedCount: number;
}

export interface ParsedDisruptionResponse {
  blocks: DisruptionBlock[];
  question: string | null;
}

export interface HistorySnapshot {
  id: string;
  label: string;
  timestamp: string;
  entries: TimetableEntry[];
  blocks: DisruptionBlock[];
  pendingMoves: PendingMove[];
  summaryMessage: string;
  rippleTraces: RippleTrace[];
}
