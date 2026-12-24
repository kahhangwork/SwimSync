import { describe, expect, it } from "vitest";
import { historyLines, saveProblem, toTimeline, wordsProblem, type HistoryRow, type TimelineRow } from "./progressTimeline";

const TODAY = "2026-12-24";
const row = (over: Partial<TimelineRow>): TimelineRow => ({
  entry_key: "k", kind: "update", happened_on: "2026-10-26", is_mine: false, can_change: false, words: null, coach_name: null, update_id: null,
  update_status: null, update_version: null, original_words: null, grade_changes: null, from_level: null, to_level: null, level_move: null, ...over,
});
const update = { words: "Good kick.", coach_name: "Lee", update_id: "u1", update_status: "shared", update_version: 2 };

describe("toTimeline", () => {
  it("shows the coach's own words only when they differ from the shared ones", () => {
    const [same, different] = toTimeline([row({ ...update, original_words: "Good kick." }), row({ ...update, original_words: "good kik" })], TODAY);
    expect(same).toEqual({
      key: "k", look: "update", when: "26 Oct, Coach Lee", changes: [], update: { id: "u1", version: 2, status: "shared", words: "Good kick.", original: null },
    });
    expect(different.update?.original).toBe("good kik");
  });

  it("one assessment day is one entry, with a line for each skill", () => {
    const grade_changes = [{ skill: "Glide", from: "Developing", to: "Mastered" }, { skill: "Kick", from: null, to: "Developing" }, { skill: "Float", from: "Mastered", to: null }];
    const [entry] = toTimeline([row({ kind: "grades", happened_on: "2025-08-29", grade_changes })], TODAY);
    expect([entry.look, entry.when, entry.changes]).toEqual(["grade", "29 Aug 2025, Assessment", [
      { title: "Glide", detail: "Developing to Mastered" },
      { title: "Kick", detail: "First graded, Developing" },
      { title: "Float", detail: "Grade removed, was Mastered" },
    ]]);
  });

  it.each([
    ["up", "up", "Moved up to Dolphin", "From Seahorse"],
    ["down", "level", "Moved to Dolphin", "From Seahorse"],
    ["moved", "level", "Moved to Dolphin", "From Seahorse"],
    ["placed", "level", "Started in Dolphin", null],
    ["removed", "level", "No level now", "From Seahorse"],
    ["level_deleted", "level", "No level now", "Seahorse was deleted"],
    ["merge", "level", "Level is Dolphin", "Two records of this child were joined"],
  ])("a level change that is %s", (level_move, look, title, detail) => {
    const [entry] = toTimeline([row({ kind: "level", level_move, from_level: "Seahorse", to_level: "Dolphin" })], TODAY);
    expect([entry.look, entry.when, entry.changes]).toEqual([look, "26 Oct, School", [{ title, detail }]]);
  });
});

describe("historyLines", () => {
  const steps = (...rows: [string, string][]) =>
    historyLines(rows.map(([update_status, words], i): HistoryRow => ({
      update_version: i + 1, update_status, words, changed_by_name: "Mei", changed_at: "2026-12-23T16:30:00+00:00",
    })), TODAY).map((line) => [line.what, line.words]);

  it("says what each person did, and repeats the words only when they changed", () => {
    expect(steps(["waiting", "a"], ["waiting", "b"], ["shared", "c"], ["shared", "d"], ["taken_back", "d"], ["shared", "d"])).toEqual([
      ["Written", "a"], ["Words changed", "b"], ["Words changed and shared", "c"], ["Words changed", "d"], ["Taken back", null], ["Shared again", null],
    ]);
    expect(steps(["waiting", "a"], ["not_shared", "a"], ["shared", "b"])).toEqual([["Written", "a"], ["Not shared", null], ["Words changed and shared again", "b"]]);
    expect(steps(["waiting", "a"], ["shared", "a"], ["shared", "a"])).toEqual([["Written", "a"], ["Shared", null], ["Saved, same words", null]]);
    expect(steps(["shared", "a"])).toEqual([["Written and shared", "a"]]);
  });

  it("names who and the Singapore time, also when the person is gone", () => {
    const [line] = historyLines([{ update_version: 1, update_status: "waiting", words: "a", changed_by_name: null, changed_at: "2026-12-23T16:30:00+00:00" }], TODAY);
    expect(line.who).toBe("Someone who has left");
    expect(line.when.replace(/\s/g, " ")).toBe("24 Dec, 12:30 am");
  });
});

it("refuses empty and over-long words, and hides a technical message", () => {
  expect([wordsProblem(" "), wordsProblem("a".repeat(1000)), wordsProblem("a".repeat(1001))]).toEqual([
    "Write something first.", null, "Too long by 1. The most is 1,000 characters.",
  ]);
  expect([saveProblem({ code: "PU001", message: "Changed." }), saveProblem({ code: "", message: "TypeError" })]).toEqual([
    "Changed.", "Could not save this. Check your connection and try again.",
  ]);
});
