import { expect, it, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import type { ClassQuery } from "../types";
import { useClassList } from "./useClassList";

const { read, choices, rates, canStillView } = vi.hoisted(() => ({
  read: vi.fn(), choices: vi.fn(), rates: vi.fn(), canStillView: vi.fn(),
}));
const disabledAt = vi.hoisted((): { now: string | null } => ({ now: null }));
vi.mock("../dao/classes.repo", () => ({
  fetchClassPage: read, fetchClassChoices: choices, loadShadowRates: rates, canStillView,
  loadCoaches: async () => ({ data: [{ id: "k1", disabled_at: disabledAt.now, profiles: { full_name: "Ann", email: "ann@x.test" } }] }),
}));

const page = { rows: [], total: 0, scopeTotal: 1001, offset: 0, revision: "a".repeat(64),
  summary: { active: 1001, retired: 3 } };

it("uses server totals and scopes choices to the same search and retirement criteria", async () => {
  read.mockImplementation(async ({ offset, limit, search }: ClassQuery) => {
    const total = search ? 0 : 1001;
    const rows = Array.from({ length: Math.min(limit, total - offset) }, (_, i) => ({ id: String(offset + i) }));
    return { ...page, offset, total, rows };
  });
  choices.mockResolvedValue({ ...page, total: 1, rows: [{ value: "north", label: "North" }] });
  const { result } = renderHook(() => useClassList());
  await waitFor(() => expect(result.current.list.page?.summary).toEqual(page.summary));
  expect(read.mock.calls[0]).toEqual([expect.objectContaining({
    offset: 0, limit: 50, searchField: "all", sort: { key: "start_time", dir: "asc" },
  }), false]);
  act(() => result.current.list.setOffset(1000));
  await waitFor(() => expect(result.current.classes).toEqual([{ id: "1000" }]));
  act(() => result.current.setShowRetired(true));
  await waitFor(() => expect(read.mock.lastCall).toEqual([expect.objectContaining({ offset: 0 }), true]));
  act(() => result.current.list.change({ search: "Swim" }));
  await waitFor(() => expect(read.mock.lastCall).toEqual([expect.objectContaining({ search: "Swim" }), true]));
  await act(async () => { await result.current.list.loadChoices("coach_name"); });
  expect(choices).toHaveBeenCalledWith(expect.objectContaining({ search: "Swim" }), "coach_name", true);
  act(() => result.current.setLocationFilter("north"));
  await waitFor(() => expect(read.mock.lastCall?.[0].filters).toEqual({ location_name: ["north"] }));
  act(() => result.current.clearAll());
  await waitFor(() => expect(read.mock.lastCall).toEqual([expect.objectContaining({ search: "", filters: {} }), false]));
});

it("asks for shadow rates only for a role that can see pay", async () => {
  read.mockResolvedValue(page);
  choices.mockResolvedValue({ ...page, rows: [] });
  rates.mockResolvedValue({ data: [{ coach_id: "k1", effective_from: "2026-02-01" }] });
  const { result } = renderHook(() => useClassList());
  await act(() => result.current.loadCoaches(false, "t1"));
  expect(rates).not.toHaveBeenCalled();
  expect(result.current.coaches).toEqual([{ id: "k1", full_name: "Ann", email: "ann@x.test", disabled: false, shadowRateFrom: undefined, shadowRateUnread: false }]);
  await act(() => result.current.loadCoaches(true, "t1"));
  expect(result.current.coaches[0]).toMatchObject({ shadowRateFrom: "2026-02-01", shadowRateUnread: false });
  rates.mockResolvedValue({ data: null, error: { message: "offline" } });
  await act(() => result.current.loadCoaches(true, "t1"));
  expect(result.current.coaches[0]).toMatchObject({ shadowRateFrom: undefined, shadowRateUnread: true });
});

it.each([[true, "t1", null, false], [false, "t1", undefined, true], [true, null, undefined, true]])(
  "no shadow rates at all is a fact only while Wages can still be viewed (%s, business %s)",
  async (allowed, tenantId, shadowRateFrom, shadowRateUnread) => {
    read.mockResolvedValue(page);
    choices.mockResolvedValue({ ...page, rows: [] });
    rates.mockResolvedValue({ data: [], error: null });
    canStillView.mockResolvedValue(allowed);
    const { result } = renderHook(() => useClassList());
    await act(() => result.current.loadCoaches(true, tenantId));
    expect(result.current.coaches).toEqual([{ id: "k1", full_name: "Ann", email: "ann@x.test", disabled: false, shadowRateFrom, shadowRateUnread }]);
    if (tenantId) expect(canStillView).toHaveBeenLastCalledWith("t1", "wages");
  });

it("marks a disabled coach, whose name past shadowing still needs", async () => {
  read.mockResolvedValue(page);
  choices.mockResolvedValue({ ...page, rows: [] });
  disabledAt.now = "2026-12-01T09:00:00+08:00";
  const { result } = renderHook(() => useClassList());
  await act(() => result.current.loadCoaches(false, "t1"));
  disabledAt.now = null;
  expect(result.current.coaches[0]).toMatchObject({ full_name: "Ann", disabled: true });
});
