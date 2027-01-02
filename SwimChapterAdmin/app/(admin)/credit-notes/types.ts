import type { SearchQuery } from "@/lib/tableQuery";

export type SearchField = "student" | "parent" | "reference";

export type EmailDeliveryState = "SENT" | "UNSENT" | "SENDING" | "RETRYABLE" | "MAY_HAVE_SENT";

export type CreditNoteRow = {
  id: string;
  reference_number: string;
  student_id: string;
  student_name: string;
  parent_name: string;
  amount: number;
  reason: string | null;
  linked_invoice_id: string | null;
  created_at: string;
  status: string;
  email_sent_at: string | null;
  email_state: EmailDeliveryState;
  tenant_id: string;
  applied_to_invoice_id: string | null;
  has_applications: boolean;
};

export type Viewer = {
  role: string | null;
  tenantId: string | null;
  adminDisabled: boolean;
};

export type NoteSort = "reference_number" | "student_name" | "parent_name" | "amount" |
  "reason" | "linked_invoice_id" | "created_at" | "status";
export type NoteColumn = NoteSort | "email_state";
export type NoteQuery = SearchQuery<NoteColumn, NoteSort, SearchField>;
