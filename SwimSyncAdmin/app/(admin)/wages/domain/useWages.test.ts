import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useWages } from "./useWages";

const { coaches } = vi.hoisted(() => ({ coaches: vi.fn() }));
vi.mock("../dao/wages.repo", () => ({
  getAuthUser: async () => ({ data: { user: { id: "operator" } } }),
  loadProfileTenant: async () => ({ data: { tenant_id: "business" } }),
  loadTenantPolicy: async () => ({ data: { rain_pays_coach: true, wage_run_day: 10 } }),
  loadCoaches: coaches,
}));

it("blocks an incomplete coach roster and recovers without applying default policy", async () => {
  coaches.mockResolvedValueOnce({ data: [], error: { message: "denied" } })
    .mockResolvedValueOnce({ data: [{ id: "first", profiles: { full_name: "Test" }, coach_rates: [] }], error: null });
  const { result } = renderHook(useWages);
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(result.current.coaches).toEqual([]);
  await act(async () => { await result.current.retry(); });
  expect(result.current.failed).toBe(false);
  expect(result.current.rainPays).toBe(true);
  expect(result.current.runDay).toBe(10);
  expect(result.current.coaches.map(c => c.id)).toEqual(["first"]);
});

it("refreshes a saved rate without unmounting the table and distinguishes refresh failure", async () => {
  coaches.mockResolvedValueOnce({ data: [], error: null }).mockRejectedValueOnce(new Error("offline"));
  const { result } = renderHook(useWages);
  await waitFor(() => expect(result.current.tenantId).toBe("business"));
  await act(async () => { await result.current.loadCoaches("business"); });
  expect(result.current.message).toMatch(/rate saved/i);
  expect(result.current.failed).toBe(true);
});
