import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const { tables, rpc } = vi.hoisted(() => ({ tables: [] as string[], rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => {
  const chain = {
    select: () => chain, eq: () => chain, update: () => chain,
    single: async () => ({ data: { tenant_id: "business", holiday_extension_days: 7 }, error: null }),
  };
  return {
    supabase: {
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
      from: (table: string) => { tables.push(table); return chain; },
      rpc,
    },
  };
});

import { useHolidays } from "./useHolidays";

it("opens and voids a day without touching the business's settings", async () => {
  const holiday = { id: "16930000-0000-0000-0000-000000000001", holiday_date: "2026-12-25", name: "Closure", void_count: 0 };
  rpc.mockImplementation(async (name: string) => ({
    data: name === "holiday_table" ? { rows: [holiday], total: 1, scopeTotal: 1, offset: 0, revision: "a".repeat(64) } : 2,
    error: null,
  }));
  const { result } = renderHook(() => useHolidays());
  await waitFor(() => expect(result.current.holidays).toEqual([holiday]));
  await act(async () => { await result.current.voidDay(holiday); });
  expect(rpc).toHaveBeenCalledWith("mark_day_holiday", { p_tenant: "business", p_date: "2026-12-25" });
  expect(tables).toEqual(["profiles"]);
});
