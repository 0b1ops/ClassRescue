import test from "node:test";
import assert from "node:assert/strict";

import { buildChaosMatrix } from "../src/lib/chaos";
import { createInitialTimetable } from "../src/lib/data";
import { buildStudentNotice } from "../src/lib/notice";
import {
  mergeBlocks,
  precheckAmbiguousMessage,
  validateParsedDisruption,
} from "../src/lib/parser";
import { applyPendingMove, solveDisruption } from "../src/lib/solver";
import { validateTimetable } from "../src/lib/validate";
import type { DisruptionBlock } from "../src/lib/types";

test("Test 1: Patil sir is on leave after 11 -> only SY-B DSA changes (to Joshi)", () => {
  const initial = createInitialTimetable();
  const parsed = validateParsedDisruption({
    blocks: [{ type: "faculty", name: "Patil", from: 11, to: 13 }],
    question: null,
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const res = solveDisruption(initial, parsed.blocks);
  assert.equal(res.validation.valid, true);
  assert.equal(res.validation.clashFree, true);
  assert.equal(res.pendingMoves.length, 0);

  const byId = Object.fromEntries(res.entries.map((e) => [e.id, e]));
  // SY-A DSA at 10 stays Patil
  assert.equal(byId.c1.teacher, "Patil");
  assert.equal(byId.c1.period, 10);
  assert.equal(byId.c1.status, "ok");

  // SY-A DBMS Lab at 11 stays Kulkarni in Lab 2
  assert.equal(byId.c2.teacher, "Kulkarni");
  assert.equal(byId.c2.room, "Lab 2");
  assert.equal(byId.c2.status, "ok");

  // Only SY-B DSA changes -> Joshi (already teaches SY-B)
  assert.equal(byId.c3.teacher, "Joshi");
  assert.equal(byId.c3.period, 11);
  assert.equal(byId.c3.room, "302");
  assert.equal(byId.c3.status, "fixed");

  // SY-B Maths at 12 stays Joshi
  assert.equal(byId.c4.teacher, "Joshi");
  assert.equal(byId.c4.status, "ok");
});

test("Test 2: Patil sir won't be there post 11 -> same result", () => {
  const initial = createInitialTimetable();
  const parsed = validateParsedDisruption({
    blocks: [{ type: "faculty", name: "Patil", from: 11, to: 13 }],
    question: null,
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const res1 = solveDisruption(initial, parsed.blocks);
  // Also verify if repeated without resetting
  const merged = mergeBlocks(parsed.blocks, parsed.blocks);
  const res2 = solveDisruption(res1.entries, merged);

  assert.equal(res2.entries[2].teacher, "Joshi");
  assert.equal(res2.entries[0].teacher, "Patil");
  assert.equal(res2.validation.valid, true);
});

test("Test 3: Then Lab 2 PCs are down today -> offers SY-A lab at 12 in Lab 1 (applied only on Approve)", () => {
  const initial = createInitialTimetable();
  const blocksAfterPatil: DisruptionBlock[] = [
    { type: "faculty", name: "Patil", from: 11, to: 13 },
  ];
  const step1 = solveDisruption(initial, blocksAfterPatil);

  const labParsed = validateParsedDisruption({
    blocks: [{ type: "room", name: "Lab 2", from: 10, to: 13 }],
    question: null,
  });
  assert.equal(labParsed.ok, true);
  if (!labParsed.ok) return;

  const blocks = mergeBlocks(blocksAfterPatil, labParsed.blocks);
  const step3 = solveDisruption(step1.entries, blocks);

  assert.equal(step3.pendingMoves.length, 1);
  const move = step3.pendingMoves[0];
  assert.equal(move.entryId, "c2");
  assert.equal(move.fromPeriod, 11);
  assert.equal(move.toPeriod, 12);
  assert.equal(move.fromRoom, "Lab 2");
  assert.equal(move.toRoom, "Lab 1");
  assert.equal(move.toTeacher, "Kulkarni");

  // Before Approve: c2 is NOT moved yet!
  const c2BeforeApprove = step3.entries.find((e) => e.id === "c2")!;
  assert.equal(c2BeforeApprove.period, 11);
  assert.equal(c2BeforeApprove.room, "Lab 2");
  assert.equal(c2BeforeApprove.status, "proposed_move");

  // After Approve: c2 moves to 12 in Lab 1 and timetable validates cleanly
  const approved = applyPendingMove(step3.entries, move, blocks);
  assert.equal(approved.validation.valid, true);
  assert.equal(approved.validation.clashFree, true);
  const c2After = approved.entries.find((e) => e.id === "c2")!;
  assert.equal(c2After.period, 12);
  assert.equal(c2After.room, "Lab 1");
  assert.equal(c2After.status, "fixed");
});

test("Test 4: Approve, then Joshi is unavailable from 11 -> Deshmukh takes SY-B classes and earlier fix is flagged", () => {
  const initial = createInitialTimetable();
  const blocks1: DisruptionBlock[] = [
    { type: "faculty", name: "Patil", from: 11, to: 13 },
  ];
  const s1 = solveDisruption(initial, blocks1);
  const blocks3 = mergeBlocks(blocks1, [
    { type: "room", name: "Lab 2", from: 10, to: 13 },
  ]);
  const s3 = solveDisruption(s1.entries, blocks3);
  const approved = applyPendingMove(s3.entries, s3.pendingMoves[0], blocks3);

  const blocks4 = mergeBlocks(blocks3, [
    { type: "faculty", name: "Joshi", from: 11, to: 13 },
  ]);
  const s4 = solveDisruption(approved.entries, blocks4);

  assert.equal(s4.validation.valid, true);
  assert.equal(s4.validation.clashFree, true);
  assert.equal(s4.earlierFixBrokenIds.includes("c3"), true);
  assert.match(s4.summaryMessage, /Earlier fix no longer works/);

  const byId = Object.fromEntries(s4.entries.map((e) => [e.id, e]));
  assert.equal(byId.c1.teacher, "Patil");
  assert.equal(byId.c2.period, 12);
  assert.equal(byId.c2.room, "Lab 1");
  assert.equal(byId.c2.teacher, "Kulkarni");
  assert.equal(byId.c3.teacher, "Deshmukh");
  assert.equal(byId.c3.period, 11);
  assert.equal(byId.c3.brokeEarlierFix, true);
  assert.equal(byId.c4.teacher, "Deshmukh");
  assert.equal(byId.c4.period, 12);
});

test("Test 5: Reset, Room 302 is needed at 11 -> SY-B DSA moves to Room 303", () => {
  const initial = createInitialTimetable();
  const parsed = validateParsedDisruption({
    blocks: [{ type: "room", name: "Room 302", from: 11, to: 12 }],
    question: null,
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const res = solveDisruption(initial, parsed.blocks);
  assert.equal(res.validation.valid, true);
  assert.equal(res.pendingMoves.length, 0);

  const byId = Object.fromEntries(res.entries.map((e) => [e.id, e]));
  assert.equal(byId.c3.room, "303");
  assert.equal(byId.c3.period, 11);
  assert.equal(byId.c3.teacher, "Patil");
  assert.equal(byId.c3.status, "fixed");

  // 12:00 SY-B Maths in 302 is NOT affected at 11-12
  assert.equal(byId.c4.room, "302");
  assert.equal(byId.c4.status, "ok");
});

test("Test 6: Reset, Patil, Joshi and Deshmukh are absent from 11 -> SY-B DSA unresolved, Kulkarni takes SY-B Maths", () => {
  const initial = createInitialTimetable();
  const blocks: DisruptionBlock[] = [
    { type: "faculty", name: "Patil", from: 11, to: 13 },
    { type: "faculty", name: "Joshi", from: 11, to: 13 },
    { type: "faculty", name: "Deshmukh", from: 11, to: 13 },
  ];
  const res = solveDisruption(initial, blocks);

  const byId = Object.fromEntries(res.entries.map((e) => [e.id, e]));
  assert.equal(byId.c1.status, "ok");
  assert.equal(byId.c2.status, "ok");

  // SY-B DSA unresolved and keeps its time slot 11
  assert.equal(byId.c3.status, "unresolved");
  assert.equal(byId.c3.period, 11);
  assert.match(byId.c3.reason ?? "", /SY-B DSA/);

  // Kulkarni takes SY-B Maths at 12
  assert.equal(byId.c4.status, "fixed");
  assert.equal(byId.c4.teacher, "Kulkarni");
  assert.equal(byId.c4.period, 12);
  assert.equal(byId.c4.room, "302");

  // No double bookings in active scheduled classes
  assert.equal(res.validation.clashFree, true);
  assert.equal(res.validation.unresolvedCount, 1);
  assert.equal(res.validation.valid, false);
});

test("Test 7: Sir is not coming -> asks who and from when, changes nothing", () => {
  const question = precheckAmbiguousMessage("Sir is not coming");
  assert.ok(question);
  assert.match(question, /who|Patil/i);
  assert.match(question, /time|when/i);

  const parsedFallback = validateParsedDisruption({
    blocks: [{ type: "faculty", name: "Sir", from: 10, to: 13 }],
    question: null,
  });
  assert.equal(parsedFallback.ok, false);
});

test("validateTimetable rejects double-booked teacher, class, room, blocked resource, and lab outside a lab", () => {
  const base = createInitialTimetable();

  // 1. Double-booked teacher at 11
  const dblTeacher = createInitialTimetable();
  dblTeacher[2].teacher = "Kulkarni";
  assert.equal(validateTimetable(dblTeacher, []).clashFree, false);

  // 2. Double-booked class at 11
  const dblClass = createInitialTimetable();
  dblClass[2].classGroup = "SY-A";
  assert.equal(validateTimetable(dblClass, []).clashFree, false);

  // 3. Double-booked room at 11
  const dblRoom = createInitialTimetable();
  dblRoom[1].room = "302";
  assert.equal(validateTimetable(dblRoom, []).clashFree, false);

  // 4. Blocked resource
  assert.equal(
    validateTimetable(base, [{ type: "faculty", name: "Patil", from: 11, to: 13 }])
      .clashFree,
    false
  );
  assert.equal(
    validateTimetable(base, [{ type: "room", name: "Lab 2", from: 11, to: 12 }])
      .clashFree,
    false
  );

  // 5. Lab outside a lab
  const labInClassroom = createInitialTimetable();
  labInClassroom[1].room = "303";
  const labCheck = validateTimetable(labInClassroom, []);
  assert.equal(labCheck.clashFree, false);
  assert.ok(labCheck.errors.some((e) => e.includes("lab")));
});

test("Unaffected disruption says no classes affected and student notice builds cleanly", () => {
  const initial = createInitialTimetable();
  const res = solveDisruption(initial, [
    { type: "faculty", name: "Deshmukh", from: 10, to: 11 },
  ]);
  assert.equal(res.noClassesAffected, true);
  assert.equal(res.validation.valid, true);

  const notice = buildStudentNotice(res.entries, res.pendingMoves);
  assert.match(notice, /originally scheduled/);
});

test("Parser validation rejects unknown names and missing times", () => {
  const unknownName = validateParsedDisruption({
    blocks: [{ type: "faculty", name: "Sharma", from: 11, to: 13 }],
    question: null,
  });
  assert.equal(unknownName.ok, false);

  const missingTime = validateParsedDisruption({
    blocks: [{ type: "faculty", name: "Patil" }],
    question: null,
  });
  assert.equal(missingTime.ok, false);

  const normalized = validateParsedDisruption({
    blocks: [
      { type: "faculty", name: "patil sir", from: 11, to: 13 },
      { type: "room", name: "Room 302", from: 11, to: 12 },
    ],
    question: null,
  });
  assert.equal(normalized.ok, true);
  if (normalized.ok) {
    assert.equal(normalized.blocks[0].name, "Patil");
    assert.equal(normalized.blocks[1].name, "302");
  }
});

test("Chaos Mode simulates every resource x period deterministically with accurate outcomes", () => {
  const initial = createInitialTimetable();
  const matrix = buildChaosMatrix(initial, []);

  // 4 faculty + 5 rooms = 9 rows, 3 periods each
  assert.equal(matrix.length, 9);
  for (const row of matrix) {
    assert.equal(row.cells.length, 3);
  }

  const lab2Row = matrix.find((r) => r.type === "room" && r.name === "Lab 2")!;
  // Lab 2 at 11:00 needs a move to 12:00 in Lab 1 -> "move"
  assert.equal(lab2Row.cells[1].outcome, "move");
  // Lab 2 at 10:00 and 12:00 -> "unaffected"
  assert.equal(lab2Row.cells[0].outcome, "unaffected");
  assert.equal(lab2Row.cells[2].outcome, "unaffected");

  const patilRow = matrix.find((r) => r.type === "faculty" && r.name === "Patil")!;
  // Patil at 10 and 11 -> "fixed"
  assert.equal(patilRow.cells[0].outcome, "fixed");
  assert.equal(patilRow.cells[1].outcome, "fixed");
  assert.equal(patilRow.cells[2].outcome, "unaffected");

  // If Room 303 is already blocked, blocking Room 302 at 11 becomes "unresolved"
  const matrixWith303Blocked = buildChaosMatrix(initial, [
    { type: "room", name: "303", from: 10, to: 13 },
  ]);
  const r302 = matrixWith303Blocked.find(
    (r) => r.type === "room" && r.name === "302"
  )!;
  assert.equal(r302.cells[1].outcome, "unresolved");
});

test("Ripple traces capture real candidate rejections", () => {
  const initial = createInitialTimetable();
  const res = solveDisruption(initial, [
    { type: "faculty", name: "Patil", from: 11, to: 13 },
  ]);
  assert.equal(res.rippleTraces.length, 1);
  const trace = res.rippleTraces[0];
  assert.equal(trace.outcome, "fixed");
  const joshiEval = trace.evaluations.find((e) => e.label === "Joshi");
  const kulkarniEval = trace.evaluations.find((e) => e.label === "Kulkarni");
  assert.equal(joshiEval?.accepted, true);
  assert.equal(kulkarniEval?.accepted, false);
  assert.match(kulkarniEval?.reason ?? "", /DBMS Lab/);
});
