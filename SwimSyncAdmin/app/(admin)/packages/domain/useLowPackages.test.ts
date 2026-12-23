import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { coverageByStudent } from "@/lib/packageCoverage";
import { countLowPackages } from "../../dashboard/domain/todos";
import type { Purchase } from "../types";

const load = vi.hoisted(() => vi.fn());
vi.mock("../dao/lowPackages.rpc", () => ({ loadLowCoverage: load }));

import { useLowPackages } from "./useLowPackages";

const held = (id: string, parent_id: string, status = "active", student_id: string | null = null) => ({ id, parent_id, status, student_id }) as Purchase;
const kid = (student_id: string, parent_id: string, package_id: string | null, low: boolean) =>
  ({ student_id, parent_id, tenant_id: "t", coverage: "package", lessons_remaining: 2, package_id, package_name: null, expires_on: null, low });
const rows = [held("a", "tan"), held("a2", "tan"), held("b", "lim"), held("c", "ong"), held("sibling", "ong", "active", "k5"), held("old", "tan", "cancelled")];
const answer = [kid("k1", "tan", "a", true), kid("k2", "tan", "a", true), kid("k3", "lim", "b", false), kid("k4", "ong", null, true)];

const lowIds = async () => {
  const { result } = renderHook(() => useLowPackages(rows));
  await waitFor(() => expect(load).toHaveBeenCalled());
  await waitFor(() => expect(result.current.failed || rows.some(result.current.low)).toBe(true));
  return { ids: rows.filter(result.current.low).map((p) => p.id), failed: result.current.failed };
};

beforeEach(() => vi.clearAllMocks());

it("tags the same packages that the Students page and Home call running low, never a sibling's own", async () => {
  load.mockResolvedValue({ data: answer, error: null });
  const { ids } = await lowIds();
  expect(ids).toEqual(["a", "c"]);
  expect(ids).toHaveLength(countLowPackages(coverageByStudent(answer).values()));
  expect(load).toHaveBeenCalledWith(["tan", "lim", "ong"]);
});

it.each([["refused", () => Promise.resolve({ data: null, error: { message: "no" } })], ["unreachable", () => Promise.reject(new Error("offline"))]])(
  "says so when the check is %s, and tags nothing", async (_why, reply) => {
    load.mockImplementation(reply);
    expect(await lowIds()).toEqual({ ids: [], failed: true });
  });
