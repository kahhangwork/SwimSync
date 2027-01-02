import { renderHook, act } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useFamilyStatus } from "./useFamilyStatus";

const { search, kids } = vi.hoisted(() => ({ search: vi.fn(), kids: vi.fn() }));
vi.mock("../dao/platform.repo", () => ({ searchFamilyMemberships: search, childrenOfParents: kids }));

it("does not publish stale memberships after the required term changes", async () => {
  const { result } = renderHook(useFamilyStatus);
  const rows = [{ parent_id: "parent", tenant_id: "tenant", is_active: true }];
  search.mockResolvedValue({ data: rows });
  let finish!: (data: unknown) => void;
  kids.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  act(() => result.current.setFamSearch("test"));
  let pending!: Promise<void>;
  await act(async () => { pending = result.current.handleFamilySearch(); });
  act(() => result.current.setFamSearch(""));
  await act(async () => { finish({ data: [] }); await pending; });
  expect(result.current.families).toEqual([]);
  act(() => result.current.setFamSearch("test"));
  kids.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
  await act(async () => { await result.current.handleFamilySearch(); });
  expect(result.current.famMessage).toMatch(/children could not be loaded/);
  expect(result.current.families).toEqual([]);
});
