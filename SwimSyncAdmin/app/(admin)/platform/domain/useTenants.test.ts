import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { rpc } = vi.hoisted(() => ({ rpc: { loadOverview: vi.fn() } }));

vi.mock("../dao/platform.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useTenants test reached the real supabase client");
});

import { useTenants } from "./useTenants";

const ROW = { tenant_id: "t1", display_name: "Alpha Swim" };
const STRANDED = { parent_id: "p1", full_name: "Pat", email: "p@x.test", joined_at: "2026-11-01" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useTenants load", () => {
  it("a failed stranded-parents read is reported separately and the businesses table still loads", async () => {
    rpc.loadOverview.mockResolvedValue([
      { data: [ROW], error: null },
      { data: null, error: { message: "stranded boom" } },
    ]);
    const { result } = renderHook(() => useTenants());
    await act(async () => {
      await result.current.load();
    });
    expect(result.current.loadError).toBeNull();
    expect(result.current.tenants).toEqual([ROW]);
    expect(result.current.stranded).toEqual([]);
    expect(result.current.strandedError).toBe("stranded boom");
  });

  it("an overview failure is surfaced as loadError", async () => {
    rpc.loadOverview.mockResolvedValue([
      { data: null, error: { message: "overview boom" } },
      { data: [STRANDED], error: null },
    ]);
    const { result } = renderHook(() => useTenants());
    await act(async () => {
      await result.current.load();
    });
    expect(result.current.loadError).toBe("overview boom");
  });

  it("an overview failure clears previously loaded businesses and stranded accounts", async () => {
    rpc.loadOverview.mockResolvedValueOnce([
      { data: [ROW], error: null },
      { data: [STRANDED], error: null },
    ]);
    const { result } = renderHook(() => useTenants());
    await act(async () => {
      await result.current.load();
    });
    rpc.loadOverview.mockResolvedValueOnce([
      { data: null, error: { message: "overview boom" } },
      { data: [], error: null },
    ]);
    await act(async () => {
      await result.current.load();
    });
    expect(result.current.loadError).toBe("overview boom");
    expect(result.current.tenants).toEqual([]);
    expect(result.current.stranded).toEqual([]);
  });
});
