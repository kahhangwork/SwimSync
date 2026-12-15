import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type React from "react";

const { api } = vi.hoisted(() => ({ api: { postAs: vi.fn() } }));

vi.mock("../dao/platform.api", () => api);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useProvisioning test reached the real supabase client");
});

import { useProvisioning } from "./useProvisioning";

const submitEvent = { preventDefault: () => {} } as React.FormEvent;

function filled(adminEmail: string, adminEmailConfirm: string) {
  const hook = renderHook(() => useProvisioning(vi.fn().mockResolvedValue(undefined), vi.fn()));
  act(() =>
    hook.result.current.setNewBiz({
      businessName: "Delta Swim",
      adminName: "Dee",
      adminEmail,
      adminEmailConfirm,
      isCoach: true,
    })
  );
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  api.postAs.mockResolvedValue({
    res: { ok: true },
    json: { joinCode: "SWIM-DDDD", adminEmail: "A@x.com", emailSent: true, inviteLink: null },
  });
});

describe("useProvisioning double-typed admin email", () => {
  it("addresses that differ only by case and surrounding spaces are accepted", async () => {
    const { result } = filled(" A@x.com", "a@X.COM ");
    await act(async () => {
      await result.current.provisionTenant(submitEvent);
    });
    expect(result.current.newBizError).toBeNull();
    expect(api.postAs).toHaveBeenCalledWith(
      "/api/provision-tenant",
      expect.objectContaining({ adminEmail: "A@x.com" })
    );
  });

  it("addresses that differ in substance are refused before any invite is minted", async () => {
    const { result } = filled("a@x.com", "a@y.com");
    await act(async () => {
      await result.current.provisionTenant(submitEvent);
    });
    expect(result.current.newBizError).toMatch(/don't match/);
    expect(api.postAs).not.toHaveBeenCalled();
  });
});
