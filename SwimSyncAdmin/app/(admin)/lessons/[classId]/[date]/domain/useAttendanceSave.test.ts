import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { save } = vi.hoisted(() => ({
  save: { saveAdminAttendance: vi.fn() },
}));
const review = vi.hoisted(() => ({ enabled: false }));
vi.mock("@/components/LessonReview", () => ({ useLessonReview: () => review }));
vi.mock("../dao/lessonDetail.save", () => ({ supabaseSaveDeps: () => ({}) }));
vi.mock("./adminAttendanceSave", () => save);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useAttendanceSave test reached the real supabase client");
});

import { useAttendanceSave } from "./useAttendanceSave";
import type { ClassInfo } from "../types";

function setup(reload = vi.fn(), changes: Partial<Parameters<typeof useAttendanceSave>[0]> = {}) {
  const h = renderHook(() =>
    useAttendanceSave({
      classId: "c1",
      date: "2026-08-17",
      cls: { id: "c1" } as unknown as ClassInfo,
      actorId: "a1",
      sessionId: null,
      roster: [],
      labels: new Map(),
      notices: new Map(),
      fillsAbsent: true,
      refreshLesson: vi.fn(async () => null),
      draft: {},
      setDraft: vi.fn(),
      newRowsAllowed: true,
      reload,
      ...changes,
    })
  );
  return { ...h, reload };
}

beforeEach(() => {
  vi.clearAllMocks();
  review.enabled = false;
});

const holidayRows = [
  { studentId: "ava", name: "Ava", kind: "enrolled", bookingId: null, expected: true, prev: "holiday" },
  { studentId: "ben", name: "Ben", kind: "enrolled", bookingId: null, expected: true, prev: "absent" },
] satisfies Parameters<typeof useAttendanceSave>[0]["roster"];

it("Set all skips saved holidays and never sets a holiday in review mode", () => {
  review.enabled = true;
  const setDraft = vi.fn();
  const { result } = setup(vi.fn(), { roster: holidayRows, draft: { ava: "holiday", ben: "absent" }, setDraft });
  act(() => result.current.setAll("present"));
  expect(setDraft.mock.calls[0][0]({})).toEqual({ ben: "present" });
  act(() => result.current.setAll("holiday"));
  expect(setDraft).toHaveBeenCalledTimes(1);
});

it("ordinary saves exclude holidays and keep other changes", async () => {
  review.enabled = true;
  save.saveAdminAttendance.mockResolvedValue({ ok: true, sent: 1, emailed: false });
  const { result } = setup(vi.fn(), { roster: holidayRows, draft: { ava: "holiday", ben: "present" } });
  await act(() => result.current.doSave());
  expect(save.saveAdminAttendance.mock.calls[0][0].entries.map((entry: { studentId: string }) => entry.studentId)).toEqual(["ben"]);
});

it("a repeated attendance save starts only one write", async () => {
  review.enabled = true;
  save.saveAdminAttendance.mockResolvedValue({ ok: true, sent: 1, emailed: false });
  const { result, reload } = setup(vi.fn(), { roster: holidayRows, draft: { ava: "holiday", ben: "present" } });
  await act(async () => { await Promise.all([result.current.doSave(), result.current.doSave()]); });
  expect(save.saveAdminAttendance).toHaveBeenCalledTimes(1);
  expect(reload).toHaveBeenCalledTimes(1);
});

it("a stale holiday edit in either direction stops the batch without losing other changes", async () => {
  review.enabled = true;
  for (const draft of [{ ava: "present", ben: "present" }, { ava: "holiday", ben: "holiday" }] as const) {
    const { result, reload } = setup(vi.fn(), { roster: holidayRows, draft });
    await act(() => result.current.doSave());
    expect(save.saveAdminAttendance).not.toHaveBeenCalled();
    expect(result.current.saveMsg?.kind).toBe("error");
    expect(reload).not.toHaveBeenCalled();
  }
});

describe("useAttendanceSave — a failed save reloads only when the attendance is already committed", () => {
  it("a refused upsert shows the message and does not reload", async () => {
    save.saveAdminAttendance.mockResolvedValue({ ok: false, step: "upsert", message: "Lesson is locked (CN001)" });
    const { result, reload } = setup();
    await act(() => result.current.doSave());
    expect(save.saveAdminAttendance).toHaveBeenCalledTimes(1);
    expect(result.current.saving).toBe(false);
    expect(result.current.saveMsg).toEqual({ kind: "error", text: "Lesson is locked (CN001)" });
    expect(reload).not.toHaveBeenCalled();
  });

  it("something changed meanwhile but the page can't be read again: the database's words stay, and it says to reload", async () => {
    save.saveAdminAttendance.mockResolvedValue({ ok: false, step: "changed", code: "AN001", sessionId: "s1", message: "Ava changed." });
    const { result, reload } = setup();
    await act(() => result.current.doSave());
    expect(result.current.saveMsg).toEqual({ kind: "error", text: "Ava changed. This page could not update, so reload it first." });
    expect([result.current.saving, reload.mock.calls.length]).toEqual([false, 0]);
  });

  it("a failed audit write after the attendance committed shows the message and reloads once", async () => {
    save.saveAdminAttendance.mockResolvedValue({ ok: false, step: "audit", message: "Saved, but the audit row failed" });
    const { result, reload } = setup();
    await act(() => result.current.doSave());
    expect(result.current.saving).toBe(false);
    expect(result.current.saveMsg).toEqual({ kind: "error", text: "Saved, but the audit row failed" });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("a successful save reloads once", async () => {
    save.saveAdminAttendance.mockResolvedValue({ ok: true, sent: 2, emailed: false });
    const { result, reload } = setup();
    await act(() => result.current.doSave());
    expect(result.current.saveMsg).toEqual({ kind: "ok", text: "Saved 2 marks." });
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
