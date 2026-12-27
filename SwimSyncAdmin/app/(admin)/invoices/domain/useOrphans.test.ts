import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";


const { repo, rpc } = vi.hoisted(() => ({
  repo: { getUser: vi.fn(), insertSettlement: vi.fn() },
  rpc: { unbilledSealedLessons: vi.fn() },
}));

vi.mock("../dao/invoices.repo", () => repo);
vi.mock("../dao/invoices.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useOrphans test reached the real supabase client");
});

import { useOrphans } from "./useOrphans";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";
import type { OrphanLine } from "../types";

const LINE = { student_id: "s1", lessons: 2, earliest_session_date: "2026-08-01", billing_month: "2026-08", latest_session_date: "2026-08-29" } as OrphanLine;

beforeEach(() => {
  vi.clearAllMocks();
  repo.getUser.mockResolvedValue({ data: { user: null } });
  repo.insertSettlement.mockResolvedValue({ error: { message: 'null value in column "recorded_by"' } });
  rpc.unbilledSealedLessons.mockResolvedValue({ data: [], error: null });
});

describe("useOrphans with no signed-in user", () => {
  it("settling a line sends nothing and says the account has no business", async () => {
    const { result } = renderHook(() => useOrphans("tenant-A"));
    await act(async () => {
      await result.current.handleSettleOrphan(LINE, "written_off", null);
    });
    expect(repo.insertSettlement).not.toHaveBeenCalled();
    expect(result.current.orphanError).toBe(NO_TENANT_MESSAGE);
    expect(result.current.orphanSettling).toBeNull();
  });
});

describe("useOrphans saving a settlement", () => {
  const SEEN = { ...LINE, lessons: 2 } as OrphanLine;
  const settle = async (now: OrphanLine[], error: { message: string } | null = null) => {
    repo.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    repo.insertSettlement.mockResolvedValue({ error: null });
    rpc.unbilledSealedLessons.mockResolvedValue({ data: error ? null : now, error });
    const { result } = renderHook(() => useOrphans("tenant-A"));
    await act(() => result.current.handleSettleOrphan(SEEN, "paid_outside", 60));
    return result.current;
  };

  it("saves a line that still has the lessons the admin saw", async () => {
    const h = await settle([SEEN]);
    expect(repo.insertSettlement).toHaveBeenCalledWith(expect.objectContaining({ student_id: "s1", expected_lessons: 2, expected_from: "2026-08-01", settled_through: "2026-08-29", kind: "paid_outside", amount: 60 }));
    expect(h).toMatchObject({ orphanError: null, orphanSettling: null });
  });

  it.each([
    ["another lesson was added", [{ ...SEEN, lessons: 3 }]],
    ["its last lesson changed", [{ ...SEEN, latest_session_date: "2026-08-30" }]],
    ["someone else settled it", []],
  ])("saves nothing and shows the new list when %s", async (_why, now) => {
    const h = await settle(now as OrphanLine[]);
    expect(repo.insertSettlement).not.toHaveBeenCalled();
    expect(h).toMatchObject({ orphans: now, orphanSettling: null, orphanError: "These lessons have just changed. Check the list, then try again." });
  });

  it("saves nothing when the list can't be read again", async () => {
    const h = await settle([], { message: "offline" });
    expect(repo.insertSettlement).not.toHaveBeenCalled();
    expect(h).toMatchObject({ orphanSettling: null, orphanError: "offline" });
  });
});
