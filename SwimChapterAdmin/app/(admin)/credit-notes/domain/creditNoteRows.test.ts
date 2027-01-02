import { describe, it, expect } from "vitest";
import { toCsv } from "@/lib/csv";
import type { CreditNoteRow } from "../types";
import {
  CREDIT_NOTE_CSV_COLUMNS,
  creditNoteStatusLabel,
  resendReasonLabel,
} from "./creditNoteRows";

describe("creditNoteStatusLabel", () => {
  it("reversed is NOT Available; anything unknown is Available", () => {
    expect(creditNoteStatusLabel("applied")).toBe("Applied");
    expect(creditNoteStatusLabel("reversed")).toBe("Reversed");
    expect(creditNoteStatusLabel("available")).toBe("Available");
    expect(creditNoteStatusLabel("weird")).toBe("Available");
  });
});

describe("resendReasonLabel", () => {
  it("maps the known reasons and passes an unknown one through", () => {
    expect(resendReasonLabel("not allowed")).toBe("You do not administer this business.");
    expect(resendReasonLabel("tenant suspended")).toBe("This business is suspended, so no email was sent.");
    expect(resendReasonLabel("something new")).toBe("something new");
  });
});

describe("CREDIT_NOTE_CSV_COLUMNS", () => {
  it("exports the snapshot name, amount, Singapore date and delivery and status labels in order", () => {
    const row: CreditNoteRow = {
      id: "00000000-0000-0000-0000-000000000001",
      student_id: "00000000-0000-0000-0000-000000000002",
      tenant_id: "00000000-0000-0000-0000-000000000003",
      reference_number: "CN-1", student_name: "Snapshot, Kid", parent_name: "Mum",
      amount: 12.5, reason: "absent", linked_invoice_id: null, applied_to_invoice_id: null,
      created_at: "2026-10-06", status: "reversed", has_applications: false,
      email_sent_at: "2026-10-05T23:30:00Z", email_state: "SENT",
    };
    expect(toCsv([row], CREDIT_NOTE_CSV_COLUMNS)).toBe(
      "Reference,Student,Parent,Amount,Reason,Linked Invoice,Date,Status,Emailed\r\n" +
      'CN-1,"Snapshot, Kid",Mum,12.5,absent,,2026-10-06,Reversed,yes'
    );
  });
});
