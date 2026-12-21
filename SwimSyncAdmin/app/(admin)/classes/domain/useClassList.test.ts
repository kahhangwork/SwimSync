import { expect, it, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import type { ClassQuery } from "../types";
import { useClassList } from "./useClassList";

const { read, choices } = vi.hoisted(() => ({ read: vi.fn(), choices: vi.fn() }));
vi.mock("../dao/classes.repo", () => ({ fetchClassPage: read, fetchClassChoices: choices }));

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
