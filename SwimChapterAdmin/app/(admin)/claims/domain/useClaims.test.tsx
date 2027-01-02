import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import type { Claim } from "../types";

const { rpc } = vi.hoisted(() => ({
  rpc: {
    listClaims: vi.fn(),
    loadLiveBalances: vi.fn(),
    approveClaim: vi.fn(),
    renameStudent: vi.fn(),
    declineClaim: vi.fn(),
    undoClaim: vi.fn(),
  },
}));
vi.mock("../dao/claims.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useClaims test reached the real supabase client");
});

import { useClaims } from "./useClaims";

const claim: Claim = {
  id: "c1",
  status: "pending",
  certainty: "confirmed",
  match_reason: "name",
  created_at: "2026-12-01T00:00:00Z",
  decided_at: null,
  claimed_name: "Ben Tan",
  claimed_dob: null,
  student_id: "s1",
  student_name: "Benny",
  student_dob: null,
  lessons: 3,
  parent_id: "p1",
  parent_name: "Mrs Tan",
  parent_email: "tan@example.com",
  parent_phone: null,
};

beforeEach(() => {
  rpc.listClaims.mockResolvedValue({ data: [claim], error: null });
  rpc.loadLiveBalances.mockResolvedValue({ data: [], error: null });
  rpc.approveClaim.mockResolvedValue({ data: [{ others_declined: 0 }], error: null });
  rpc.renameStudent.mockResolvedValue({ error: null });
});

describe("useClaims.approve", () => {
  it("a rename failure after a successful link reads as linked-but-not-renamed and still reloads", async () => {
    rpc.renameStudent.mockResolvedValue({ error: { message: "A student with that name already exists." } });
    const renames = rpc.renameStudent.mock.calls.length;
    const h = renderHook(() => useClaims());
    await waitFor(() => expect(h.result.current.loading).toBe(false));
    act(() => h.result.current.setConfirming(claim));
    await waitFor(() => expect(h.result.current.nameChoice).toBe("Ben Tan"));
    const listsBefore = rpc.listClaims.mock.calls.length;
    await act(() => h.result.current.approve(claim));
    expect(rpc.renameStudent.mock.calls.slice(renames)).toContainEqual(["s1", "Ben Tan"]);
    expect(h.result.current.error).toContain("Benny was linked to Mrs Tan");
    expect(h.result.current.error).toContain("A student with that name already exists.");
    expect(rpc.listClaims.mock.calls.length).toBe(listsBefore + 1);
    expect(h.result.current.busy).toBeNull();
    expect(h.result.current.confirming).toBeNull();
  });

  it("an approve refusal is shown verbatim and no rename is attempted", async () => {
    rpc.approveClaim.mockResolvedValue({ data: null, error: { message: "Already decided." } });
    const renames = rpc.renameStudent.mock.calls.length;
    const h = renderHook(() => useClaims());
    await waitFor(() => expect(h.result.current.loading).toBe(false));
    act(() => h.result.current.setConfirming(claim));
    await act(() => h.result.current.approve(claim));
    expect(h.result.current.error).toBe("Already decided.");
    expect(rpc.renameStudent.mock.calls.length - renames).toBe(0);
  });
});
