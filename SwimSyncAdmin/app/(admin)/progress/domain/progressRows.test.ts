import { describe, expect, it } from "vitest";
import type { OverdueRow, ReviewRow } from "../types";
import { coachTitle, dayLabel, groupByCoach, lateLabel, reviewCards, saveProblem, wordsProblem, writtenLabel } from "./progressRows";

const row = (id: string, version = 1, words = `words ${id}`): ReviewRow => ({
  update_id: id, update_version: version, student_id: `s-${id}`, student_name: `Child ${id}`, coach_name: "Lee", words,
  written_at: `2026-12-2${id}T02:00:00+00:00`,
});

it.each([[0, "Due today"], [1, "1 day late"], [2, "2 days late"], [13, "13 days late"], [14, "2 weeks late"], [20, "2 weeks late"], [28, "4 weeks late"]])(
  "%i days reads %s", (days, words) => expect(lateLabel(days)).toBe(words));

it("dates are Singapore days, with the year only when it is not this one", () => {
  expect(writtenLabel("2026-12-23T16:30:00+00:00", "2026-12-24")).toBe("24 Dec");
  expect(dayLabel("2025-09-02", "2026-12-24")).toBe("2 Sept 2025");
});

it("a coach is titled once", () => {
  expect([coachTitle("Lee"), coachTitle("Coach Lee"), coachTitle(" ")]).toEqual(["Coach Lee", "Coach Lee", "Coach"]);
});

it("two coaches who share a name keep their own children, in the order the database gave", () => {
  const late = (student: string, coach: string): OverdueRow => ({
    student_id: student, student_name: student, coach_id: coach, coach_name: "Lee", last_update_on: null, due_on: "2026-12-01", days_late: 23,
  });
  expect(groupByCoach([late("a", "c1"), late("b", "c1"), late("c", "c2")]).map((g) => [g.key, g.coach, g.rows.map((r) => r.student_id)])).toEqual([
    ["c1", "Coach Lee", ["a", "b"]], ["c2", "Coach Lee", ["c"]],
  ]);
});

it("words are refused when empty or over 1,000 characters, counting an emoji once and ignoring spaces around them", () => {
  expect(wordsProblem(" \n")).toBe("Write something first.");
  expect(wordsProblem(` ${"a".repeat(999)}\u{1F3CA} `)).toBeNull();
  expect(wordsProblem("a".repeat(1001))).toBe("Too long by 1. The most is 1,000 characters.");
});

it("shows the database's own message only when it was written for people", () => {
  expect(["PU001", "42501", "23514"].map((code) => saveProblem({ code, message: "Said." }))).toEqual(["Said.", "Said.", "Said."]);
  const lost = "Could not save this. Check your connection and try again.";
  expect([saveProblem({ code: "", message: "TypeError: Failed to fetch" }), saveProblem({ code: "XX000", message: "x" }), saveProblem(null)]).toEqual([lost, lost, lost]);
});

describe("reviewCards", () => {
  it("shows the coach's words until something is typed", () => {
    expect(reviewCards([row("1"), row("2")], { "2": { row: row("2"), words: "typed" } }).map((c) => [c.id, c.words, c.state])).toEqual([
      ["1", "words 1", "open"], ["2", "typed", "open"],
    ]);
  });

  it("keeps typed words when the coach changes theirs, and carries the new version and words", () => {
    const [card] = reviewCards([row("1", 2, "new")], { "1": { row: row("1", 1, "old"), words: "typed" } });
    expect([card.state, card.words, card.row.words, card.row.update_version]).toEqual(["changed", "typed", "new", 2]);
  });

  it("keeps typed words in their place when the update is no longer waiting", () => {
    expect(reviewCards([row("1"), row("3")], { "2": { row: row("2"), words: "typed" } }).map((c) => [c.id, c.state, c.words])).toEqual([
      ["1", "open", "words 1"], ["2", "gone", "typed"], ["3", "open", "words 3"],
    ]);
  });
});
