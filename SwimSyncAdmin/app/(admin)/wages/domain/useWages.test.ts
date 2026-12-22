import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useWages } from "./useWages";

const { coaches } = vi.hoisted(() => ({ coaches: vi.fn() }));
vi.mock("../dao/wages.repo", () => ({
  getAuthUser: async () => ({ data: { user: { id: "operator" } } }),
  loadProfileTenant: async () => ({ data: { tenant_id: "business" } }),
  loadCoaches: coaches,
}));

it("blocks an incomplete coach roster and recovers on retry", async () => {
  coaches.mockResolvedValueOnce({ data: [], error: { message: "denied" } })
    .mockResolvedValueOnce({ data: [{ id: "first", profiles: { full_name: "Test" } }], error: null });
  const { result } = renderHook(useWages);
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(result.current.coaches).toEqual([]);
  await act(async () => { await result.current.retry(); });
  expect(result.current.failed).toBe(false);
  expect(result.current.coaches).toEqual([{ id: "first", name: "Test" }]);
});
