import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";


const { repo, rpc } = vi.hoisted(() => ({
  repo: { getCurrentUser: vi.fn(), fetchTenantPackageSettings: vi.fn() },
  rpc: { fetchPackageCoverage: vi.fn() },
}));

vi.mock("../dao/students.repo", () => repo);
vi.mock("../dao/students.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: usePackageSettings test reached the real supabase client");
});

import { usePackageSettings } from "./usePackageSettings";

beforeEach(() => {
  vi.clearAllMocks();
  repo.getCurrentUser.mockResolvedValue({ data: { user: null } });
  repo.fetchTenantPackageSettings.mockResolvedValue({ data: null, error: { message: "400 invalid uuid" } });
  rpc.fetchPackageCoverage.mockResolvedValue({ data: [] });
});

describe("usePackageSettings signed out", () => {
  it("sends no settings read, keeps the defaults, and still loads coverage", async () => {
    const { result } = renderHook(() => usePackageSettings());
    await act(async () => {
      await result.current.loadPackages();
    });
    expect(repo.fetchTenantPackageSettings).not.toHaveBeenCalled();
    expect(result.current.threshold).toBe("2");
    expect(result.current.expiryDays).toBe("14");
    expect(result.current.tenantId).toBeNull();
    expect(rpc.fetchPackageCoverage).toHaveBeenCalledTimes(1);
  });
});

it("distinguishes pending coverage from a failed read", async () => {
  rpc.fetchPackageCoverage.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
  const { result } = renderHook(() => usePackageSettings());
  expect(result.current.packageLoading).toBe(true);
  expect(result.current.packageError).toBe(false);
  await act(() => result.current.loadPackages());
  expect(result.current.packageLoading).toBe(false);
  expect(result.current.packageError).toBe(true);
});
