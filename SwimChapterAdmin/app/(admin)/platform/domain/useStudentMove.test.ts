import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: { activeClassesForStudent: vi.fn(), familyCreditAt: vi.fn(), parentLinksForStudent: vi.fn(), parentsWithAnotherChildAt: vi.fn(), searchStudents: vi.fn() },
  rpc: { reassignStudentTenant: vi.fn(), studentPackageCoverage: vi.fn() },
}));

vi.mock("../dao/platform.repo", () => repo);
vi.mock("../dao/platform.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useStudentMove test reached the real supabase client");
});

import { useStudentMove } from "./useStudentMove";
import type { TenantRow } from "../types";

const TENANTS = [
  { tenant_id: "old", display_name: "Old Swim" },
  { tenant_id: "new", display_name: "New Swim" },
] as TenantRow[];
const KID = { id: "s1", full_name: "Kim", tenant_id: "old", assignment_status: "assigned", is_active: true };
const BALANCES: Record<string, number> = { p1: 10, p2: 5 };

let setMessage: ReturnType<typeof vi.fn<(m: string | null) => void>>;

beforeEach(() => {
  vi.clearAllMocks();
  setMessage = vi.fn();
  repo.searchStudents.mockResolvedValue({ data: [KID], error: null });
  rpc.studentPackageCoverage.mockResolvedValue({ data: [], error: null });
  repo.activeClassesForStudent.mockResolvedValue({ data: [{ id: "e1", classes: { title: "Sun 9am" } }], error: null });
  repo.parentLinksForStudent.mockResolvedValue({ data: [{ parent_id: "p1" }, { parent_id: "p2" }], error: null });
  repo.parentsWithAnotherChildAt.mockResolvedValue({ data: [], error: null });
  repo.familyCreditAt.mockImplementation(async (_t: string, ids: string[]) => ({
    data: ids.map((id) => ({ parent_id: id, credit_balance: BALANCES[id] ?? 0 })),
    error: null,
  }));
  rpc.reassignStudentTenant.mockResolvedValue({ error: null });
});

async function searched() {
  const hook = renderHook(() => useStudentMove(TENANTS, setMessage));
  act(() => hook.result.current.setSearch("Kim"));
  await act(async () => {
    await hook.result.current.handleSearch();
  });
  return hook;
}

