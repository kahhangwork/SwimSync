import { it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { save, trial, read, answers } = vi.hoisted(() => ({
  save: vi.fn(), trial: vi.fn(), read: vi.fn(),
  answers: {} as Record<string, (v: unknown) => void>,
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("../dao/unassigned.repo", () => ({
  fetchQueuePage: read,
  fetchQueueChoices: vi.fn(),
  loadLiveTrial: trial,
  loadCoaches: async () => ({ data: [] }),
  loadClassesForCoach: (id: string) => new Promise((r) => { answers[id] = r; }),
}));
vi.mock("./unassignedRows", () => ({
  toCoaches: () => [],
  toClassOptions: (rows: unknown) => rows,
}));

vi.mock("@/lib/enrolmentStart.rpc", () => ({ setEnrolmentStart: save }));
vi.mock("@/components/StartsOnField", () => ({
  useStartsOn: () => ({ reset: vi.fn(), holdForConfirmation: () => false, startsOnParam: () => null }),
}));

import { useUnassigned } from "./useUnassigned";

async function setup() {
  read.mockReset().mockResolvedValue({ rows: [student], total: 1, scopeTotal: 1, revision: "r", offset: 0,
    summary: { canSeePayment: false } });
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

const student = { id: "child", full_name: "Twin", parent_name: "Guardian", coverage: null };

async function openAssignment() {
  save.mockReset().mockResolvedValue({ error: null });
  trial.mockReset();
  const { result } = await setup();
  act(() => {
    result.current.openAssign(student);
    result.current.setSelectedClassId("class");
  });
  return result;
}

it("blocks assignment if the trial check fails and reloads after a successful retry", async () => {
  const result = await openAssignment();
  trial.mockResolvedValueOnce({ data: null, error: { message: "offline" } })
    .mockResolvedValueOnce({ data: [], error: null });
  await act(async () => result.current.handleAssign());
  expect(trial).toHaveBeenCalledWith("child");
  expect(save).not.toHaveBeenCalled();
  expect(result.current.assignError).toBeTruthy();
  expect(result.current.assigning).toBe(false);
  await act(async () => result.current.handleAssign());
  expect(trial).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledWith("child", "class", null, "add");
  expect(result.current.assignModal).toBeNull();
  expect(read).toHaveBeenCalledTimes(2);
});

const booking = (session_date: string, id = "booking", class_id = "trial-class") => ({
  data: [{ id, class_id, session_date }], error: null,
});

it("accepts confirmation when the same trial is still booked", async () => {
  const result = await openAssignment();
  trial.mockResolvedValue(booking("2026-12-22"));
  await act(async () => result.current.handleAssign());
  expect(result.current.assignError).toContain("2026-12-22");
  expect(save).not.toHaveBeenCalled();
  await act(async () => result.current.handleAssign());
  expect(trial).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledTimes(1);
});

it.each(["class", "date", "booking ID", "trial class"])("requires fresh confirmation after a change of %s", async change => {
  const result = await openAssignment();
  const date = change === "date" ? "2026-12-23" : "2026-12-22";
  const updated = booking(date, change === "booking ID" ? "replacement" : undefined,
    change === "trial class" ? "another-trial-class" : undefined);
  trial.mockResolvedValueOnce(booking("2026-12-22")).mockResolvedValue(updated);
  await act(async () => result.current.handleAssign());
  expect(result.current.assignError).toContain("2026-12-22");
  if (change === "class") act(() => result.current.setSelectedClassId("new-class"));
  await act(async () => result.current.handleAssign());
  expect(save).not.toHaveBeenCalled();
  expect(result.current.assignError).toContain(date);
  await act(async () => result.current.handleAssign());
  expect(save).toHaveBeenCalledWith("child", change === "class" ? "new-class" : "class", null, "add");
});

it("checks the trial and enrols only once on duplicate submission", async () => {
  const result = await openAssignment();
  trial.mockResolvedValue({ data: [], error: null });
  await act(async () => {
    await Promise.all([result.current.handleAssign(), result.current.handleAssign()]);
  });
  expect(trial).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledTimes(1);
});
