import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useWages } from "./useWages";

const { coaches, policy } = vi.hoisted(() => ({ coaches: vi.fn(), policy: vi.fn() }));
vi.mock("../dao/wages.repo", () => ({
  getAuthUser: async () => ({ data: { user: { id: "operator" } } }),
  loadProfileTenant: async () => ({ data: { tenant_id: "business" } }),
  loadTenantPolicy: async () => ({ data: { rain_pays_coach: true, wage_run_day: 10 } }),
  loadCoaches: coaches, updateTenant: policy,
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

it.each([0, 408, 500, 504])("blocks payroll until policy is reloaded after status %i", async status => {
  coaches.mockResolvedValue({ data: [], error: null });
  policy.mockResolvedValueOnce({ data: null, error: { message: "failed" }, status });
  const { result } = renderHook(useWages);
  await waitFor(() => expect(result.current.tenantId).toBe("business"));
  await act(async () => {
    result.current.setRainPays(false);
    await result.current.updateTenant({ rain_pays_coach: false });
  });
  expect(result.current.failed).toBe(true);
  expect(result.current.busy).toBe(false);
  expect(result.current.tenantId).toBeNull();
  await act(async () => { await result.current.retry(); });
  expect(result.current.rainPays).toBe(true);
});

it("uses the confirmed values from the updated business", async () => {
  coaches.mockResolvedValue({ data: [], error: null });
  policy.mockResolvedValueOnce({ data: { rain_pays_coach: false, wage_run_day: 12 }, error: null, status: 200 });
  const { result } = renderHook(useWages);
  await waitFor(() => expect(result.current.tenantId).toBe("business"));
  await act(async () => { await result.current.updateTenant({ wage_run_day: 12 }); });
  expect(result.current.runDay).toBe(12);
  expect(result.current.rainPays).toBe(false);
});

it("restores confirmed values and shows a policy refusal without removing payroll", async () => {
  coaches.mockResolvedValue({ data: [], error: null });
  policy.mockResolvedValueOnce({ data: null, error: { message: "Permission denied" }, status: 403 });
  const { result } = renderHook(useWages);
  await waitFor(() => expect(result.current.tenantId).toBe("business"));
  act(() => { result.current.setRunDay(22); });
  await act(async () => { await result.current.updateTenant({ wage_run_day: 22 }); });
  expect(result.current.failed).toBe(false);
  expect(result.current.tenantId).toBe("business");
  expect(result.current.runDay).toBe(10);
  expect(result.current.message).toContain("Permission denied");
});
