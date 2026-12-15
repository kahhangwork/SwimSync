import {
  resolveSessionForDate,
  isShowingDate,
  type ResolvedSession,
} from "./attendanceSession";

const HELD_FOR_26TH: ResolvedSession = {
  date: "2026-07-26",
  sessionId: "b6288a37-a677-443f-9ccc-091ca89f7fc8",
};

describe("resolveSessionForDate", () => {
  it("refuses a session resolved for a DIFFERENT date", () => {
    expect(resolveSessionForDate(HELD_FOR_26TH, "2026-07-19")).toEqual({
      kind: "stale",
    });
  });

  it("never leaks the other date's id, whatever the caller does with it", () => {
    const r = resolveSessionForDate(HELD_FOR_26TH, "2026-07-19");
    expect(JSON.stringify(r)).not.toContain("b6288a37");
  });

  it("uses the session when it was resolved for this very date", () => {
    expect(resolveSessionForDate(HELD_FOR_26TH, "2026-07-26")).toEqual({
      kind: "use",
      sessionId: "b6288a37-a677-443f-9ccc-091ca89f7fc8",
    });
  });

  it("asks for a session to be created when this date resolved to none", () => {
    expect(
      resolveSessionForDate({ date: "2026-07-19", sessionId: null }, "2026-07-19")
    ).toEqual({ kind: "create" });
  });

  it("treats 'nothing resolved yet' as stale, not as create", () => {
    expect(resolveSessionForDate(null, "2026-07-19")).toEqual({ kind: "stale" });
  });
});

describe("isShowingDate", () => {
  it("is false while the screen still holds another lesson", () => {
    expect(isShowingDate(HELD_FOR_26TH, "2026-07-19")).toBe(false);
  });

  it("is false before anything has loaded", () => {
    expect(isShowingDate(null, "2026-07-19")).toBe(false);
  });

  it("is true once this date's data has landed", () => {
    expect(isShowingDate({ date: "2026-07-19", sessionId: null }, "2026-07-19")).toBe(
      true
    );
  });
});
