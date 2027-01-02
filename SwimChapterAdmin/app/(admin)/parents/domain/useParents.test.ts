import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useParents } from "./useParents";

const { read, save } = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn() }));
vi.mock("../dao/parents.repo", () => ({ fetchFamilyPage: read, fetchFamilyChoices: vi.fn() }));
vi.mock("@/lib/packageSizes.repo", () => ({ readPackageSizes: vi.fn() }));
vi.mock("../dao/parents.rpc", () => ({ setFamilyActiveDao: save }));

it("sends only active children from the selected family and retries a rejected update", async () => {
  const row = { id: "a", parent_id: "a", tenant_id: "school", full_name: "Family", is_active: true,
    children: [{ id: "one", full_name: "First", is_active: true }, { id: "two", full_name: "Second", is_active: false }] };
  read.mockResolvedValue({ rows: [row], total: 1, scopeTotal: 1, offset: 0, revision: "r", summary: { canSeePayment: false } });
  save.mockResolvedValueOnce({ error: "denied" }).mockResolvedValueOnce({ error: null });
  const { result } = renderHook(useParents);
  await waitFor(() => expect(result.current.list.page?.total).toBe(1));
  act(() => result.current.openModal(result.current.list.page!.rows[0]));
  await act(async () => { await result.current.apply(); });
  expect(save).toHaveBeenCalledWith("a", "school", false, ["one"]);
  expect(result.current.actionError).toBe("denied");
  expect(result.current.pending).toBeTruthy();
  act(() => result.current.setTakeChildren(false));
  await act(async () => { await result.current.apply(); });
  expect(save).toHaveBeenLastCalledWith("a", "school", false, []);
  expect(result.current.pending).toBeNull();
  expect(read).toHaveBeenCalledTimes(2);
});
