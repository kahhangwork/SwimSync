import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { rpc, repo } = vi.hoisted(() => ({
  rpc: { assignSessionCoach: vi.fn() },
  repo: { deleteSessionCoach: vi.fn() },
}));
vi.mock("../dao/lessonDetail.rpc", () => rpc);
vi.mock("../dao/lessonDetail.repo", () => repo);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useSubstitute test reached the real supabase client");
});

import { useSubstitute } from "./useSubstitute";
import type { ClassInfo, CoachOpt } from "../types";

const coaches = [
  { id: "classCoach", name: "Cara" },
  { id: "ratePaid", name: "Rae" },
  { id: "other", name: "Oli" },
] as CoachOpt[];
const cls = { id: "c1", coach_id: "classCoach" } as unknown as ClassInfo;

function setup(over: { termsCoachId?: string | null; attr?: { subRowId: string | null } | null } = {}) {
  const reload = vi.fn();
  const h = renderHook(() =>
    useSubstitute({
      classId: "c1",
      date: "2026-08-17",
      cls,
      coaches,
      termsCoachId: over.termsCoachId === undefined ? null : over.termsCoachId,
      attr: over.attr === undefined ? null : over.attr,
      reload,
    })
  );
  return { ...h, reload };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useSubstitute — the picker never offers the coach the class rate already pays", () => {
  it("excludes the rate-paid coach when terms have loaded, and still offers the class's listed coach", () => {
    const { result } = setup({ termsCoachId: "ratePaid" });
    expect(result.current.substituteOptions.map((c) => c.id)).toEqual(["classCoach", "other"]);
    expect(result.current.classCoachName).toBe("Rae");
  });

  it("falls back to excluding the class's own coach before the terms have loaded", () => {
    const { result } = setup({ termsCoachId: null });
    expect(result.current.substituteOptions.map((c) => c.id)).toEqual(["ratePaid", "other"]);
    expect(result.current.classCoachName).toBe("Cara");
  });
});

describe("useSubstitute — removeCover keeps the last message until its delete returns", () => {
  it("an earlier assign error stays on screen while the remove is in flight", async () => {
    rpc.assignSessionCoach.mockResolvedValue({ error: { message: "already assigned" } });
    let finish: (v: { error: null }) => void = () => {};
    repo.deleteSessionCoach.mockImplementation(() => new Promise((r) => (finish = r)));
    const { result, reload } = setup({ attr: { subRowId: "sub1" } });
    act(() => result.current.setCoachPick("other"));
    await act(() => result.current.assignCoach());
    expect(result.current.coachMsg).toBe("Could not assign: already assigned");
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.removeCover();
    });
    expect(repo.deleteSessionCoach).toHaveBeenCalledWith("sub1");
    expect(result.current.coachBusy).toBe(true);
    expect(result.current.coachMsg).toBe("Could not assign: already assigned");
    await act(async () => {
      finish({ error: null });
      await pending;
    });
    expect(result.current.coachBusy).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

it.each(["assign", "remove"])("unlocks attendance on a rejected %s request", async action => {
  const { result, reload } = setup({ attr: { subRowId: "sub1" } });
  const request = action === "assign" ? rpc.assignSessionCoach : repo.deleteSessionCoach;
  request.mockRejectedValueOnce(new Error("offline"));
  act(() => result.current.setCoachPick("other"));
  await act(async () => {
    await (action === "assign" ? result.current.assignCoach() : result.current.removeCover());
  });
  expect(result.current.coachBusy).toBe(false);
  expect(result.current.coachMsg).toBeTruthy();
  expect(reload).not.toHaveBeenCalled();
});

it("prevents overlapping substitute changes before the next render", async () => {
  const { result } = setup({ attr: { subRowId: "cover" } });
  rpc.assignSessionCoach.mockResolvedValue({ error: null });
  repo.deleteSessionCoach.mockResolvedValue({ error: null });
  act(() => result.current.setCoachPick("other"));
  await act(async () => {
    await Promise.all([result.current.assignCoach(), result.current.assignCoach(), result.current.removeCover()]);
  });
  expect(rpc.assignSessionCoach).toHaveBeenCalledOnce();
  expect(repo.deleteSessionCoach).not.toHaveBeenCalled();
});

it("tells a substitute from a coach with the same name, even the class's own", () => {
  const ben = (id: string) => ({ id, name: "Ben", email: `${id}@x.test` });
  const { result } = renderHook(() => useSubstitute({
    classId: "c1", date: "2026-08-17", cls, coaches: [ben("classCoach"), ben("k2"), { id: "k3", name: "Ann" }], termsCoachId: null, attr: null, reload: vi.fn(),
  }));
  expect(result.current.substituteOptions).toEqual([{ id: "k2", name: "Ben · k2@x.test" }, { id: "k3", name: "Ann" }]);
  expect(result.current.classCoachName).toBe("Ben");
});

it.each([["2026-08-16", ["other"]], ["2026-08-17", ["ratePaid", "other"]]])(
  "a coach disabled on %s is offered only up to that day's lesson, and is still named as the class's coach", (disabledOn, offered) => {
    const list = coaches.map((c) => (c.id === "ratePaid" ? { ...c, disabledOn } : c));
    const pickerFor = (termsCoachId: string) => renderHook(() =>
      useSubstitute({ classId: "c1", date: "2026-08-17", cls, coaches: list, termsCoachId, attr: null, reload: vi.fn() })).result.current;
    expect(pickerFor("classCoach").substituteOptions.map((c) => c.id)).toEqual(offered);
    expect(pickerFor("ratePaid").classCoachName).toBe("Rae");
  });
