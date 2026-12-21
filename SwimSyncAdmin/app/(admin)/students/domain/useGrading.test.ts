import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useGrading } from "./useGrading";
import type { StudentRow } from "../types";

const { answers } = vi.hoisted(() => ({ answers: {} as Record<string, (data: unknown) => void> }));
vi.mock("../dao/students.repo", () => ({
  upsertGrades: vi.fn(), clearGrade: vi.fn(), updateStudentLevel: vi.fn(),
  fetchLevelsWithSkills: async () => ({ data: [] }),
  fetchGradeScale: async () => ({ data: [] }),
  fetchSkillProgress: (id: string) => new Promise(resolve => { answers[id] = resolve; }),
}));

it("keeps the displayed roster bound to the latest child after reopening", async () => {
  const { result } = renderHook(() => useGrading(vi.fn()));
  const student = (id: string) => ({ id, full_name: id, level_id: null }) as StudentRow;
  act(() => { void result.current.openGrading(student("first")); });
  act(() => result.current.closeGrading());
  act(() => { void result.current.openGrading(student("second")); });
  await act(async () => answers.second({ data: [] }));
  await act(async () => answers.first({ data: [] }));
  expect(result.current.gradingFor?.id).toBe("second");
  expect(result.current.gradeRoster[0].id).toBe("second");
});

it("reports promotion when the new level cannot be loaded", async () => {
  const reload = vi.fn();
  const { result } = renderHook(() => useGrading(reload));
  const child = { id: "one", full_name: "Child", level_id: "before" } as StudentRow;
  act(() => { void result.current.openGrading(child); });
  await act(async () => answers.one({ data: [] }));
  act(() => { void result.current.openGrading(child, "Promotion saved.", "after"); });
  await act(async () => answers.one({ error: { message: "offline" } }));
  expect(result.current.gradeError).toContain("Promotion saved.");
  expect(result.current.gradingFor?.level_id).toBe("after");
  expect(reload).toHaveBeenCalledOnce();
});

it("a late save after dismissal cannot invalidate the next child loading", async () => {
  const { result } = renderHook(() => useGrading(vi.fn()));
  const child = { id: "old", full_name: "Old", level_id: null } as StudentRow;
  act(() => { void result.current.openGrading(child); });
  await act(async () => answers.old({ data: [] }));
  const late = result.current.openGrading;
  act(() => result.current.closeGrading());
  act(() => { void result.current.openGrading({ ...child, id: "new" }); });
  act(() => { void late(child, "Promotion saved.", "after"); });
  await act(async () => answers.new({ data: [] }));
  expect(result.current.gradeLoading).toBe(false);
  expect(result.current.gradeRoster[0].id).toBe("new");
});

it("holds the student level lock until the refresh settles", async () => {
  const { updateStudentLevel } = await import("../dao/students.repo");
  vi.mocked(updateStudentLevel).mockResolvedValueOnce({ error: null });
  let done!: () => void;
  const refresh = new Promise<void>(resolve => { done = resolve; });
  const { result } = renderHook(() => useGrading(() => refresh));
  const child = { id: "child", level_id: "old" } as StudentRow;
  let saving!: Promise<void>;
  await act(async () => { saving = result.current.setLevel(child, "next"); });
  expect(updateStudentLevel).toHaveBeenCalledWith("child", "next", "old");
  expect(result.current.savingLevelFor).toBe("child");
  await act(async () => { done(); await saving; });
  expect(result.current.savingLevelFor).toBeNull();
});
