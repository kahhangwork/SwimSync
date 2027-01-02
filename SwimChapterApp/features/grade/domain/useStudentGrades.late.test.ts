import { act, renderHook } from "@testing-library/react-native";

const mockParams = { studentId: "A" };
jest.mock("expo-router", () => ({ useLocalSearchParams: () => mockParams }));
const mockAnswers: Record<string, (v: unknown) => void> = {};
jest.mock("../dao/grade.repo", () => ({
  fetchStudentLevel: (id: string) => new Promise((r) => { mockAnswers[id] = r; }),
  fetchGradeScale: async () => ({ data: [] }),
  fetchSkillProgress: async () => ({ data: [] }),
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useStudentGrades test reached the real supabase client");
});

import { useStudentGrades } from "./useStudentGrades";

it("a late answer for the previous student is ignored", async () => {
  const { result, rerender } = renderHook(() => useStudentGrades());
  act(() => void result.current.loadData());
  mockParams.studentId = "B";
  rerender({});
  act(() => void result.current.loadData());
  const row = (full_name: string) => ({ data: { full_name, tenant_id: "t", tenant_levels: null } });
  await act(async () => mockAnswers.B(row("Ben")));
  await act(async () => mockAnswers.A(row("Ann")));
  expect(result.current.student?.full_name).toBe("Ben");
  expect(result.current.loading).toBe(false);
});
