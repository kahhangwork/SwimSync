
import { describe, expect, it } from "vitest";
import { replacementOptions, toOverrideSessions } from "./coachesRows";
import type { CoachRow } from "../types";

describe("coaches domain — pure mapping", () => {
  const sessionId = "16800001-0000-4000-8000-000000000001";
  const otherSessionId = "16800001-0000-4000-8000-000000000002";
  const classId = "16800002-0000-4000-8000-000000000001";
  const otherClassId = "16800002-0000-4000-8000-000000000002";

  it("builds override sessions, flattening embeds and keeping only <= today", () => {
    const scData = [
      { lesson_sessions: { id: sessionId, class_id: classId, session_date: "2026-01-01", classes: { title: "Fish" } } },
      { lesson_sessions: [{ id: otherSessionId, class_id: otherClassId, session_date: "2999-01-01", classes: [{ title: "Future" }] }] },
    ];
    const out = toOverrideSessions(scData, "2026-06-01");
    expect(out).toEqual([{ id: sessionId, class_id: classId, title: "Fish", session_date: "2026-01-01" }]);
  });

  it("rejects an override with missing lesson details", () => {
    expect(() => toOverrideSessions([{ lesson_sessions: null }], "2026-06-01"))
      .toThrow(new Error("Lesson details are missing."));
  });

  it("rejects a dated override with no class ID", () => {
    const session = { id: sessionId, class_id: "", session_date: "2026-01-01", classes: null };
    expect(() => toOverrideSessions([{ lesson_sessions: session }], "2026-06-01"))
      .toThrow(new Error("Lesson details are missing."));
  });

  const lesson = { id: sessionId, class_id: classId, session_date: "2024-02-29", classes: null };

  it.each(["2000-02-29", "2024-02-29"])("accepts a leap day on the cutoff date %s", session_date => {
    expect(toOverrideSessions([{ lesson_sessions: [{ ...lesson, session_date }] }], session_date))
      .toEqual([{ id: sessionId, class_id: classId, session_date, title: "—" }]);
  });

  it.each([
    { session_date: "unknown" }, { session_date: "2025-02-29" }, { session_date: "1900-02-29" },
    { id: "" }, { id: "  " }, { class_id: "  " },
    { id: undefined }, { class_id: undefined },
    { id: "s1" }, { class_id: "cl1" }, { id: " " + sessionId }, { class_id: classId + " " },
  ])("rejects malformed override fields %j", patch => {
    const session = { ...lesson, ...patch } as typeof lesson;
    expect(() => toOverrideSessions([{ lesson_sessions: session }], "2026-06-01"))
      .toThrow(new Error("Lesson details are missing."));
  });

  it("rejects multiple embedded sessions for one override", () => {
    const embedded = [lesson, { ...lesson, id: otherSessionId }];
    expect(() => toOverrideSessions([{ lesson_sessions: embedded }], "2026-06-01"))
      .toThrow(new Error("Lesson details are missing."));
  });

  it("offers active OTHER coaches as replacements", () => {
    const coaches = [
      { id: "c1", disabled_at: null },
      { id: "c2", disabled_at: null },
      { id: "c3", disabled_at: "2026-01-01" },
    ] as CoachRow[];
    expect(replacementOptions(coaches, "c1").map((c) => c.id)).toEqual(["c2"]);
  });
});
