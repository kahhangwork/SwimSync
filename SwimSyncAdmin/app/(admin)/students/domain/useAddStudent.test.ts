import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";


const { rpc, start } = vi.hoisted(() => ({
  rpc: {
    findRosterDuplicates: vi.fn(() => Promise.resolve({ data: [], error: null })),
    addUnclaimedStudent: vi.fn(() => Promise.resolve({ data: "s-new", error: null })),
  },
  start: {
    fetchStartBounds: vi.fn(() => Promise.resolve({ data: null, error: { message: "n/a" } })),
    setEnrolmentStart: vi.fn(() => Promise.resolve({ data: {}, error: null })),
  },
}));
vi.mock("../dao/students.rpc", () => rpc);
vi.mock("@/lib/enrolmentStart.rpc", () => start);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useAddStudent test reached the real supabase client");
});

import { useAddStudent } from "./useAddStudent";
import type { ClassChoice } from "@/lib/classChoices";

const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));

const listed: ClassChoice[] = [{ id: "c1", label: "Squad", ambiguous: false }];

async function filled() {
  const reload = vi.fn(() => Promise.resolve());
  const h = renderHook(() => useAddStudent("t1", reload, listed));
  act(() => h.result.current.open());
  act(() => {
    h.result.current.setAddName("Anya Tan");
    h.result.current.setAddClassId("c1");
    h.result.current.setAddPhone("9123 4567");
  });
  await settle();
  return h.result;
}

describe("useAddStudent — gender", () => {
  it("opens with no gender chosen", async () => {
    const result = await filled();
    expect(result.current.addGender).toBe("");
  });

  it("a student without a gender is not added", async () => {
    const result = await filled();
    const n = rpc.addUnclaimedStudent.mock.calls.length;
    await act(() => result.current.handleAddStudent());
    expect(rpc.addUnclaimedStudent.mock.calls.length).toBe(n);
  });

  it("the gender chosen is sent", async () => {
    const result = await filled();
    act(() => result.current.setAddGender("male"));
    await act(() => result.current.handleAddStudent());
    expect(rpc.addUnclaimedStudent).toHaveBeenLastCalledWith(
      expect.objectContaining({ p_full_name: "Anya Tan", p_kind: "ongoing", p_gender: "male" })
    );
  });

  it("reopening the form clears the last child's gender", async () => {
    const result = await filled();
    act(() => result.current.setAddGender("female"));
    act(() => result.current.close());
    act(() => result.current.open());
    expect(result.current.addGender).toBe("");
  });
});

describe("useAddStudent — the duplicate warning is advisory and re-arms", () => {
  async function ready() {
    const result = await filled();
    act(() => result.current.setAddGender("female"));
    return result;
  }

  it("fails open: a duplicate check that returns an error still adds on the first click", async () => {
    rpc.findRosterDuplicates.mockImplementationOnce(() => Promise.resolve({ data: null, error: { message: "boom" } }) as any);
    const result = await ready();
    const n = rpc.addUnclaimedStudent.mock.calls.length;
    await act(() => result.current.handleAddStudent());
    expect(rpc.addUnclaimedStudent.mock.calls.length).toBe(n + 1);
    expect(result.current.addBusy).toBe(false);
  });

  it("fails open: a duplicate check that rejects still adds on the first click", async () => {
    rpc.findRosterDuplicates.mockImplementationOnce(() => Promise.reject(new Error("network")));
    const result = await ready();
    const n = rpc.addUnclaimedStudent.mock.calls.length;
    await act(() => result.current.handleAddStudent());
    expect(rpc.addUnclaimedStudent.mock.calls.length).toBe(n + 1);
  });

  it("editing the name after a warning clears the candidates and the Add-anyway arming", async () => {
    const candidate = { student_id: "s9", full_name: "Anya Tan", reason: "name" };
    rpc.findRosterDuplicates.mockImplementationOnce(() => Promise.resolve({ data: [candidate], error: null }) as any);
    const result = await ready();
    const adds = rpc.addUnclaimedStudent.mock.calls.length;
    const checks = rpc.findRosterDuplicates.mock.calls.length;
    await act(() => result.current.handleAddStudent());
    expect(result.current.addDupCandidates).toEqual([candidate]);
    expect(result.current.addConfirmed).toBe(true);
    expect(rpc.addUnclaimedStudent.mock.calls.length).toBe(adds);
    act(() => result.current.setAddName("Other Child"));
    await settle();
    expect(result.current.addDupCandidates).toEqual([]);
    expect(result.current.addConfirmed).toBe(false);
    rpc.findRosterDuplicates.mockImplementationOnce(() => Promise.resolve({ data: [candidate], error: null }) as any);
    await act(() => result.current.handleAddStudent());
    expect(rpc.findRosterDuplicates.mock.calls.length).toBe(checks + 2);
    expect(rpc.addUnclaimedStudent.mock.calls.length).toBe(adds);
  });
});

it.each([
  ["shows to be identical", [{ ...listed[0], ambiguous: true }, { ...listed[0], id: "c2", ambiguous: true }], /identical/],
  ["no longer lists", [], /choose a class/i],
] as const)("refuses a selected class that a later refresh %s", async (_, refreshed, message) => {
  const { result, rerender } = renderHook(({ choices }) => useAddStudent("t1", async () => {}, choices), {
    initialProps: { choices: listed as readonly ClassChoice[] },
  });
  act(() => {
    result.current.open();
    result.current.setAddName("Anya Tan");
    result.current.setAddClassId("c1");
    result.current.setAddPhone("9123 4567");
    result.current.setAddGender("female");
  });
  await settle();
  rerender({ choices: refreshed });
  const n = rpc.addUnclaimedStudent.mock.calls.length;
  await act(() => result.current.handleAddStudent());
  expect(rpc.addUnclaimedStudent.mock.calls.length).toBe(n);
  expect(result.current.addError).toMatch(message);
});
