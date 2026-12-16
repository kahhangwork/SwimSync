import { it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { answers } = vi.hoisted(() => ({ answers: {} as Record<string, (v: unknown) => void> }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("../dao/unassigned.rpc", () => ({ loadCoverage: async () => ({ data: [] }) }));
vi.mock("../dao/unassigned.repo", () => ({
  loadUnassignedStudents: async () => ({ data: [] }),
  loadUpcomingTrials: async () => ({ data: [] }),
  loadCoaches: async () => ({ data: [] }),
  loadClassesForCoach: (id: string) => new Promise((r) => { answers[id] = r; }),
}));
vi.mock("./unassignedRows", () => ({
  toStudents: () => [],
  toCoaches: () => [],
  toClassOptions: (rows: unknown) => rows,
  filterStudents: () => [],
}));

import { useUnassigned } from "./useUnassigned";

async function setup() {
  const hook = renderHook(() => useUnassigned());
  await act(async () => {});
  return hook;
}

it("a late answer for the previous coach never fills the class list", async () => {
  const { result } = await setup();
  act(() => result.current.selectCoach("A"));
  act(() => result.current.selectCoach("B"));
  await act(async () => answers.B({ data: ["class of B"] }));
  await act(async () => answers.A({ data: ["class of A"] }));
  expect(result.current.classOptions).toEqual(["class of B"]);
});

it("changing coach empties the class list at once", async () => {
  const { result } = await setup();
  act(() => result.current.selectCoach("A"));
  await act(async () => answers.A({ data: ["class of A"] }));
  expect(result.current.classOptions).toEqual(["class of A"]);
  act(() => result.current.selectCoach("B"));
  expect(result.current.classOptions).toEqual([]);
});
