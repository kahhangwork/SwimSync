
import { describe, expect, it } from "vitest";
import {
  formatBillingMonth,
  mapInvoiceRow,
  invoiceLink,
  outstandingSummary,
} from "./invoiceRows";
import type { InvoiceRow } from "../types";

function row(overrides: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: "i1",
    billing_month: "2026-07",
    gross_amount: 100,
    package_applied: 0,
    referral_discount: 0,
    credit_applied: 0,
    balance_adjustment: 0,
    net_amount: 100,
    status: "outstanding",
    parent_name: "Alice",
    student_names: "Bob",
    reference_number: "INV-2026-0001",
    public_token: "tok",
    reminded_at: null,
    paid_claimed_at: null,
    not_received_at: null,
    due_date: "2026-11-26",
    is_overdue: false,
    due_date_changes: [],
    wa_number: "6591234567",
    raw_phone: "91234567",
    student_name_list: ["Bob"],
    ...overrides,
  };
}

describe("formatBillingMonth", () => {
  it("renders YYYY-MM as short month + year", () => {
    expect(formatBillingMonth("2026-07")).toBe("Jul 2026");
    expect(formatBillingMonth("2026-12")).toBe("Dec 2026");
  });
});

describe("mapInvoiceRow", () => {
  const mapLoose = (row: object) => mapInvoiceRow(row as any);
  it("flattens embeds, de-dupes student names, coerces amounts to Number", () => {
    const mapped = mapLoose({
      id: "i9",
      billing_month: "2026-08",
      gross_amount: "80",
      package_applied: "10",
      referral_discount: "5.50",
      credit_applied: "5",
      balance_adjustment: null,
      net_amount: "65",
      status: "paid",
      reference_number: "INV-2026-0009",
      public_token: "abc",
      reminded_at: "2026-08-01T00:00:00Z",
      paid_claimed_at: null,
      parents: { profiles: { full_name: "Carol", phone: "98765432" } },
      invoice_items: [
        { student_name: "Dave", students: { full_name: "ignored" } },
        { student_name: null, students: { full_name: "Eve" } },
        { student_name: "Dave", students: null },
      ],
    });
    expect(mapped.gross_amount).toBe(80);
    expect(mapped.referral_discount).toBe(5.5);
    expect(mapped.balance_adjustment).toBe(0);
    expect(mapped.parent_name).toBe("Carol");
    expect(mapped.student_names).toBe("Dave, Eve");
    expect(mapped.student_name_list).toEqual(["Dave", "Eve"]);
    expect(mapped.wa_number).toBe("6598765432");
  });

  it("preserves namesakes and distinct snapshots while collapsing repeated lessons", () => {
    const first = { student_id: "a", student_name: "Sam", students: { full_name: "New" } };
    const mapped = mapLoose({
      invoice_items: [first, first, { ...first, student_id: "b" }, { ...first, student_name: "Older" }],
    });
    expect(mapped.student_name_list).toEqual(["Sam", "Sam", "Older"]);
    expect(mapped.student_names).toBe("Sam, Sam, Older");
  });

  it("falls back to em-dashes when embeds are missing", () => {
    const mapped = mapLoose({
      id: "i0",
      billing_month: "2026-08",
      gross_amount: 0,
      package_applied: 0,
      referral_discount: 0,
      credit_applied: 0,
      net_amount: 0,
      status: "outstanding",
      invoice_items: [],
    });
    expect(mapped.parent_name).toBe("—");
    expect(mapped.student_names).toBe("—");
    expect(mapped.reference_number).toBe("—");
    expect(mapped.public_token).toBe("");
    expect(mapped.wa_number).toBeNull();
  });
});

describe("invoiceLink", () => {
  it("builds the tokenized public invoice URL", () => {
    expect(invoiceLink(row({ public_token: "xyz" }))).toBe(
      `${process.env.NEXT_PUBLIC_APP_URL ?? "https://swimsync.sg"}/invoice/xyz`
    );
  });
});

describe("outstandingSummary", () => {
  it("totals unpaid invoices only, and splits out overdue and claimed the way the Status column tags them", () => {
    expect(
      outstandingSummary([
        row({ status: "outstanding", net_amount: 40, is_overdue: false, paid_claimed_at: null }),
        row({ status: "outstanding", net_amount: 2.5, is_overdue: true, paid_claimed_at: null }),
        row({ status: "outstanding", net_amount: 30, is_overdue: true, paid_claimed_at: "2026-08-01T00:00:00Z" }),
        row({ status: "paid", net_amount: 100, is_overdue: false }),
      ])
    ).toEqual({
      total: { amount: 72.5, invoices: 3 },
      overdue: { amount: 2.5, invoices: 1 },
      claimed: { amount: 30, invoices: 1 },
    });
  });
});
