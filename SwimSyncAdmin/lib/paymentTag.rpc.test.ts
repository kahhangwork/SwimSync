import { beforeEach, expect, it, vi } from "vitest";

const { row, canStillView } = vi.hoisted(() => ({ row: vi.fn(), canStillView: vi.fn() }));
vi.mock("./supabase", () => {
  const chain = { select: () => chain, eq: () => chain, maybeSingle: row };
  return { supabase: { from: () => chain } };
});
vi.mock("./adminAccess.rpc", () => ({ canStillView }));

import { readPaymentTag } from "./paymentTag.rpc";

beforeEach(() => {
  row.mockReset();
  canStillView.mockReset().mockResolvedValue(true);
});

it("reads a saved tag without asking about access", async () => {
  row.mockResolvedValue({ data: { payment_tag: "package" }, error: null });
  expect(await readPaymentTag("t1", "s1")).toBe("package");
  expect(canStillView).not.toHaveBeenCalled();
});

it("takes no saved tag as Monthly only while Billing or Packages can still be viewed", async () => {
  row.mockResolvedValue({ data: null, error: null });
  expect(await readPaymentTag("t1", "s1")).toBe("monthly");
  expect(canStillView).toHaveBeenCalledWith("t1", "billing", "packages");
  canStillView.mockResolvedValue(false);
  expect(await readPaymentTag("t1", "s1")).toBeNull();
});

it("knows no tag after a failed read", async () => {
  row.mockResolvedValue({ data: null, error: { message: "offline" } });
  expect(await readPaymentTag("t1", "s1")).toBeNull();
});
