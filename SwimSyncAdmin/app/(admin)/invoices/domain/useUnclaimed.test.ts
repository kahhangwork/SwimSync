import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";


const { repo } = vi.hoisted(() => ({
  repo: { getUser: vi.fn(), insertSettlement: vi.fn() },
}));

vi.mock("../dao/invoices.repo", () => repo);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useUnclaimed test reached the real supabase client");
});

import { useUnclaimed } from "./useUnclaimed";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";
import type { UnclaimedStudent } from "../types";

const KID = { student_id: "s1", lessons: 2, earliest_session_date: "2026-08-01", student_name: "Ann", latest_session_date: "2026-08-29" } as UnclaimedStudent;
const setGenResult = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  repo.getUser.mockResolvedValue({ data: { user: { id: "admin-1" } } });
  repo.insertSettlement.mockResolvedValue({ error: { message: "null value in column" } });
});

async function settle(tenantId: string | null = "tenant-A") {
  const h = renderHook(() => useUnclaimed(tenantId));
  await act(async () => {
    await h.result.current.handleSettle(KID, "written_off", null, "2026-08", setGenResult);
  });
  return h.result;
}

describe("useUnclaimed settle with nothing to settle against", () => {
  it("directs a stale payment back to Generate for a fresh list", async () => {
    repo.insertSettlement.mockResolvedValue({ error: { code: "ST001", message: "Changed" } });
    const result = await settle();
    expect(result.current.settleError).toMatch(/generate again/i);
    act(() => result.current.close());
    act(() => result.current.setUnclaimed([KID]));
    expect(result.current.settleError).toBeNull();
  });

  it("signed out: sends nothing and says the account has no business", async () => {
    repo.getUser.mockResolvedValue({ data: { user: null } });
    const result = await settle();
    expect(repo.insertSettlement).not.toHaveBeenCalled();
    expect(result.current.settleError).toBe(NO_TENANT_MESSAGE);
    expect(result.current.settling).toBeNull();
  });

  it("no school on screen: sends nothing and says so", async () => {
    const result = await settle(null);
    expect(repo.insertSettlement).not.toHaveBeenCalled();
    expect(result.current.settleError).toBe(NO_TENANT_MESSAGE);
    expect(result.current.settling).toBeNull();
  });

  it("saves the school being billed, which a child who moved is no longer at", async () => {
    await settle("the-school-being-billed");
    expect(repo.insertSettlement).toHaveBeenCalledWith(
      expect.objectContaining({ tenant_id: "the-school-being-billed", student_id: "s1", expected_lessons: 2, expected_from: "2026-08-01", settled_through: "2026-08-29" })
    );
  });
});
