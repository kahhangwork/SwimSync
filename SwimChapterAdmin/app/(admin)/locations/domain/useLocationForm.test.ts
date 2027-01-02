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

const deps = { nextOrder: 94, setBusy: vi.fn(), setError: vi.fn(), load: vi.fn() };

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

it("blocks creation until the business-wide next order is available", () => {
  const { result } = renderHook(() => useLocationForm({ ...deps, nextOrder: undefined }));
  act(() => result.current.openCreate());
  expect(result.current.creating).toBe(false);
});

it("saves with the server's next order and refreshes after creation", async () => {
  dao.getAuthUser.mockResolvedValue({ data: { user: { id: "user" } } });
  dao.loadProfileTenantId.mockResolvedValue({ data: { tenant_id: "business" } });
  dao.insertLocation.mockResolvedValue({ error: null });
  const { result } = renderHook(() => useLocationForm(deps));
  act(() => result.current.openCreate());
  expect(result.current.sortOrder).toBe("94");
  act(() => result.current.setName("  Bay  "));
  await act(async () => { await result.current.save(); });
  expect(dao.insertLocation).toHaveBeenCalledWith(expect.objectContaining({
    name: "Bay", sort_order: 94, address: null, notes: null,
  }), "business");
  expect(result.current.creating).toBe(false);
  expect(deps.load).toHaveBeenCalledTimes(1);
});