describe("useStudentMove", () => {
  it("search resolves and shows results without waiting on the coverage chips", async () => {
    rpc.studentPackageCoverage.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useStudentMove(TENANTS, setMessage));
    act(() => result.current.setSearch("Kim"));
    let outcome = "";
    await act(async () => {
      outcome = await Promise.race([
        result.current.handleSearch().then(() => "resolved"),
        new Promise<string>((r) => setTimeout(() => r("still waiting"), 50)),
      ]);
    });
    expect(outcome).toBe("resolved");
    expect(result.current.students).toEqual([KID]);
  });

  it("the advisory names the family's credit summed over every linked parent, and nothing moves before the prompt", async () => {
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    expect(result.current.pendingMove).toMatchObject({ credit: 15, strandedCredit: 15, checkFailed: false, oldTenantName: "Old Swim" });
    expect(rpc.reassignStudentTenant).not.toHaveBeenCalled();
  });

  it("a family with zero credit still prompts, naming the new business and every class that closes", async () => {
    repo.activeClassesForStudent.mockResolvedValue({
      data: [{ id: "e1", classes: { title: "Sun 9am" } }, { id: "e2", classes: { title: "Wed 5pm" } }],
      error: null,
    });
    repo.familyCreditAt.mockResolvedValue({ data: [{ parent_id: "p1", credit_balance: 0 }], error: null });
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    expect(result.current.pendingMove).toMatchObject({
      studentName: "Kim",
      newTenantName: "New Swim",
      classTitles: ["Sun 9am", "Wed 5pm"],
      credit: 0,
      checkFailed: false,
    });
    expect(rpc.reassignStudentTenant).not.toHaveBeenCalled();
  });

  it("a FAILED enrolment read prompts with unknown classes, never 'none'", async () => {
    repo.activeClassesForStudent.mockResolvedValue({ data: null, error: { message: "enrol boom" } });
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    expect(result.current.pendingMove).toMatchObject({ classTitles: null });
    expect(rpc.reassignStudentTenant).not.toHaveBeenCalled();
  });

  it("a FAILED parent-link read still prompts and moves nothing", async () => {
    repo.parentLinksForStudent.mockResolvedValue({ data: null, error: { message: "links boom" } });
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    expect(result.current.pendingMove).toMatchObject({ checkFailed: true });
    expect(rpc.reassignStudentTenant).not.toHaveBeenCalled();
  });

  it("a FAILED balance read also prompts and moves nothing", async () => {
    repo.familyCreditAt.mockResolvedValue({ data: null, error: { message: "balance boom" } });
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    expect(result.current.pendingMove).toMatchObject({ checkFailed: true, credit: 0 });
    expect(rpc.reassignStudentTenant).not.toHaveBeenCalled();
  });

  it("a second child's pick while the first is still being checked is ignored, so an open prompt never changes child", async () => {
    let release: (v: unknown) => void = () => {};
    repo.activeClassesForStudent.mockReturnValueOnce(new Promise((r) => { release = r; }));
    const { result } = await searched();
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.handleMove("s1", "new");
    });
    await act(async () => {
      await result.current.handleMove("s2", "new");
    });
    expect(result.current.pendingMove).toBeNull();
    await act(async () => {
      release({ data: [], error: null });
      await first;
    });
    expect(result.current.pendingMove).toMatchObject({ studentId: "s1" });
    await act(async () => {
      await result.current.handleMove("s2", "new");
    });
    expect(result.current.pendingMove).toMatchObject({ studentId: "s1" });
  });

  it("credit of a parent who keeps another child there is not stranded", async () => {
    repo.parentsWithAnotherChildAt.mockResolvedValue({ data: [{ parent_id: "p1" }], error: null });
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    expect(repo.parentsWithAnotherChildAt).toHaveBeenCalledWith("old", ["p1", "p2"], "s1");
    expect(result.current.pendingMove).toMatchObject({ credit: 15, strandedCredit: 5, checkFailed: false });
  });

  it("a FAILED read of the other children warns, and never claims the credit is safe", async () => {
    repo.parentsWithAnotherChildAt.mockResolvedValue({ data: null, error: { message: "siblings boom" } });
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    expect(result.current.pendingMove).toMatchObject({ checkFailed: true });
  });

  it("cancelMove clears the prompt, moves nothing and bumps the picker nonce", async () => {
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    const before = result.current.moveNonce;
    act(() => result.current.cancelMove());
    expect(result.current.pendingMove).toBeNull();
    expect(result.current.moveNonce).toBe(before + 1);
    expect(rpc.reassignStudentTenant).not.toHaveBeenCalled();
  });

  it("a confirmed move refreshes first, so the 'Moved.' confirmation is the last message written", async () => {
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    const before = result.current.moveNonce;
    await act(async () => {
      await result.current.doMove(result.current.pendingMove!);
    });
    expect(rpc.reassignStudentTenant).toHaveBeenCalledWith("s1", "new", {
      from_tenant_id: "old",
      enrolment_ids: ["e1"],
      credit: 15,
      stranded_credit: 15,
    });
    expect(setMessage.mock.calls.at(-1)?.[0]).toMatch(/^Moved\./);
    expect(result.current.moveNonce).toBe(before + 1);
  });

  it("what could not be checked is sent as unknown, never as zero or none", async () => {
    repo.activeClassesForStudent.mockResolvedValue({ data: null, error: { message: "enrol boom" } });
    repo.familyCreditAt.mockResolvedValue({ data: null, error: { message: "balance boom" } });
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    expect(result.current.pendingMove?.shown).toEqual({
      from_tenant_id: "old",
      enrolment_ids: null,
      credit: null,
      stranded_credit: null,
    });
  });

  it("a move refused as out of date says why, closes the prompt and resets the picker", async () => {
    rpc.reassignStudentTenant.mockResolvedValue({ error: { message: "their classes changed while this was open" } });
    const { result } = await searched();
    await act(async () => {
      await result.current.handleMove("s1", "new");
    });
    const before = result.current.moveNonce;
    await act(async () => {
      await result.current.doMove(result.current.pendingMove!);
    });
    expect(setMessage.mock.calls.at(-1)?.[0]).toBe("Could not move: their classes changed while this was open");
    expect(result.current.pendingMove).toBeNull();
    expect(result.current.moveNonce).toBe(before + 1);
  });
});

it("clears move targets while typing and ignores stale search results", async () => {
  const { result } = await searched();
  let finish!: (data: unknown) => void;
  repo.searchStudents.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  let pending!: Promise<void>;
  act(() => { pending = result.current.handleSearch(); });
  act(() => result.current.setSearch("new"));
  expect(result.current.students).toEqual([]);
  await act(async () => { finish({ data: [KID], error: null }); await pending; });
  expect(result.current.students).toEqual([]);
  await act(async () => { await result.current.handleMove("s1", "new"); });
  expect(result.current.pendingMove).toBeNull();
});

it("scopes coverage to matching students and reports a failed search", async () => {
  const { result } = await searched();
  expect(rpc.studentPackageCoverage).toHaveBeenCalledWith(["s1"]);
  repo.searchStudents.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
  await act(async () => { await result.current.handleSearch(); });
  expect(result.current.students).toEqual([]);
  expect(setMessage.mock.lastCall?.[0]).toMatch(/could not search/i);
});

it("distinguishes matching children and same-name destinations at confirmation", async () => {
  repo.searchStudents.mockResolvedValue({ data: [KID, { ...KID, id: "s2" }] });
  const { result } = renderHook(() => useStudentMove([
    ...TENANTS, { ...TENANTS[1], tenant_id: "another", join_code: "OTHER" },
  ], setMessage));
  act(() => result.current.setSearch("Kim"));
  await act(async () => { await result.current.handleSearch(); });
  await act(async () => { await result.current.handleMove("s2", "another"); });
  expect(result.current.pendingMove?.studentName).toContain("s2");
  expect(result.current.pendingMove?.newTenantName).toContain("OTHER");
});

it("does not present a previous result as actionable after an uncertain move", async () => {
  rpc.reassignStudentTenant.mockResolvedValueOnce({ status: 0, error: { message: "offline" } });
  const { result } = await searched();
  await act(async () => { await result.current.handleMove("s1", "new"); });
  await act(async () => { await result.current.doMove(result.current.pendingMove!); });
  expect(result.current.students).toEqual([]);
  expect(result.current.moving).toBeNull();
  expect(setMessage.mock.lastCall?.[0]).toMatch(/search again/i);
});
