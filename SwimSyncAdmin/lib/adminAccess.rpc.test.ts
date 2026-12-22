import { expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("./supabase", () => ({ supabase: { rpc } }));

import { canStillView } from "./adminAccess.rpc";

it.each([
  [{ data: [{ area: "wages", level: "view" }], error: null }, true],
  [{ data: [{ area: "packages", level: "edit" }], error: null }, true],
  [{ data: [{ area: "operations", level: "edit" }], error: null }, false],
  [{ data: [{ area: "wages", level: "none" }], error: null }, false],
  [{ data: null, error: { message: "offline" } }, false],
])("asks the server whether this admin can still view any of the areas %#", async (answer, expected) => {
  rpc.mockResolvedValueOnce(answer);
  expect(await canStillView("t1", "wages", "packages")).toBe(expected);
  expect(rpc).toHaveBeenLastCalledWith("my_admin_permissions", { p_tenant: "t1" });
});
