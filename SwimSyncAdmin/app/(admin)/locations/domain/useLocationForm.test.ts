import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";


const { dao } = vi.hoisted(() => ({
  dao: {
    getAuthUser: vi.fn(),
    loadProfileTenantId: vi.fn(),
    insertLocation: vi.fn(),
    updateLocation: vi.fn(),
  },
}));

vi.mock("../dao/locations.repo", () => dao);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useLocationForm test reached the real supabase client");
});

import { useLocationForm } from "./useLocationForm";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";

const deps = { locations: [], setBusy: vi.fn(), setError: vi.fn(), load: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  dao.getAuthUser.mockResolvedValue({ data: { user: null } });
  dao.loadProfileTenantId.mockResolvedValue({ data: null, error: { message: "400" } });
  dao.insertLocation.mockResolvedValue({ error: { code: "42501", message: "RLS" } });
});

describe("useLocationForm with no business", () => {
  it("creating a location sends nothing and says the account has no business", async () => {
    const { result } = renderHook(() => useLocationForm(deps));
    act(() => result.current.openCreate());
    act(() => {
      result.current.setName("East Pool");
      result.current.setSortOrder("1");
    });
    await act(async () => {
      await result.current.save();
    });
    expect(dao.insertLocation).not.toHaveBeenCalled();
    expect(deps.setError).toHaveBeenLastCalledWith(NO_TENANT_MESSAGE);
    expect(deps.setBusy).toHaveBeenLastCalledWith(false);
    expect(deps.load).not.toHaveBeenCalled();
  });
});
