
import { describe, expect, it } from "vitest";
import { replacementOptions, toOverrideSessions } from "./coachesRows";
import type { CoachRow } from "../types";

describe("coaches domain — pure mapping", () => {
  it("builds override sessions, flattening embeds and keeping only <= today", () => {
    const scData = [
      { lesson_sessions: { id: "s1", class_id: "cl1", session_date: "2026-01-01", classes: { title: "Fish" } } },
      { lesson_sessions: [{ id: "s2", class_id: "cl2", session_date: "2999-01-01", classes: [{ title: "Future" }] }] },
    ];
    const out = toOverrideSessions(scData, "2026-06-01");
    expect(out).toEqual([{ id: "s1", class_id: "cl1", title: "Fish", session_date: "2026-01-01" }]);
  });

  it("rejects an override with missing lesson details", () => {
    expect(() => toOverrideSessions([{ lesson_sessions: null }], "2026-06-01"))
      .toThrow(new Error("Lesson details are missing."));
  });

  it("rejects a dated override with no class ID", () => {
    const session = { id: "s1", class_id: "", session_date: "2026-01-01", classes: null };
    expect(() => toOverrideSessions([{ lesson_sessions: session }], "2026-06-01"))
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
