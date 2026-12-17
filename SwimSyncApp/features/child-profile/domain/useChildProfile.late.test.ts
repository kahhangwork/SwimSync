import { act, renderHook } from "@testing-library/react-native";

const mockParams = { id: "A" };
jest.mock("expo-router", () => ({ useLocalSearchParams: () => mockParams }));
const mockAnswers: Record<string, (v: unknown) => void> = {};
jest.mock("../dao/childProfile.repo", () => ({
  fetchStudentProfile: (id: string) => new Promise((r) => { mockAnswers[id] = r; }),
  fetchParentLink: async () => ({ data: null }),
  fetchOutstandingInvoices: async () => ({ data: [] }),
  fetchParentBalances: async () => ({ data: null }),
  fetchGradeScale: async () => ({ data: [] }),
  fetchSkillProgress: async () => ({ data: [] }),
  fetchPackageOwner: async () => ({ data: null }),
}));
jest.mock("../dao/childProfile.rpc", () => ({ fetchPackageCoverage: async () => ({ data: [] }) }));
jest.mock("./childFormat", () => ({
  classesOf: () => [],
  outstandingOf: () => 0,
  creditOf: () => 0,
  childDetailOf: (student: unknown) => student,
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useChildProfile test reached the real supabase client");
});

import { useChildProfile } from "./useChildProfile";

it("a late answer for the previous child is ignored", async () => {
  const { result, rerender } = renderHook(() => useChildProfile());
  act(() => void result.current.loadChild());
  mockParams.id = "B";
  rerender({});
  act(() => void result.current.loadChild());
  const row = (full_name: string) => ({ data: { full_name, tenant_id: "t", date_of_birth: null } });
  await act(async () => mockAnswers.B(row("Ben")));
  await act(async () => mockAnswers.A(row("Ann")));
  expect(result.current.child?.full_name).toBe("Ben");
  expect(result.current.loading).toBe(false);
});
