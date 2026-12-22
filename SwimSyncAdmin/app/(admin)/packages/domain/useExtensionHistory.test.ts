import { beforeEach, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const { dao } = vi.hoisted(() => ({
  dao: { calls: [] as string[][], answer: (): Promise<unknown> => Promise.resolve([]) },
}));
vi.mock("../dao/packages.repo", () => ({
  loadManualExtensions: (ids: string[]) => {
    dao.calls.push(ids);
    return dao.answer();
  },
}));

import { useExtensionHistory } from "./useExtensionHistory";
import type { Purchase } from "../types";

const pkg = (id: string, manual_extension_days: number) => ({ id, manual_extension_days }) as Purchase;
const event = (id: string, parent_package_id: string, delta_days: number, reason: string, created_at: string) =>
  ({ id, parent_package_id, delta_days, reason, created_at });
const A = pkg("a", 15);
const B = pkg("b", 7);
const NONE = pkg("none", 0);

beforeEach(() => {
  dao.calls = [];
  dao.answer = () => Promise.resolve([]);
});

it("reads once for the whole page and gives each package only its own extensions, dated in Singapore", async () => {
  dao.answer = () => Promise.resolve([
    event("1", "a", 14, "Goodwill", "2026-12-21T17:00:00Z"),
    event("2", "b", 7, "Illness", "2026-12-22T02:00:00Z"),
    event("3", "a", 1, "", "2026-12-23T02:00:00Z"),
  ]);
  const rows = [A, B, NONE];
  const { result } = renderHook(() => useExtensionHistory(rows));
  expect(result.current(A)).toEqual(["Loading manual extensions…"]);
  await waitFor(() => expect(result.current(A)).toEqual([
    "22/12/2026 · +14 days · Goodwill", "23/12/2026 · +1 day · No reason given",
  ]));
  expect(result.current(B)).toEqual(["22/12/2026 · +7 days · Illness"]);
  expect(result.current(NONE)).toEqual([]);
  expect(dao.calls).toEqual([["a", "b"]]);
});

it("a page with no manual extension reads nothing", () => {
  const rows = [NONE];
  renderHook(() => useExtensionHistory(rows));
  expect(dao.calls).toEqual([]);
});

it("a failed read says so", async () => {
  dao.answer = () => Promise.reject(new Error("down"));
  const rows = [A];
  const { result } = renderHook(() => useExtensionHistory(rows));
  await waitFor(() => expect(result.current(A)).toEqual(["Could not load the manual extension history."]));
});

it("an incomplete history says so for that package only", async () => {
  dao.answer = () => Promise.resolve([event("2", "b", 7, "Illness", "2026-12-22T02:00:00Z")]);
  const rows = [A, B];
  const { result } = renderHook(() => useExtensionHistory(rows));
  await waitFor(() => expect(result.current(A)).toEqual(["Could not load the manual extension history."]));
  expect(result.current(B)).toEqual(["22/12/2026 · +7 days · Illness"]);
});

it("a late answer for the previous page is ignored", async () => {
  const answers: ((v: unknown) => void)[] = [];
  dao.answer = () => new Promise((resolve) => answers.push(resolve));
  const { result, rerender } = renderHook(({ rows }) => useExtensionHistory(rows), { initialProps: { rows: [A] } });
  rerender({ rows: [B] });
  await act(async () => answers[1]([event("2", "b", 7, "New", "2026-12-22T02:00:00Z")]));
  await act(async () => answers[0]([event("1", "a", 14, "Old", "2026-12-22T02:00:00Z")]));
  expect(result.current(B)).toEqual(["22/12/2026 · +7 days · New"]);
});
