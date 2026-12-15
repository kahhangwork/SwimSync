"use client";


import { WhatsAppQueue, type WaQueueRow } from "@/components/WhatsAppQueue";
import { dayMonthLabel } from "@/lib/invoiceTag";

export interface QueueRow {
  id: string;
  parent_name: string;
  student_names: string;
  net_amount: number;
  reference_number: string;
  reminded_at: string | null;
  wa_number: string | null;
  raw_phone: string | null;
  due_date: string;
  is_overdue: boolean;
}

export function ReminderQueue({
  open,
  onClose,
  rows,
  onOpenChat,
}: {
  open: boolean;
  onClose: () => void;
  rows: QueueRow[];
  onOpenChat: (id: string) => void;
}) {
  const waRows: WaQueueRow[] = rows.map((r) => ({
    id: r.id,
    parentName: r.parent_name,
    subtitle: r.student_names,
    meta: `S$${r.net_amount.toFixed(2)} · ${r.reference_number} · ${
      r.is_overdue ? `overdue — was due ${dayMonthLabel(r.due_date)}` : `due ${dayMonthLabel(r.due_date)}`
    }`,
    waNumber: r.wa_number,
    rawPhone: r.raw_phone,
    openedStamp: r.reminded_at,
    priority: r.is_overdue ? 1 : 0,
  }));

  return (
    <WhatsAppQueue
      open={open}
      onClose={onClose}
      title="WhatsApp reminders — unpaid invoices"
      intro={
        <>
          Each click opens a pre-filled chat in a new tab — <b>you still press
          Send there</b>. A row is stamped when its chat was opened, which is
          not proof a message went out, so rows never leave this list until the
          invoice is paid.
        </>
      }
      rows={waRows}
      onOpenChat={onOpenChat}
    />
  );
}
