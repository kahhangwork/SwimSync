import { describe, expect, it } from "vitest";
import type { CoachTermRow, CoveredSessionRow } from "../dao/substitutes.repo";
import { coveredLessons } from "./coveredLessons";

const names = new Map([["lead", "Lead"], ["new", "New lead"], ["sub", "Sam"]]);
const terms: CoachTermRow[] = [
  { class_id: "c1", effective_from: "2026-01-01", paid_coach_id: "lead" },
  { class_id: "c1", effective_from: "2026-09-15", paid_coach_id: "new" },
  { class_id: "c2", effective_from: "2026-01-01", paid_coach_id: "sub" },
];
const session = (id: string, session_date: string, coach_id: string, patch: Partial<CoveredSessionRow> = {}): CoveredSessionRow => ({
  id, session_date, class_id: "c1", cancelled_at: null,
  classes: { title: "Squad", colour: "teal", day_of_week: "monday" },
  session_coaches: { coach_id }, ...patch,
});
const ids = (...sessions: CoveredSessionRow[]) => coveredLessons(sessions, terms, names).map(l => l.id);

describe("coveredLessons", () => {
  it("names the class, both coaches and an extra lesson", () => {
    expect(coveredLessons([session("a", "2026-09-07", "sub"), session("b", "2026-09-08", "sub")], terms, names)).toEqual([
      { id: "a", class_id: "c1", class_title: "Squad", class_colour: "teal", session_date: "2026-09-07", off_pattern: false, class_coach: "Lead", coach: "Sam" },
      { id: "b", class_id: "c1", class_title: "Squad", class_colour: "teal", session_date: "2026-09-08", off_pattern: true, class_coach: "Lead", coach: "Sam" },
    ]);
  });

  it("leaves out a substitute who is the class coach on that date", () => {
    expect(ids(session("a", "2026-09-07", "lead"), session("b", "2026-09-07", "sub", { class_id: "c2" }))).toEqual([]);
  });

  it("judges a lesson by the coach of its date, not the coach of today", () => {
    expect(ids(session("before", "2026-09-07", "new"), session("after", "2026-09-21", "new"))).toEqual(["before"]);
    expect(ids(session("before", "2026-09-07", "lead"), session("after", "2026-09-21", "lead"))).toEqual(["after"]);
    expect(coveredLessons([session("after", "2026-09-21", "lead")], terms, names)[0].class_coach).toBe("New lead");
  });

  it("leaves out a cancelled lesson", () => {
    expect(ids(session("a", "2026-09-07", "sub", { cancelled_at: "2026-09-06T00:00:00Z" }))).toEqual([]);
  });

  it("shows a coach it can't name, and a class with no coach on that date", () => {
    expect(coveredLessons([session("a", "2026-09-07", "gone")], terms, names)[0]).toMatchObject({ coach: "Unknown coach", class_coach: "Lead" });
    expect(coveredLessons([session("a", "2025-09-07", "sub")], terms, names)[0].class_coach).toBe("—");
  });
});
