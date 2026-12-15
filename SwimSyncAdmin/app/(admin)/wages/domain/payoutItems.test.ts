import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildLessonLines,
  summarisePayout,
  grossMatchesItems,
  type PayoutItem,
  type PayoutSummary,
  type SessionRosterRow,
} from "./payoutItems";

const A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const T = "tttttttt-tttt-tttt-tttt-tttttttttttt";

function item(over: Partial<PayoutItem> & { id: string }): PayoutItem {
  return {
    lesson_session_id: "s1",
    class_title: "Tuesday Beginners",
    session_date: "2026-07-14",
    basis: "duration",
    minutes: 60,
    amount: 50,
    is_adjustment: false,
    original_period: null,
    ...over,
  };
}

describe("buildLessonLines — a lesson is a SET of items", () => {
  it("sums the base item and its adjustment into one lesson line", () => {
    const lines = buildLessonLines(
      [
        item({ id: "i1", amount: 50 }),
        item({
          id: "i2",
          amount: -10,
          is_adjustment: true,
          original_period: "2026-06",
        }),
      ],
      [],
      A
    );

    expect(lines).toHaveLength(1);
    expect(lines[0].amount).toBe(40);
    expect(lines[0].items).toHaveLength(2);
    expect(lines[0].hasAdjustment).toBe(true);
    expect(lines[0].adjustedPeriods).toEqual(["2026-06"]);
  });

  it("counts DISTINCT lessons, never items", () => {
    const lines = buildLessonLines(
      [
        item({ id: "i1" }),
        item({ id: "i2", is_adjustment: true, amount: -50 }),
      ],
      [],
      A
    );
    expect(summarisePayout(lines).lessons).toBe(1);
  });

  it("does NOT count a clawback-only line as a lesson taught", () => {
    const lines = buildLessonLines(
      [
        item({
          id: "i1",
          amount: -50,
          is_adjustment: true,
          original_period: "2026-07",
        }),
      ],
      [{ lesson_session_id: "s1", coach_id: B }],
      A
    );
    expect(summarisePayout(lines).lessons).toBe(0);
    expect(summarisePayout(lines).itemTotal).toBe(-50);
  });

  it("groups by lesson id, not by the class title snapshot", () => {
    const lines = buildLessonLines(
      [
        item({ id: "i1", lesson_session_id: "s1", session_date: "2026-07-07" }),
        item({ id: "i2", lesson_session_id: "s2", session_date: "2026-07-14" }),
      ],
      [],
      A
    );
    expect(lines).toHaveLength(2);
  });

  it("orders lessons by date so a month reads as a diary", () => {
    const lines = buildLessonLines(
      [
        item({ id: "i1", lesson_session_id: "s2", session_date: "2026-07-21" }),
        item({ id: "i2", lesson_session_id: "s1", session_date: "2026-07-07" }),
      ],
      [],
      A
    );
    expect(lines.map((l) => l.session_date)).toEqual([
      "2026-07-07",
      "2026-07-21",
    ]);
  });

  it("keeps the arithmetic in cents", () => {
    const lines = buildLessonLines(
      [
        item({ id: "i1", amount: 0.1 }),
        item({ id: "i2", amount: 0.2, is_adjustment: true }),
      ],
      [],
      A
    );
    expect(lines[0].amount).toBe(0.3);
  });
});

describe("buildLessonLines — the cover is a visible decision", () => {
  const covered: SessionRosterRow[] = [
    { lesson_session_id: "s1", coach_id: B },
  ];
  const tShadowed = new Set(["s1"]);

  it("labels the substitute's own line as assigned", () => {
    const lines = buildLessonLines([item({ id: "i1" })], covered, B);
    expect(lines[0].kind).toBe("assigned");
  });

  it("labels the trainee's line as a shadow, from the CLASS assignment", () => {
    const lines = buildLessonLines(
      [item({ id: "i1", amount: 20 })],
      covered,
      T,
      tShadowed
    );
    expect(lines[0].kind).toBe("shadow");
  });

  it("SUBSTITUTE BEATS SHADOW when one coach is both", () => {
    const lines = buildLessonLines(
      [item({ id: "i1", amount: 25 })],
      [{ lesson_session_id: "s1", coach_id: T }],
      T,
      tShadowed
    );
    expect(lines[0].kind).toBe("assigned");
  });

  it("labels the REPLACED coach's clawback as reassigned", () => {
    const lines = buildLessonLines(
      [
        item({
          id: "i1",
          amount: -50,
          is_adjustment: true,
          original_period: "2026-07",
        }),
      ],
      covered,
      A
    );
    expect(lines[0].kind).toBe("reassigned");
    expect(lines[0].amount).toBe(-50);
  });

  it("still labels a clawback after the cover has been CLEARED", () => {
    const lines = buildLessonLines(
      [
        item({
          id: "i1",
          amount: -50,
          is_adjustment: true,
          original_period: "2026-07",
        }),
      ],
      [],
      A
    );
    expect(lines[0].kind).toBe("corrected");
  });

  it("does not call a normally-corrected lesson a bare correction", () => {
    const lines = buildLessonLines(
      [
        item({ id: "i1", amount: 50 }),
        item({ id: "i2", amount: -5, is_adjustment: true, original_period: "2026-06" }),
      ],
      [],
      A
    );
    expect(lines[0].kind).toBe("ordinary");
  });

  it("leaves an untouched lesson unlabelled", () => {
    const lines = buildLessonLines([item({ id: "i1" })], [], A);
    expect(lines[0].kind).toBe("ordinary");
  });

  it("does not leak another lesson's roster onto this one", () => {
    const lines = buildLessonLines(
      [item({ id: "i1", lesson_session_id: "s9" })],
      covered,
      B
    );
    expect(lines[0].kind).toBe("ordinary");
  });

  it("does not call a lesson reassigned merely because somebody shadows it", () => {
    const lines = buildLessonLines([item({ id: "i1" })], [], A, new Set());
    expect(lines[0].kind).toBe("ordinary");
  });
});

