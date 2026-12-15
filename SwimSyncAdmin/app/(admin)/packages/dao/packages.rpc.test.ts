import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: rpcMock } }));

import { fetchSuggestedStart, fetchPreviewPrice } from "./packages.rpc";

beforeEach(() => {
  rpcMock.mockImplementation(() => undefined);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T17:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("fetchSuggestedStart fails open to today in Singapore", () => {
  it("an RPC error falls back to the SGT date", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(fetchSuggestedStart("p1", "prod1", null)).resolves.toBe("2026-12-15");
  });

  it("an RPC that throws falls back to the SGT date", async () => {
    rpcMock.mockRejectedValue(new Error("network"));
    await expect(fetchSuggestedStart("p1", "prod1", "s1")).resolves.toBe("2026-12-15");
  });

  it("an empty answer falls back to the SGT date", async () => {
    rpcMock.mockResolvedValue({ data: null, error: null });
    await expect(fetchSuggestedStart("p1", "prod1", null)).resolves.toBe("2026-12-15");
  });

  it("a suggestion is passed through with the one child named", async () => {
    rpcMock.mockResolvedValue({ data: "2027-01-04", error: null });
    const calls = rpcMock.mock.calls.length;
    await expect(fetchSuggestedStart("p1", "prod1", "s1")).resolves.toBe("2027-01-04");
    expect(rpcMock.mock.calls.slice(calls)).toContainEqual(["suggest_package_start", { p_parent_id: "p1", p_product_id: "prod1", p_student_id: "s1" }]);
  });
});

describe("fetchPreviewPrice fails open to no preview", () => {
  it("an RPC error gives null", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(fetchPreviewPrice("p1", "prod1")).resolves.toBeNull();
  });

  it("an RPC that throws gives null", async () => {
    rpcMock.mockRejectedValue(new Error("network"));
    await expect(fetchPreviewPrice("p1", "prod1")).resolves.toBeNull();
  });

  it("a row is read as numbers", async () => {
    rpcMock.mockResolvedValue({ data: [{ total_value: "200.00", discount_amount: "20.00", amount_payable: "180.00" }], error: null });
    await expect(fetchPreviewPrice("p1", "prod1")).resolves.toEqual({ total: 200, discount: 20, payable: 180 });
  });
});
