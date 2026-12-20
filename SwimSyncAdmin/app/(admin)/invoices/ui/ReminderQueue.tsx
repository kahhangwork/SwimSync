"use client";


import { InfoTip } from "@/components/ui/InfoTip";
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
          Open the prepared chat and press Send in WhatsApp. Opening it does not send a message.<InfoTip about="WhatsApp reminders" text="The date records when the chat opened. Invoices stay here until paid." />
        </>
      }
      rows={waRows}
      onOpenChat={onOpenChat}
    />
  );
}
