import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSubstitutes } from "./useSubstitutes";

vi.mock("@/lib/lessonDates", async (orig) => ({
  ...(await orig<typeof import("@/lib/lessonDates")>()),
  todayInSg: () => "2026-09-09",
}));

const h = vi.hoisted(() => {
  type Sessions = { data: { id: string; session_date: string }[]; error: null };
  const pending: { classId: string; resolve: (v: Sessions) => void }[] = [];
  type Term = { class_id: string; effective_from: string; paid_coach_id: string };
  const terms = { data: [] as Term[] | null, error: null as string | null };
  return { pending, assigned: null as Promise<null> | null, twins: false, terms, termsFor: [] as (string | undefined)[],
    rows: [] as { id: string; lesson_session_id: string; coach_id: string }[] };
});

beforeEach(() => {
  h.pending.length = 0;
  h.assigned = null;
  h.twins = false;
  h.terms = { data: [], error: null };
  h.termsFor.length = 0;
  h.rows = [];
});

const SENTINEL: Record<string, string> = { X: "2026-09-05", Y: "2026-09-06" };

vi.mock("../dao/substitutes.repo", () => ({
  loadPickerData: async () => ({
    classRows: [
      ...(h.twins ? ["A", "B"].map(id => ({
        id, title: "Squad", day_of_week: "friday", start_time: "09:00:00", coach_id: "k1", is_active: true, coaches: null,
      })) : []),
      { id: "X", title: "X", day_of_week: 1, coach_id: "k1", is_active: true, coaches: null },
      { id: "Y", title: "Y", day_of_week: 3, coach_id: "k1", is_active: true, coaches: null },
    ],
    coachRows: [{ id: "k2", profiles: { full_name: "Sub" } }],
    error: null,
  }),
  loadCoveredSessions: async () => ({ data: [], error: null }),
  loadCoachTerms: async (classId?: string) => { h.termsFor.push(classId); return classId ? h.terms : { data: [], error: null }; },
  loadMonthSessions: (classId: string) =>
    new Promise((resolve) => h.pending.push({ classId, resolve })),
  loadSessionCoaches: async () => ({ data: h.rows, error: null }),
  assignSessionCoach: async () => h.assigned,
  removeSessionCoach: async () => null,
}));

function settle(i: number) {
  const p = h.pending[i];
  p.resolve({ data: [{ id: `s-${p.classId}`, session_date: SENTINEL[p.classId] }], error: null });
}

async function openClass(r: { current: ReturnType<typeof useSubstitutes> }, id: string) {
  await waitFor(() => expect(r.current.classOptions.length).toBeGreaterThan(0));
  act(() => r.current.selectClass(id));
}

const dates = (r: { current: ReturnType<typeof useSubstitutes> }) =>
  r.current.lessons.map((l) => l.session_date);

describe("§7.133 — one generation counter covers the effect's load and reload()", () => {
  it("a post-save reload of class X that lands after the picker moved to Y never repaints X", async () => {
    const { result } = renderHook(() => useSubstitutes());
    await openClass(result, "X");
    await waitFor(() => expect(h.pending.length).toBe(1));
    await act(async () => settle(0));
    expect(dates(result)).toContain(SENTINEL.X);

    act(() => result.current.setPickedCoach("k2"));
    let assigning!: Promise<void>;
    act(() => {
      assigning = result.current.handleAssign("2026-09-14");
    });
    await waitFor(() => expect(h.pending.length).toBe(2));

    act(() => result.current.selectClass("Y"));
    await waitFor(() => expect(h.pending.length).toBe(3));
    expect(h.pending.map((p) => p.classId)).toEqual(["X", "X", "Y"]);

    await act(async () => settle(2));
    await act(async () => {
      settle(1);
      await assigning;
    });

    expect(dates(result)).toContain(SENTINEL.Y);
    expect(dates(result)).not.toContain(SENTINEL.X);
  });

  it("a save of class X that finishes after the picker moved to Y reloads Y, never X", async () => {
    let saved: (v: null) => void = () => {};
    h.assigned = new Promise((r) => { saved = r; });
    const { result } = renderHook(() => useSubstitutes());
    await openClass(result, "X");
    await waitFor(() => expect(h.pending.length).toBe(1));
    await act(async () => settle(0));

    act(() => result.current.setPickedCoach("k2"));
    let assigning!: Promise<void>;
    act(() => {
      assigning = result.current.handleAssign("2026-09-14");
    });
    act(() => result.current.selectClass("Y"));
    await waitFor(() => expect(h.pending.length).toBe(2));
    await act(async () => settle(1));

    await act(async () => saved(null));
    await waitFor(() => expect(h.pending.length).toBe(3));
    await act(async () => {
      settle(2);
      await assigning;
    });

    expect(h.pending.map((x) => x.classId)).toEqual(["X", "Y", "Y"]);
    expect(dates(result)).toContain(SENTINEL.Y);
    expect(dates(result)).not.toContain(SENTINEL.X);
  });
});

