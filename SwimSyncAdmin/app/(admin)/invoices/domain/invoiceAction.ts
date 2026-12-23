import { invoiceTag } from "@/lib/invoiceTag";
import type { InvoiceRow } from "../types";

type Payable = Pick<InvoiceRow, "status" | "paid_claimed_at" | "is_overdue" | "wa_number">;

export function mainAction(inv: Payable): "pay" | "confirm" | "remind" {
  const tag = invoiceTag(inv);
  if (tag === "Claimed") return "confirm";
  return tag === "Overdue" && inv.wa_number ? "remind" : "pay";
}