describe("buildLessonLines — adjustedPeriods", () => {
  it("dedupes, sorts and drops nulls across several corrections", () => {
    const lines = buildLessonLines(
      [
        item({ id: "i1", amount: -5, is_adjustment: true, original_period: "2026-07" }),
        item({ id: "i2", amount: -5, is_adjustment: true, original_period: "2026-06" }),
        item({ id: "i3", amount: -5, is_adjustment: true, original_period: "2026-07" }),
        item({ id: "i4", amount: -5, is_adjustment: true, original_period: null }),
      ],
      [],
      A
    );
    expect(lines[0].adjustedPeriods).toEqual(["2026-06", "2026-07"]);
  });

  it("is empty when nothing is a correction", () => {
    const lines = buildLessonLines([item({ id: "i1" })], [], A);
    expect(lines[0].adjustedPeriods).toEqual([]);
    expect(lines[0].hasAdjustment).toBe(false);
  });
});

describe("summarisePayout", () => {
  it("separates the adjustment part from the total", () => {
    const lines = buildLessonLines(
      [
        item({ id: "i1", lesson_session_id: "s1", amount: 50 }),
        item({
          id: "i2",
          lesson_session_id: "s2",
          session_date: "2026-07-21",
          amount: -40,
          is_adjustment: true,
          original_period: "2026-06",
        }),
      ],
      [],
      A
    );
    expect(summarisePayout(lines)).toEqual({
      lessons: 1,
      itemTotal: 10,
      adjustmentTotal: -40,
    });
  });

  it("is zero-everything for a payout with no items", () => {
    expect(summarisePayout([])).toEqual({
      lessons: 0,
      itemTotal: 0,
      adjustmentTotal: 0,
    });
  });
});

describe("grossMatchesItems", () => {
  const lines = buildLessonLines([item({ id: "i1", amount: 50 })], [], A);

  it("agrees when the breakdown adds up to the stored gross", () => {
    expect(grossMatchesItems(50, summarisePayout(lines))).toBe(true);
  });

  it("disagrees when it does not — the stored gross is what gets PAID", () => {
    expect(grossMatchesItems(150, summarisePayout(lines))).toBe(false);
  });

  it("does not invent a discrepancy out of a float artefact", () => {
    const artefact: PayoutSummary = {
      lessons: 2,
      itemTotal: 0.1 + 0.2,
      adjustmentTotal: 0,
    };
    expect(artefact.itemTotal).not.toBe(0.3);
    expect(grossMatchesItems(0.3, artefact)).toBe(true);
  });

  it("still catches a discrepancy a cent wide", () => {
    const summary: PayoutSummary = {
      lessons: 1,
      itemTotal: 50.0,
      adjustmentTotal: 0,
    };
    expect(grossMatchesItems(50.01, summary)).toBe(false);
  });
});

describe("buildLessonLines — labels come from the roster, never the class's current coach", () => {
  const ownedByA = (over: Partial<PayoutItem> & { id: string }) =>
    ({ ...item(over), classes: { coach_id: A }, lesson_sessions: { classes: { coach_id: A } } }) as PayoutItem;

  it("a class now owned by this coach is still unlabelled when no roster row names them", () => {
    const [line] = buildLessonLines([ownedByA({ id: "i1" })], [], A);
    expect(line.kind).toBe("ordinary");
  });

  it("a class now owned by this coach is still reassigned when the roster names a substitute", () => {
    const [line] = buildLessonLines(
      [ownedByA({ id: "i1", amount: -50, is_adjustment: true, original_period: "2026-07" })],
      [{ lesson_session_id: "s1", coach_id: B }],
      A,
    );
    expect(line.kind).toBe("reassigned");
  });

  it("payoutItems.ts code mentions no classes embed and reads coach_id only off roster rows", () => {
    const code = readFileSync(join(__dirname, "payoutItems.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/\bclasses\b/);
    expect(code.match(/[\w.?]*coach_id/g)).toEqual(["coach_id", "r.coach_id"]);
  });
});
