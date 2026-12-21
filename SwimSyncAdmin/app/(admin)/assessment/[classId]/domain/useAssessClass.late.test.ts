import { it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { params, answers } = vi.hoisted(() => ({
  params: { classId: "A" },
  answers: {} as Record<string, (v: unknown) => void>,
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ ...params }), useSearchParams: () => new URLSearchParams() }));
vi.mock("../dao/assessClass.repo", () => ({
  loadClass: (id: string) => new Promise((r) => { answers[id] = r; }),
  loadLevels: async () => ({ data: [], error: null }),
  loadGradeScale: async () => ({ data: [], error: null }),
  loadEnrolments: async (id: string) => ({ data: id === "allowed" ? [{ students: { id: "child", full_name: "Child", level_id: null } }] : [], error: null }),
  loadProgress: async () => ({ data: [], error: null }),
  upsertGrades: vi.fn(),
  clearGrade: vi.fn(),
  promoteStudent: vi.fn(),
}));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

import { useAssessClass } from "./useAssessClass";

it("a late answer for the previous class is ignored", async () => {
  params.classId = "A";
  const { result, rerender } = renderHook(() => useAssessClass());
  params.classId = "B";
  rerender();
  const row = (title: string) => ({ data: { title, locations: null }, error: null });
  await act(async () => answers.B(row("Class B")));
  await act(async () => answers.A(row("Class A")));
  expect(result.current.info?.title).toBe("Class B");
  expect(result.current.loadedFor).toBe("B");
});

it("never exposes the previous class after a denied navigation", async () => {
  params.classId = "allowed";
  const { result, rerender } = renderHook(() => useAssessClass());
  await act(async () => answers.allowed({ data: { title: "Allowed", locations: null }, error: null }));
  expect(result.current.info?.title).toBe("Allowed");
  expect(result.current.roster).toHaveLength(1);
  params.classId = "denied";
  rerender();
  expect(result.current.roster).toHaveLength(0);
  expect(result.current.progress.blockedStudents).toBe(0);
  await act(async () => answers.denied({ data: null, error: { message: "denied" } }));
  expect(result.current.info).toBeNull();
  expect(result.current.loadedFor).toBeNull();
  expect(result.current.error).toBe("denied");
});

it("preserves a confirmed promotion when reloading the class fails", async () => {
  params.classId = "current";
  const { result } = renderHook(() => useAssessClass());
  await act(async () => answers.current({ data: { title: "Current", locations: null }, error: null }));
  expect(result.current.info?.title).toBe("Current");
  act(() => { void result.current.load("Promotion saved."); });
  await act(async () => answers.current({ data: null, error: { message: "offline" } }));
  expect(result.current.error).toContain("Promotion saved.");
  expect(result.current.info).toBeNull();
});
