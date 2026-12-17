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
  loadEnrolments: async () => ({ data: [], error: null }),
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
  const { result, rerender } = renderHook(() => useAssessClass());
  params.classId = "B";
  rerender();
  const row = (title: string) => ({ data: { title, locations: null }, error: null });
  await act(async () => answers.B(row("Class B")));
  await act(async () => answers.A(row("Class A")));
  expect(result.current.info?.title).toBe("Class B");
  expect(result.current.loadedFor).toBe("B");
});