it("opens on every class, and assigning starts on the first class that can be told apart", async () => {
  h.twins = true;
  const { result } = renderHook(() => useSubstitutes());
  await waitFor(() => expect(result.current.assignFirst).toBeTruthy());
  expect(result.current.classId).toBe("");
  expect(h.pending).toEqual([]);
  act(() => result.current.assignFirst!());
  expect(result.current.classId).toBe("X");
  expect(result.current.month).toBe("2026-09");
  expect(result.current.classOptions.filter(c => c.ambiguous).map(c => c.id)).toEqual(["A", "B"]);
});

describe("a class handed from Sub (k2) to its coach today (k1) on 6 September", () => {
  const handover = [
    { class_id: "X", effective_from: "2026-01-01", paid_coach_id: "k2" },
    { class_id: "X", effective_from: "2026-09-06", paid_coach_id: "k1" },
  ];

  it("reads this class's coach dates and gives each lesson the coach it had then, and promises no marking-list move", async () => {
    h.terms = { data: handover, error: null };
    const { result } = renderHook(() => useSubstitutes());
    await openClass(result, "X");
    await waitFor(() => expect(h.pending.length).toBe(1));
    await act(async () => settle(0));
    expect(h.termsFor.filter(Boolean)).toEqual(["X"]);
    expect(result.current.lessons.find((l) => l.session_date === SENTINEL.X)?.class_coach).toEqual({ id: "k2", name: "Sub" });

    act(() => result.current.setPickedCoach("k1"));
    h.assigned = Promise.resolve(null);
    let assigning!: Promise<void>;
    act(() => { assigning = result.current.handleAssign(SENTINEL.X); });
    await waitFor(() => expect(h.pending.length).toBe(2));
    await act(async () => { settle(1); await assigning; });
    expect(result.current.message).toMatch(/is now teaching [^.]*\.$/);
  });

  it.each([
    ["k3", /^That coach is now teaching .* off Sub's\.$/],
    ["k2", /^Sub is still teaching [^.]*\.$/],
  ])("saving %s over the substitute Sub says what moved", async (picked, words) => {
    h.rows = [{ id: "r1", lesson_session_id: "s-X", coach_id: "k2" }];
    const { result } = renderHook(() => useSubstitutes());
    await openClass(result, "X");
    await waitFor(() => expect(h.pending.length).toBe(1));
    await act(async () => settle(0));
    act(() => result.current.setPickedCoach(picked));
    h.assigned = Promise.resolve(null);
    let assigning!: Promise<void>;
    act(() => { assigning = result.current.handleAssign(SENTINEL.X); });
    await waitFor(() => expect(h.pending.length).toBe(2));
    await act(async () => { settle(1); await assigning; });
    expect(result.current.message).toMatch(words);
  });

  it("shows no lessons, and says why, when the coach dates can't be read", async () => {
    h.terms = { data: null, error: "terms down" };
    const { result } = renderHook(() => useSubstitutes());
    await openClass(result, "X");
    await waitFor(() => expect(h.pending.length).toBe(1));
    await act(async () => settle(0));
    expect(result.current.loadError).toBe("terms down");
    expect(result.current.lessons).toEqual([]);
  });
});
