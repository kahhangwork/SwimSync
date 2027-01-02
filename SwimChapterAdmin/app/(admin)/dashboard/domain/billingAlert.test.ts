import { beforeEach, expect, it, vi } from "vitest";

const { repo, rpc } = vi.hoisted(() => ({ repo: { loadBillingMonthsInput: vi.fn() }, rpc: { packageMonthFunding: vi.fn() } }));
vi.mock("../dao/dashboard.repo", () => repo);
vi.mock("../dao/dashboard.rpc", () => rpc);

import { loadBillingAlert } from "./billingAlert";

const ok = { data: [], error: null };

beforeEach(() => {
  repo.loadBillingMonthsInput.mockResolvedValue([{ data: { invoice_run_day: 1 }, error: null }, ok, ok, ok]);
  rpc.packageMonthFunding.mockResolvedValue(ok);
});

it("says a month is unbilled only when every read it rests on came back", async () => {
  expect((await loadBillingAlert("t1")).failed).toBe(false);
  rpc.packageMonthFunding.mockResolvedValue({ data: null, error: { message: "x" } });
  expect(await loadBillingAlert("t1")).toEqual({ summary: null, failed: true });
});
