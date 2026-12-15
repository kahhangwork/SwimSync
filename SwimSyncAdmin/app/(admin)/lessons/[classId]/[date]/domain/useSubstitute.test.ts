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
