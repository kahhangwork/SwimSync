import { describe, it, expect, vi, beforeEach } from "vitest";
import { fetchNotes, fetchNoteChoices, studentPackageCoverage } from "./creditNotes.rpc";
import type { CreditNoteRow, NoteQuery } from "../types";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

const query: NoteQuery = {
  offset: 2, limit: 1, search: "mum", searchField: "parent",
  sort: { key: "amount", dir: "desc" }, filters: { reason: [null] },
};
const note: CreditNoteRow = {
  id: "00000000-0000-0000-0000-000000000001",
  student_id: "00000000-0000-0000-0000-000000000002",
  tenant_id: "00000000-0000-0000-0000-000000000003",
  student_name: "—", parent_name: "Mum", reference_number: "CN-001",
  amount: 12.34, reason: null, status: "available", created_at: "2026-12-01",
  email_sent_at: null, email_state: "RETRYABLE", has_applications: false,
  linked_invoice_id: null, applied_to_invoice_id: null,
};
const page = { total: 3, scopeTotal: 10, revision: "a".repeat(64), offset: 2, rows: [note] };

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: page, error: null });
});

describe("credit_note_table", () => {
  it("passes the full search, sort, filter and window through and preserves the server response", async () => {
    await expect(fetchNotes(query)).resolves.toEqual(page);
    expect(rpc).toHaveBeenCalledWith("credit_note_table", { p_query: query, p_column: "" });
  });

  it("accepts applied credit with a delivery timestamp and invoice", async () => {
    const applied = { ...note, status: "applied", has_applications: true,
      email_state: "SENT", email_sent_at: "2026-12-02T01:03:04.123456+00:00",
      linked_invoice_id: note.id, applied_to_invoice_id: note.id };
    rpc.mockResolvedValue({ data: { ...page, rows: [applied] } });
    expect((await fetchNotes(query)).rows).toEqual([applied]);
  });

  it.each([
    { id: "" }, { student_id: null }, { tenant_id: "bad" }, { student_name: null },
    { parent_name: null }, { reference_number: "" }, { reason: undefined },
    { amount: "12.34" }, { amount: Infinity }, { amount: 12.345 }, { amount: -1 },
    { status: "unknown" }, { has_applications: 0 }, { email_state: "UNKNOWN" },
    { email_sent_at: "2026-12-01" }, { created_at: "2026-02-30" },
    { linked_invoice_id: undefined }, { applied_to_invoice_id: note.id },
  ])("rejects incomplete hydration %j", async (patch) => {
    rpc.mockResolvedValue({ data: { ...page, rows: [{ ...note, ...patch }] } });
    await expect(fetchNotes(query)).rejects.toThrow(/credit note/i);
  });

  it("preserves blanks in filter choices and rejects missing values", async () => {
    const choices = { ...page, rows: [{ value: null, label: "(Blanks)" }] };
    rpc.mockResolvedValueOnce({ data: choices });
    await expect(fetchNoteChoices(query, "reason")).resolves.toEqual(choices);
    expect(rpc).toHaveBeenCalledWith("credit_note_table", { p_query: query, p_column: "reason" });
    await expect(fetchNoteChoices(query, "reason")).rejects.toThrow(/credit note/i);
  });

  it("propagates server errors", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "denied" } });
    await expect(fetchNotes(query)).rejects.toThrow("denied");
  });

  it("limits coverage to visible students", async () => {
    const filter = vi.fn();
    rpc.mockReturnValue({ in: filter });
    await studentPackageCoverage([note.student_id]);
    expect(rpc).toHaveBeenCalledWith("student_package_coverage");
    expect(filter).toHaveBeenCalledWith("student_id", [note.student_id]);
  });
});
