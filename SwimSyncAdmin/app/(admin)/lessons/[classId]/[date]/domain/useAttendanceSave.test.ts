import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { save } = vi.hoisted(() => ({
  save: { saveAdminAttendance: vi.fn() },
}));
vi.mock("../dao/lessonDetail.save", () => ({ supabaseSaveDeps: () => ({}) }));
vi.mock("./adminAttendanceSave", () => save);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useAttendanceSave test reached the real supabase client");
});

import { useAttendanceSave } from "./useAttendanceSave";
import type { ClassInfo } from "../types";

function setup(reload = vi.fn()) {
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
      refreshNotices: vi.fn(async () => null),
      refreshMarks: vi.fn(async () => null),
      draft: {},
      setDraft: vi.fn(),
      newRowsAllowed: true,
      reload,
    })
  );
  return { ...h, reload };
}

beforeEach(() => {
  vi.clearAllMocks();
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
