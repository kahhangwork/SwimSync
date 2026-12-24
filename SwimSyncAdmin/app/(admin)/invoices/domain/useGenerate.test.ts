import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { UnclaimedStudent } from "../types";

const { repo, api } = vi.hoisted(() => ({
  repo: { getSession: vi.fn() },
  api: { generateInvoices: vi.fn(), resendInvoiceEmail: vi.fn() },
}));
vi.mock("../dao/invoices.repo", () => repo);
vi.mock("../dao/invoices.api", () => api);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useGenerate test reached the real supabase client");
});

import { useGenerate } from "./useGenerate";

const KID: UnclaimedStudent = {
  student_id: "s1",
  student_name: "Ann Lim",
  lessons: 3,
  earliest_session_date: "2026-11-03",
  latest_session_date: "2026-11-24",
};

const setUnclaimed = vi.fn();
const setUnpriced = vi.fn();
const afterGenerate = vi.fn(async () => {});
const afterAnyRun = vi.fn();

function engineReplies(body: unknown, ok = true) {
  api.generateInvoices.mockResolvedValue({ ok, status: ok ? 200 : 500, json: body });
}

async function generate() {
  const h = renderHook(() => useGenerate({ tenantId: "tenant-A", setUnclaimed, setUnpriced, afterGenerate, afterAnyRun }));
  await act(() => h.result.current.handleGenerate());
  return h.result.current;
}

beforeEach(() => {
  vi.clearAllMocks();
  repo.getSession.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

describe("useGenerate: an unclaimed-only refusal is not the fail-safe", () => {
  it("zero invoices, unsealed, none deferred but unclaimed billable names the child and says no parent account", async () => {
    engineReplies({ status: "ok", invoices_created: 0, sealed: false, parents_deferred: 0, unclaimed_billable: 3, unclaimed_students: [KID] });
    const r = await generate();
    expect(setUnclaimed).toHaveBeenCalledWith([KID]);
    expect(r.genResult).toMatch(/no parent account to bill/);
    expect(r.genResult).not.toMatch(/^Error/);
    expect(afterGenerate).toHaveBeenCalledTimes(1);
    expect(afterAnyRun).toHaveBeenCalledTimes(1);
  });

  it("zero invoices, unsealed, none deferred and nothing unclaimed fails safe as an error", async () => {
    engineReplies({ status: "something_new", invoices_created: 0, sealed: false, parents_deferred: 0, unclaimed_billable: 0 });
    const r = await generate();
    expect(r.genResult).toMatch(/^Error: generation did not complete \(something_new\)/);
    expect(afterGenerate).not.toHaveBeenCalled();
    expect(afterAnyRun).toHaveBeenCalledTimes(1);
  });
});

describe("useGenerate: a failed invoice save is never called unmarked attendance", () => {
  const FAILED = {
    status: "invoice_write_failed",
    message: "2 families were not billed: their invoices could not be saved. Press Generate again.",
    sealed: false,
    parents_deferred: 0,
    unclaimed_billable: 0,
  };

  it("some invoices created: says who was not billed, and refreshes the list", async () => {
    engineReplies({ ...FAILED, invoices_created: 5 });
    const r = await generate();
    expect(r.genResult).toMatch(/^Error: 2 families were not billed/);
    expect(r.genResult).toMatch(/Created 5 invoice\(s\)/);
    expect(r.genResult).not.toMatch(/unmarked/);
    expect(afterGenerate).toHaveBeenCalledTimes(1);
  });

  it("outranks an unclaimed child, which is still listed", async () => {
    engineReplies({ ...FAILED, invoices_created: 0, unclaimed_billable: 3, unclaimed_students: [KID] });
    const r = await generate();
    expect(r.genResult).toMatch(/^Error: 2 families were not billed/);
    expect(setUnclaimed).toHaveBeenCalledWith([KID]);
  });
});

describe("useGenerate: a class still priced S$0", () => {
  const TADPOLES = { class_id: "c1", class_title: "Tadpoles", day_of_week: "saturday", start_time: "09:00:00", first_session_date: "2026-11-07", lessons: 3 };

  it("opens the price popup instead of an error, and still reloads the month's runs", async () => {
    engineReplies({ status: "class_without_price", invoices_created: 0, sealed: false, unpriced: [TADPOLES], unclaimed_students: [KID], message: "Tadpoles…" });
    const r = await generate();
    expect(setUnpriced.mock.calls).toEqual([[[TADPOLES], [KID]]]);
    expect(r.genResult).toBeNull();
    expect(afterGenerate).not.toHaveBeenCalled();
    expect(afterAnyRun).toHaveBeenCalledTimes(1);
  });

  it("shows the engine's words as an error if no class is named", async () => {
    engineReplies({ status: "class_without_price", invoices_created: 0, sealed: false, message: "A class is still priced S$0." });
    const r = await generate();
    expect(setUnpriced).not.toHaveBeenCalled();
    expect(r.genResult).toMatch(/^Error: .*A class is still priced S\$0\./);
  });
});
